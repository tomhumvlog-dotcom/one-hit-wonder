from io import BytesIO


class InvalidImageError(ValueError):
    pass


def decode_rgb_image(content: bytes):
    """Decode raw uploaded bytes into an RGB Pillow image."""
    from PIL import Image, UnidentifiedImageError

    try:
        with Image.open(BytesIO(content)) as source:
            source.load()
            return source.convert("RGB")
    except (OSError, UnidentifiedImageError, ValueError) as exc:
        raise InvalidImageError("The uploaded file is not a valid image") from exc
