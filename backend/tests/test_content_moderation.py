from threading import Barrier, Thread
from unittest.mock import Mock

import pytest

from app.content_moderation import (
    ContentModerationUnavailableError,
    ModerationResult,
    _find_profanity,
    _generate_with_fallback,
    _moderate_image_live,
    moderate_image,
    moderate_text,
)
from app.image_authenticity import ImageAuthenticityResult
from app.routers import media as media_router
from app.routers import posts as posts_router


def test_text_violation_is_rejected_before_post_creation(client, registered, monkeypatch):
    _, headers = registered
    monkeypatch.setattr(
        posts_router,
        "moderate_text",
        lambda _: ModerationResult(False, "hate speech", "Nội dung công kích nhóm người", 94),
    )

    response = client.post(
        "/api/v1/posts",
        headers=headers,
        json={"content": "Nội dung bị gắn cờ", "media_ids": []},
    )

    assert response.status_code == 422
    assert response.json()["detail"]["category"] == "hate speech"


@pytest.mark.parametrize("text", ["địt", "ĐỊT!", "địt, thật à?", "nói dm đi"])
def test_profanity_is_rejected_deterministically_in_text(client, registered, monkeypatch, text):
    _, headers = registered
    monkeypatch.setattr(posts_router, "moderate_text", moderate_text)

    response = client.post(
        "/api/v1/posts",
        headers=headers,
        json={"content": text, "media_ids": []},
    )

    assert response.status_code == 422
    assert response.json()["detail"]["category"] == "profanity"


def test_ai_generated_image_detection_result_is_returned_on_post_media(client, registered, monkeypatch, test_upload_dir):
    _, headers = registered
    monkeypatch.setattr(media_router.settings, "upload_dir", str(test_upload_dir))
    monkeypatch.setattr(
        media_router,
        "classify_image",
        lambda _: ImageAuthenticityResult(fake_score=0.98, real_score=0.02),
    )
    monkeypatch.setattr(media_router, "moderate_image", lambda *_: ModerationResult(True, confidence=99))
    monkeypatch.setattr(posts_router, "moderate_text", lambda _: ModerationResult(True, confidence=99))

    uploaded = client.post(
        "/api/v1/media",
        headers=headers,
        files={"file": ("ai-image.png", b"image bytes", "image/png")},
    )
    assert uploaded.status_code == 201, uploaded.text
    assert uploaded.json()["is_ai_generated"] is True

    created = client.post(
        "/api/v1/posts",
        headers=headers,
        json={"content": "Ảnh do AI tạo", "media_ids": [uploaded.json()["id"]]},
    )
    assert created.status_code == 201, created.text
    assert created.json()["media"][0]["is_ai_generated"] is True


def test_ai_origin_alone_is_not_a_moderation_violation():
    from app.content_moderation import SYSTEM_POLICY

    assert "AI-generated or AI-edited origin alone is not a violation" in SYSTEM_POLICY
    assert "must not cause rejection" in SYSTEM_POLICY


def test_profanity_tokenizer_ignores_substrings_and_normalizes_unicode():
    assert _find_profanity("địt") == "địt"
    assert _find_profanity("ĐỊT!") == "địt"
    assert _find_profanity("địt, thôi") == "địt"
    assert _find_profanity("dịch vụ tốt") is None


def test_allowed_text_is_moderated_and_saved(client, registered, monkeypatch):
    _, headers = registered
    moderation = Mock(return_value=ModerationResult(True, confidence=97))
    monkeypatch.setattr(posts_router, "moderate_text", moderation)

    response = client.post(
        "/api/v1/posts",
        headers=headers,
        json={"content": "Bài viết bình thường", "media_ids": []},
    )

    assert response.status_code == 201, response.text
    moderation.assert_called_once_with("Bài viết bình thường")
    assert response.json()["moderation_status"] == "clear"


def test_provider_failure_uses_fallback_model(monkeypatch):
    from app import content_moderation as moderation

    monkeypatch.setattr(moderation.settings, "moderation_model", "primary")
    monkeypatch.setattr(moderation.settings, "moderation_fallback_model", "fallback")
    generated_models = []

    def generate_content(*, model, contents, config):
        generated_models.append(model)
        if model == "primary":
            raise RuntimeError("temporarily overloaded")
        return Mock(text='{"allowed": true, "category": null, "reason": null, "confidence": 99}')

    client = Mock()
    client.models.generate_content.side_effect = generate_content
    result = _generate_with_fallback(client, contents="benign text")

    assert generated_models == ["primary", "fallback"]
    assert result.allowed is True
    assert result.confidence == 99


