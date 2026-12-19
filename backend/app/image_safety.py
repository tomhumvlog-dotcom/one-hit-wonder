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
_safety_classifier: Any | None = None
_result_cache: BoundedCache[tuple[float, float, float]] = BoundedCache(
    maxsize=settings.image_inference_cache_size
)

SAFETY_INPUT_SIZE = 224


class ImageSafetyUnavailableError(RuntimeError):
    pass


@dataclass(frozen=True)
class ImageSafetyResult:
    """Probabilities for NSFL (gore), NSFW (adult), and SFW (safe) image classes."""

    nsfl_score: float
    nsfw_score: float
    sfw_score: float

    @property
    def label(self) -> str:
        if self.nsfl_score >= settings.nsfl_threshold:
            return "nsfl"
        if self.nsfw_score >= settings.nsfw_threshold:
            return "nsfw"
        return "sfw"

    @property
    def score(self) -> float:
        if self.label == "nsfl":
            return self.nsfl_score
        if self.label == "nsfw":
            return self.nsfw_score
        return self.sfw_score

    @property
    def is_unsafe(self) -> bool:
        return self.label != "sfw"


class _OnnxImageSafetyClassifier:
    """ONNXRuntime wrapper for OwenElliott/image-safety-classifier-xs."""

    def __init__(self, model_id: str, onnx_filename: str):
        import onnxruntime as ort
        from huggingface_hub import hf_hub_download

        model_path = hf_hub_download(repo_id=model_id, filename=onnx_filename)
        sess_options = ort.SessionOptions()
        sess_options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        sess_options.intra_op_num_threads = optimal_cpu_threads(0.5, minimum=1, maximum=4)
        sess_options.inter_op_num_threads = 1
        sess_options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
        self.session = ort.InferenceSession(
            model_path,
            sess_options=sess_options,
            providers=["CPUExecutionProvider"],
        )
        self.input_name = self.session.get_inputs()[0].name

    def __call__(self, image) -> tuple[float, float, float]:
        import numpy as np
        from PIL import Image

        pre = downscale_image(image, SAFETY_INPUT_SIZE * 2)
        resized = pre.resize((SAFETY_INPUT_SIZE, SAFETY_INPUT_SIZE), Image.Resampling.BILINEAR)
        # Graph bakes normalization and softmax in; expects float32 NCHW in [0, 255].
        array = np.asarray(resized, dtype=np.float32).transpose(2, 0, 1)[None, ...]
        probs = self.session.run(None, {self.input_name: array})[0][0]
        return float(probs[0]), float(probs[1]), float(probs[2])


def get_safety_classifier():
    """Lazily load and cache the ONNX NSFW/NSFL image safety classifier."""
    global _safety_classifier
    if _safety_classifier is None:
        with _load_lock:
            if _safety_classifier is None:
                try:
                    _safety_classifier = _OnnxImageSafetyClassifier(
                        model_id=settings.image_safety_model,
                        onnx_filename=settings.image_safety_onnx_filename,
                    )
                except Exception as exc:
                    logger.exception("Could not load the image safety model")
                    raise ImageSafetyUnavailableError(
                        "Image safety model is unavailable"
                    ) from exc
    return _safety_classifier


def classify_image_safety(content: bytes) -> ImageSafetyResult:
    """Classify uploaded image bytes into sfw, nsfw, or nsfl."""
    try:
        image = decode_rgb_image(content, draft_size=(SAFETY_INPUT_SIZE * 2, SAFETY_INPUT_SIZE * 2))
    except InvalidImageError:
        raise
    except ImportError as exc:
        logger.exception("Pillow is unavailable")
        raise ImageSafetyUnavailableError("Image decoder is unavailable") from exc

    classifier = get_safety_classifier()
    content_hash = image_content_hash(content)
    cached = _result_cache.get(classifier, content_hash)
    if cached is not None:
        nsfl_score, nsfw_score, sfw_score = cached
        return ImageSafetyResult(
            nsfl_score=nsfl_score,
            nsfw_score=nsfw_score,
            sfw_score=sfw_score,
        )

    try:
        with _inference_lock:
            nsfl_score, nsfw_score, sfw_score = classifier(image)
    except ImageSafetyUnavailableError:
        raise
    except Exception as exc:
        logger.exception("Image safety inference failed")
        raise ImageSafetyUnavailableError("Image safety model is unavailable") from exc

    _result_cache.set(classifier, content_hash, (nsfl_score, nsfw_score, sfw_score))
    return ImageSafetyResult(
        nsfl_score=nsfl_score,
        nsfw_score=nsfw_score,
        sfw_score=sfw_score,
    )
