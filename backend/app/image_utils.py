import hashlib
import os
import weakref
from collections import OrderedDict
from io import BytesIO
from threading import Lock
from typing import Any, Generic, TypeVar

T = TypeVar("T")


class InvalidImageError(ValueError):
    pass


class BoundedCache(Generic[T]):
    """Thread-safe LRU cache scoped to live model instances (auto-evicts GC'd objects)."""

    def __init__(self, maxsize: int = 256):
        self.maxsize = max(0, maxsize)
        self._by_owner: weakref.WeakKeyDictionary[Any, OrderedDict[str, T]] = (
            weakref.WeakKeyDictionary()
        )
        self._lock = Lock()

    def get(self, owner: Any, key: str) -> T | None:
        if self.maxsize <= 0:
            return None
        with self._lock:
            try:
                bucket = self._by_owner.get(owner)
            except TypeError:
                return None
            if bucket is None:
                return None
            value = bucket.get(key)
            if value is not None:
                bucket.move_to_end(key)
            return value

    def set(self, owner: Any, key: str, value: T) -> None:
        if self.maxsize <= 0:
            return
        with self._lock:
            try:
                bucket = self._by_owner.get(owner)
                if bucket is None:
                    bucket = OrderedDict()
                    self._by_owner[owner] = bucket
            except TypeError:
                return
            bucket[key] = value
            bucket.move_to_end(key)
            while len(bucket) > self.maxsize:
                bucket.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._by_owner.clear()


def image_content_hash(content: bytes) -> str:
    """Compute a fast SHA-256 digest for image deduplication caching."""
    return hashlib.sha256(content).hexdigest()


def optimal_cpu_threads(share: float = 0.5, minimum: int = 1, maximum: int = 4) -> int:
    """Choose a balanced thread count to avoid CPU oversubscription across concurrent models."""
    cores = os.cpu_count() or 2
    target = int(round(cores * share))
    return max(minimum, min(maximum, target))


def decode_rgb_image(content: bytes, draft_size: tuple[int, int] | None = None):
    """Decode raw uploaded bytes into an RGB Pillow image, using JPEG draft decoding when possible."""
    from PIL import Image, ImageOps, UnidentifiedImageError

    try:
        with Image.open(BytesIO(content)) as source:
            if draft_size is not None and source.format == "JPEG":
                try:
                    source.draft("RGB", draft_size)
                except Exception:
                    pass
            source.load()
            try:
                source = ImageOps.exif_transpose(source)
            except Exception:
                pass
            return source.convert("RGB")
    except (OSError, UnidentifiedImageError, ValueError) as exc:
        raise InvalidImageError("The uploaded file is not a valid image") from exc


def downscale_image(image, max_side: int):
    """Proportionally downscale an image when its longest edge exceeds max_side."""
    from PIL import Image

    width, height = image.size
    longest = max(width, height)
    if longest <= max_side or max_side <= 0:
        return image
    scale = max_side / float(longest)
    new_size = (max(1, int(round(width * scale))), max(1, int(round(height * scale))))
    return image.resize(new_size, Image.Resampling.BILINEAR)
