import logging
from dataclasses import dataclass
from threading import Lock
from typing import Any

from app.config import settings
from app.image_utils import (
    BoundedCache,
    InvalidImageError,
    decode_rgb_image,
    downscale_image,
    image_content_hash,
    optimal_cpu_threads,
)

logger = logging.getLogger(__name__)

_load_lock = Lock()
_inference_lock = Lock()
_classifier: Any | None = None
_result_cache: BoundedCache[tuple[float, float]] = BoundedCache(
    maxsize=settings.image_inference_cache_size
)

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


def _resolve_fake_label_index(label2id: dict[str, int] | None) -> int:
    """Resolve the class index corresponding to AI-generated images."""
    if label2id:
        for name, index in label2id.items():
            normalized = name.strip().lower()
            if normalized in {"fake", "ai", "ai-generated", "ai_generated", "synthetic"}:
                return int(index)
    return 1


def _resolve_device(device_name: str):
    import torch

    normalized = (device_name or "cpu").strip().lower()
    if normalized == "auto":
        return torch.device("cuda" if torch.cuda.is_available() else "cpu")
    return torch.device(normalized)


class _OpenFakeAuthenticityClassifier:
    """Wrapper around OpenFake SwinV2-Base (+ optional text-graphics LoRA) detector."""

    def __init__(
        self,
        model_id: str,
        device_name: str,
        lora_id: str | None = None,
        temperature: float = 2.0,
    ):
        import torch
        from transformers import AutoImageProcessor, AutoModelForImageClassification

        self.device = _resolve_device(device_name)
        self.temperature = temperature
        if self.device.type == "cpu":
            try:
                torch.set_num_threads(optimal_cpu_threads(0.75, minimum=1, maximum=6))
            except Exception:
                pass

        try:
            self.processor = AutoImageProcessor.from_pretrained(model_id, use_fast=True)
        except Exception:
            self.processor = AutoImageProcessor.from_pretrained(model_id)

        model = AutoModelForImageClassification.from_pretrained(model_id)
        if lora_id and lora_id.strip():
            from peft import PeftModel

            model = PeftModel.from_pretrained(model, lora_id.strip()).merge_and_unload()

        model = model.to(self.device).eval()

        if self.device.type == "cpu" and settings.image_model_quantize:
            try:
                model = torch.ao.quantization.quantize_dynamic(
                    model, {torch.nn.Linear}, dtype=torch.qint8
                )
                logger.info("Applied dynamic INT8 quantization to image authenticity model on CPU")
            except Exception as exc:
                logger.warning("Skipping dynamic quantization for authenticity model: %s", exc)

        self.model = model
        self.fake_index = _resolve_fake_label_index(getattr(self.model.config, "label2id", None))

    def __call__(self, image) -> tuple[float, float]:
        import torch

        prepared = downscale_image(image, settings.image_authenticity_max_side)
        inputs = self.processor(images=prepared, return_tensors="pt")
        inputs = {key: value.to(self.device) for key, value in inputs.items()}
        with torch.inference_mode():
            logits = self.model(**inputs).logits
            scaled = logits.float() / self.temperature
            if scaled.shape[-1] == 1:
                fake_score = float(torch.sigmoid(scaled).squeeze().cpu().item())
            else:
                probs = scaled.softmax(dim=-1)
                fake_score = float(probs[0, self.fake_index].cpu().item())
        fake_score = min(max(fake_score, 0.0), 1.0)
        return fake_score, 1.0 - fake_score


def get_classifier():
    """Lazily load and cache the AI-generated image classifier."""
    global _classifier
    if _classifier is None:
        with _load_lock:
            if _classifier is None:
                try:
                    _classifier = _OpenFakeAuthenticityClassifier(
                        model_id=settings.image_authenticity_model,
                        device_name=settings.image_model_device,
                        lora_id=settings.image_authenticity_lora,
                        temperature=settings.image_authenticity_temperature,
                    )
                except Exception as exc:
                    logger.exception("Could not load the image authenticity model")
                    raise ImageAuthenticityUnavailableError(
                        "Image authenticity model is unavailable"
                    ) from exc
    return _classifier


def classify_image(content: bytes) -> ImageAuthenticityResult:
    """Classify uploaded image bytes as AI-generated vs authentic."""
    max_side = settings.image_authenticity_max_side
    try:
        image = decode_rgb_image(content, draft_size=(max_side * 2, max_side * 2))
    except InvalidImageError:
        raise
    except ImportError as exc:
        logger.exception("Pillow is unavailable")
        raise ImageAuthenticityUnavailableError("Image decoder is unavailable") from exc

    classifier = get_classifier()
    content_hash = image_content_hash(content)
    cached = _result_cache.get(classifier, content_hash)
    if cached is not None:
        fake_score, real_score = cached
        return ImageAuthenticityResult(fake_score=fake_score, real_score=real_score)

    try:
        with _inference_lock:
            fake_score, real_score = classifier(image)
    except ImageAuthenticityUnavailableError:
        raise
    except Exception as exc:
        logger.exception("Image authenticity inference failed")
        raise ImageAuthenticityUnavailableError(
            "Image authenticity model is unavailable"
        ) from exc

    _result_cache.set(classifier, content_hash, (fake_score, real_score))
    return ImageAuthenticityResult(fake_score=fake_score, real_score=real_score)
