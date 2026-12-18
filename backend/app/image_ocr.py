import logging
from threading import Lock
from typing import Any

from app.image_utils import InvalidImageError, decode_rgb_image

logger = logging.getLogger(__name__)

_load_lock = Lock()
_inference_lock = Lock()
_ocr_engine: Any | None = None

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

                    _ocr_engine = RapidOCR()
                except Exception as exc:
                    logger.exception("Could not initialize RapidOCR engine")
                    raise OCRUnavailableError("OCR engine is unavailable") from exc
    return _ocr_engine


def extract_text_from_image(content: bytes) -> str:
    """Extract readable text lines from uploaded image bytes."""
    import numpy as np

    try:
        image = decode_rgb_image(content)
    except InvalidImageError:
        raise
    except ImportError as exc:
        raise OCRUnavailableError("Pillow is unavailable") from exc

    try:
        with _inference_lock:
            result, _ = get_ocr_engine()(np.asarray(image))
    except OCRUnavailableError:
        raise
    except Exception as exc:
        logger.exception("OCR inference failed")
        raise OCRUnavailableError("OCR inference failed") from exc

    if not result:
        return ""
    lines = [str(item[1]).strip() for item in result if len(item) >= 2 and str(item[1]).strip()]
    return "\n".join(lines)[:MAX_OCR_CHARS]
