from io import BytesIO

import pytest
from PIL import Image

from app import image_safety
from app.image_authenticity import ImageAuthenticityResult
from app.image_safety import ImageSafetyResult, ImageSafetyUnavailableError
from app.image_utils import InvalidImageError
from app.routers import media as media_router


def png_bytes() -> bytes:
    buf = BytesIO()
    Image.new("RGB", (8, 8), color="white").save(buf, format="PNG")
    return buf.getvalue()


def test_classify_image_safety_maps_nsfl_nsfw_and_sfw(monkeypatch):
    monkeypatch.setattr(
        image_safety,
        "get_safety_classifier",
        lambda: lambda _: (0.85, 0.10, 0.05),
    )
    nsfl = image_safety.classify_image_safety(png_bytes())
    assert nsfl.label == "nsfl"
    assert nsfl.score == pytest.approx(0.85)
    assert nsfl.is_unsafe is True

    monkeypatch.setattr(
        image_safety,
        "get_safety_classifier",
        lambda: lambda _: (0.05, 0.78, 0.17),
    )
    nsfw = image_safety.classify_image_safety(png_bytes())
    assert nsfw.label == "nsfw"
    assert nsfw.score == pytest.approx(0.78)
    assert nsfw.is_unsafe is True

    monkeypatch.setattr(
        image_safety,
        "get_safety_classifier",
        lambda: lambda _: (0.01, 0.04, 0.95),
    )
    sfw = image_safety.classify_image_safety(png_bytes())
    assert sfw.label == "sfw"
    assert sfw.score == pytest.approx(0.95)
    assert sfw.is_unsafe is False


def test_classify_image_safety_rejects_invalid_bytes_and_wraps_errors(monkeypatch):
    with pytest.raises(InvalidImageError):
        image_safety.classify_image_safety(b"not an image")

    def fail(_):
        raise RuntimeError("onnx failed")

    monkeypatch.setattr(image_safety, "get_safety_classifier", lambda: fail)
    with pytest.raises(ImageSafetyUnavailableError):
        image_safety.classify_image_safety(png_bytes())


def test_upload_media_stores_ai_and_safety_scores(client, registered, monkeypatch, test_upload_dir):
    _, headers = registered
    monkeypatch.setattr(media_router.settings, "upload_dir", str(test_upload_dir))
    monkeypatch.setattr(
        media_router,
        "classify_image",
        lambda _: ImageAuthenticityResult(fake_score=0.88, real_score=0.12),
    )
    monkeypatch.setattr(
        media_router,
        "classify_image_safety",
        lambda _: ImageSafetyResult(nsfl_score=0.02, nsfw_score=0.91, sfw_score=0.07),
    )

    response = client.post(
        "/api/v1/media",
        headers=headers,
        files={"file": ("sample.png", png_bytes(), "image/png")},
    )
    assert response.status_code == 201, response.text
    payload = response.json()
    assert payload["is_ai_generated"] is True
    assert payload["ai_score"] == pytest.approx(0.88)
    assert payload["safety_label"] == "nsfw"
    assert payload["safety_score"] == pytest.approx(0.91)


def test_upload_avatar_skips_heavy_ai_and_ocr_models(client, registered, monkeypatch, test_upload_dir):
    _, headers = registered
    monkeypatch.setattr(media_router.settings, "upload_dir", str(test_upload_dir))

    def should_not_run(_):
        raise AssertionError("Heavy post-only inference should not run for avatar uploads")

    monkeypatch.setattr(media_router, "classify_image", should_not_run)
    monkeypatch.setattr(media_router, "extract_text_from_image", should_not_run)
    monkeypatch.setattr(
        media_router,
        "classify_image_safety",
        lambda _: ImageSafetyResult(nsfl_score=0.01, nsfw_score=0.02, sfw_score=0.97),
    )

    response = client.post(
        "/api/v1/media?purpose=avatar",
        headers=headers,
        files={"file": ("avatar.png", png_bytes(), "image/png")},
    )
    assert response.status_code == 201, response.text
    payload = response.json()
    assert payload["is_ai_generated"] is None
    assert payload["ocr_text"] is None
    assert payload["safety_label"] == "sfw"
