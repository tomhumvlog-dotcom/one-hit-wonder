import logging
from dataclasses import dataclass
from threading import Lock
from typing import Any

from app.config import settings
from app.image_utils import InvalidImageError, decode_rgb_image

logger = logging.getLogger(__name__)

_load_lock = Lock()
_inference_lock = Lock()
_classifier: Any | None = None

__all__ = [
    "ImageAuthenticityResult",
    "ImageAuthenticityUnavailableError",
    "InvalidImageError",
    "classify_image",
    "get_classifier",
]


class ImageAuthenticityUnavailableError(RuntimeError):
    pass


@dataclass(frozen=True)
class ImageAuthenticityResult:
    """Prediction scores from the AI-generated image authenticity classifier."""

    fake_score: float
    real_score: float

    @property
    def is_ai_generated(self) -> bool:
        return self.fake_score >= settings.ai_generated_threshold


class _ViTAuthenticityClassifier:
    """Wrapper around CommunityForensics ViT-Small general AI-image detector."""

    def __init__(self, model_id: str, device_name: str):
        import torch
        from transformers import AutoImageProcessor, AutoModelForImageClassification

        self.device = torch.device(device_name)
        self.processor = AutoImageProcessor.from_pretrained(model_id)
        self.model = (
            AutoModelForImageClassification.from_pretrained(model_id)
            .to(self.device)
            .eval()
        )

    def __call__(self, image) -> tuple[float, float]:
        import torch

        inputs = self.processor(images=image, return_tensors="pt")
        inputs = {key: value.to(self.device) for key, value in inputs.items()}
        with torch.inference_mode():
            logits = self.model(**inputs).logits
            fake_score = float(torch.sigmoid(logits).squeeze().float().cpu().item())
        fake_score = min(max(fake_score, 0.0), 1.0)
        return fake_score, 1.0 - fake_score


def get_classifier():
    """Lazily load and cache the AI-generated image classifier."""
    global _classifier
    if _classifier is None:
        with _load_lock:
            if _classifier is None:
                try:
                    _classifier = _ViTAuthenticityClassifier(
                        model_id=settings.image_authenticity_model,
                        device_name=settings.image_model_device,
                    )
                except Exception as exc:
                    logger.exception("Could not load the image authenticity model")
                    raise ImageAuthenticityUnavailableError(
                        "Image authenticity model is unavailable"
                    ) from exc
    return _classifier


def classify_image(content: bytes) -> ImageAuthenticityResult:
    """Classify uploaded image bytes as AI-generated vs authentic."""
    try:
        image = decode_rgb_image(content)
    except InvalidImageError:
        raise
    except ImportError as exc:
        logger.exception("Pillow is unavailable")
        raise ImageAuthenticityUnavailableError("Image decoder is unavailable") from exc

    try:
        with _inference_lock:
            fake_score, real_score = get_classifier()(image)
    except ImageAuthenticityUnavailableError:
        raise
    except Exception as exc:
        logger.exception("Image authenticity inference failed")
        raise ImageAuthenticityUnavailableError(
            "Image authenticity model is unavailable"
        ) from exc

    return ImageAuthenticityResult(fake_score=fake_score, real_score=real_score)
