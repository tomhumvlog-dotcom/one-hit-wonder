from io import BytesIO

import pytest
from PIL import Image

from app import image_authenticity
from app.image_authenticity import ImageAuthenticityUnavailableError


def image_bytes() -> bytes:
    content = BytesIO()
    Image.new("RGB", (2, 2), color="white").save(content, format="PNG")
    return content.getvalue()


def test_classify_image_maps_notebook_labels(monkeypatch):
    monkeypatch.setattr(
        image_authenticity,
        "get_classifier",
        lambda: lambda _: (0.92, 0.08),
    )

    result = image_authenticity.classify_image(image_bytes())

    assert result.real_score == pytest.approx(0.08)
    assert result.fake_score == pytest.approx(0.92)
    assert result.is_ai_generated is True


def test_resolve_fake_label_index():
    assert image_authenticity._resolve_fake_label_index({"real": 0, "fake": 1}) == 1
    assert image_authenticity._resolve_fake_label_index({"AI": 0, "human": 1}) == 0
    assert image_authenticity._resolve_fake_label_index(None) == 1


def test_classify_image_respects_threshold(monkeypatch):
    monkeypatch.setattr(
        image_authenticity,
        "get_classifier",
        lambda: lambda _: (0.72, 0.28),
    )

    result = image_authenticity.classify_image(image_bytes())
    assert result.fake_score == pytest.approx(0.72)
    assert result.is_ai_generated is False


def test_classify_image_wraps_inference_errors(monkeypatch):
    def fail(_):
        raise RuntimeError("inference failed")

    monkeypatch.setattr(image_authenticity, "get_classifier", lambda: fail)

    with pytest.raises(ImageAuthenticityUnavailableError):
        image_authenticity.classify_image(image_bytes())


def test_classify_image_caches_repeated_identical_uploads(monkeypatch):
    calls = 0

    def fake_classifier(_):
        nonlocal calls
        calls += 1
        return (0.91, 0.09)

    monkeypatch.setattr(image_authenticity, "get_classifier", lambda: fake_classifier)
    payload = image_bytes()

    first = image_authenticity.classify_image(payload)
    second = image_authenticity.classify_image(payload)

    assert calls == 1
    assert first == second
    assert first.is_ai_generated is True