def test_provider_failure_raises_temporary_unavailable_after_fallback(monkeypatch):
    from app import content_moderation as moderation

    monkeypatch.setattr(moderation.settings, "moderation_model", "primary")
    monkeypatch.setattr(moderation.settings, "moderation_fallback_model", "fallback")
    client = Mock()
    client.models.generate_content.side_effect = RuntimeError("provider unavailable")

    with pytest.raises(ContentModerationUnavailableError, match="temporarily unavailable"):
        _generate_with_fallback(client, contents="benign text")

    assert client.models.generate_content.call_count == 2


def test_image_checks_run_in_parallel_and_violations_are_rejected(client, registered, monkeypatch, test_upload_dir):
    _, headers = registered
    monkeypatch.setattr(media_router.settings, "upload_dir", str(test_upload_dir))
    barrier = Barrier(2, timeout=5)
    completed = []

    def classify(_):
        barrier.wait()
        completed.append("authenticity")
        return ImageAuthenticityResult(fake_score=0.05, real_score=0.95)

    def moderate(*_):
        barrier.wait()
        completed.append("moderation")
        return ModerationResult(False, "profanity", "Ảnh vi phạm", 100)

    monkeypatch.setattr(media_router, "classify_image", classify)
    monkeypatch.setattr(media_router, "moderate_image", moderate)

    response = client.post(
        "/api/v1/media",
        headers=headers,
        files={"file": ("photo.png", b"test image", "image/png")},
    )

    assert response.status_code == 422
    assert response.json()["detail"] == "Ảnh vi phạm tiêu chuẩn, vui lòng dùng ảnh khác."
    assert sorted(completed) == ["authenticity", "moderation"]
    assert list(test_upload_dir.iterdir()) == []


def test_image_violation_is_rejected_without_saving_file(client, registered, monkeypatch, test_upload_dir):
    _, headers = registered
    monkeypatch.setattr(media_router.settings, "upload_dir", str(test_upload_dir))
    monkeypatch.setattr(
        media_router,
        "classify_image",
        lambda _: ImageAuthenticityResult(fake_score=0.1, real_score=0.9),
    )
    monkeypatch.setattr(
        media_router,
        "moderate_image",
        lambda *_: ModerationResult(False, "sexual content", "Ảnh chứa nội dung cấm", 99),
    )

    response = client.post(
        "/api/v1/media",
        headers=headers,
        files={"file": ("photo.png", b"test image", "image/png")},
    )

    assert response.status_code == 422
    assert response.json()["detail"] == "Ảnh vi phạm tiêu chuẩn, vui lòng dùng ảnh khác."
    assert list(test_upload_dir.iterdir()) == []


def test_moderated_image_can_be_used_as_avatar(client, registered, monkeypatch, test_upload_dir):
    _, headers = registered
    monkeypatch.setattr(media_router.settings, "upload_dir", str(test_upload_dir))
    monkeypatch.setattr(
        media_router,
        "classify_image",
        lambda _: ImageAuthenticityResult(fake_score=0.02, real_score=0.98),
    )
    monkeypatch.setattr(media_router, "moderate_image", lambda *_: ModerationResult(True, confidence=99))

    uploaded = client.post(
        "/api/v1/media",
        headers=headers,
        files={"file": ("avatar.png", b"image bytes", "image/png")},
    )
    assert uploaded.status_code == 201, uploaded.text

    updated = client.patch(
        "/api/v1/users/me",
        headers=headers,
        json={"avatar_url": uploaded.json()["url"]},
    )

    assert updated.status_code == 200, updated.text
    assert updated.json()["avatar_url"] == uploaded.json()["url"]


def test_unmoderated_or_other_users_image_cannot_be_avatar(client, registered, monkeypatch, test_upload_dir):
    _, owner_headers = registered
    monkeypatch.setattr(media_router.settings, "upload_dir", str(test_upload_dir))
    monkeypatch.setattr(
        media_router,
        "classify_image",
        lambda _: ImageAuthenticityResult(fake_score=0.02, real_score=0.98),
    )
    monkeypatch.setattr(media_router, "moderate_image", lambda *_: ModerationResult(True, confidence=99))
    uploaded = client.post(
        "/api/v1/media",
        headers=owner_headers,
        files={"file": ("avatar.png", b"image bytes", "image/png")},
    )
    assert uploaded.status_code == 201, uploaded.text

    unverified = client.patch(
        "/api/v1/users/me",
        headers=owner_headers,
        json={"avatar_url": "http://localhost:8000/uploads/unverified.png"},
    )
    assert unverified.status_code == 422

    other = client.post(
        "/api/v1/auth/register",
        json={"email": "other@example.com", "username": "other.user", "password": "Password123!"},
    ).json()
    other_headers = {"Authorization": f"Bearer {other['access_token']}"}
    not_owned = client.patch(
        "/api/v1/users/me",
        headers=other_headers,
        json={"avatar_url": uploaded.json()["url"]},
    )
    assert not_owned.status_code == 422


