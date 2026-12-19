import logging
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
_ocr_engine: Any | None = None
_result_cache: BoundedCache[str] = BoundedCache(maxsize=settings.image_inference_cache_size)

MAX_OCR_CHARS = 2000


class OCRUnavailableError(RuntimeError):
    pass


def get_ocr_engine():
    """Lazily initialize and cache the RapidOCR engine."""
    global _ocr_engine
    if _ocr_engine is None:
        with _load_lock:
            if _ocr_engine is None:
                try:
                    from rapidocr_onnxruntime import RapidOCR

                    threads = optimal_cpu_threads(0.5, minimum=1, maximum=4)
                    try:
                        _ocr_engine = RapidOCR(intra_op_num_threads=threads, inter_op_num_threads=1)
                    except TypeError:
                        _ocr_engine = RapidOCR()
                except Exception as exc:
                    logger.exception("Could not initialize RapidOCR engine")
                    raise OCRUnavailableError("OCR engine is unavailable") from exc
    return _ocr_engine


def extract_text_from_image(content: bytes) -> str:
    """Extract readable text lines from uploaded image bytes."""
    import numpy as np

    max_side = settings.image_ocr_max_side
    try:
        image = decode_rgb_image(content, draft_size=(max_side, max_side))
    except InvalidImageError:
        raise
    except ImportError as exc:
        raise OCRUnavailableError("Pillow is unavailable") from exc

    engine = get_ocr_engine()
    content_hash = image_content_hash(content)
    cached = _result_cache.get(engine, content_hash)
    if cached is not None:
        return cached

    prepared = downscale_image(image, max_side)
    try:
        with _inference_lock:
            result, _ = engine(np.asarray(prepared))
    except OCRUnavailableError:
        raise
    except Exception as exc:
        logger.exception("OCR inference failed")
        raise OCRUnavailableError("OCR inference failed") from exc

    if not result:
        text = ""
    else:
        lines = [str(item[1]).strip() for item in result if len(item) >= 2 and str(item[1]).strip()]
        text = "\n".join(lines)[:MAX_OCR_CHARS]

    _result_cache.set(engine, content_hash, text)
    return text