def test_image_moderation_uses_live_session_and_parses_transcript(monkeypatch):
    from app import content_moderation as moderation
    from google.genai import types

    image_part = types.Part.from_bytes(data=b"image bytes", mime_type="image/png")
    response = Mock()
    response.server_content.output_transcription.text = (
        "QUYẾT ĐỊNH: REJECTED | NHÓM: profanity | LÝ DO: Ảnh có chữ tục"
    )
    response.server_content.model_turn = None
    response.server_content.turn_complete = True

    class Receive:
        def __init__(self):
            self.sent = False

        def __aiter__(self):
            return self

        async def __anext__(self):
            if self.sent:
                raise StopAsyncIteration
            self.sent = True
            return response

    class LiveSession:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            return False

        async def send_client_content(self, *, turns, turn_complete):
            assert turn_complete is True
            assert image_part in turns.parts
            assert "Speak exactly one moderation decision" in turns.parts[0].text

        def receive(self):
            return Receive()

    client = Mock()
    client.aio.live.connect.return_value = LiveSession()
    monkeypatch.setattr(moderation.settings, "moderation_live_image_model", "gemini-4-live-test")
    result = _moderate_image_live(client, image_part)

    client.aio.live.connect.assert_called_once()
    assert client.aio.live.connect.call_args.kwargs["model"] == "gemini-4-live-test"
    config = client.aio.live.connect.call_args.kwargs["config"]
    assert config.response_modalities == ["AUDIO"]
    assert config.output_audio_transcription.language_codes == ["vi-VN"]
    assert "Strict app rule" in config.system_instruction
    assert "profanity" in config.system_instruction
    assert result.allowed is False
    assert result.category == "profanity"


def test_moderate_image_builds_live_image_part(monkeypatch):
    from app import content_moderation as moderation
    from google.genai import types

    client = Mock()
    client.aio.live.connect.return_value = None
    image_part = types.Part.from_bytes(data=b"test image", mime_type="image/png")
    part_builder = Mock(return_value=image_part)
    monkeypatch.setattr(moderation, "_client", lambda: client)
    monkeypatch.setattr(moderation, "_image_part", part_builder)
    monkeypatch.setattr(moderation, "_moderate_image_live", lambda live_client, part: ModerationResult(True))

    result = moderation.moderate_image(b"test image", "image/png")

    part_builder.assert_called_once_with(b"test image", "image/png")
    assert result.allowed is True


def test_short_video_post_skips_text_moderation(client, registered, monkeypatch, test_upload_dir):
    _, headers = registered
    monkeypatch.setattr(media_router.settings, "upload_dir", str(test_upload_dir))
    uploaded = client.post(
        "/api/v1/media",
        headers=headers,
        files={"file": ("clip.mp4", b"video bytes", "video/mp4")},
    )
    assert uploaded.status_code == 201, uploaded.text
    review = Mock(side_effect=AssertionError("short posts skip moderation"))
    monkeypatch.setattr(posts_router, "moderate_text", review)

    response = client.post(
        "/api/v1/posts",
        headers=headers,
        json={"content": "Short caption", "media_ids": [uploaded.json()["id"]], "is_short": True},
    )

    assert response.status_code == 201, response.text
    review.assert_not_called()


def test_video_upload_skips_image_moderation(client, registered, monkeypatch, test_upload_dir):
    _, headers = registered
    monkeypatch.setattr(media_router.settings, "upload_dir", str(test_upload_dir))
    moderation = Mock(side_effect=AssertionError("video must not be moderated as an image"))
    monkeypatch.setattr(media_router, "moderate_image", moderation)

    response = client.post(
        "/api/v1/media",
        headers=headers,
        files={"file": ("clip.mp4", b"video bytes", "video/mp4")},
    )

    assert response.status_code == 201, response.text
    moderation.assert_not_called()
