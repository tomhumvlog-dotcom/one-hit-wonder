import uuid
from io import BytesIO
from unittest.mock import Mock

import httpx
import pytest
from PIL import Image

from app import content_moderation as moderation
from app.image_authenticity import ImageAuthenticityResult
from app.image_safety import ImageSafetyResult
from app.models import ModerationAction, Notification, NotificationType, Post, User, UserRole
from app.routers import media as media_router
from tests.conftest import TestingSession


def png_bytes() -> bytes:
    buf = BytesIO()
    Image.new("RGB", (8, 8), color="white").save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture
def moderation_enabled(monkeypatch):
    monkeypatch.setattr(moderation.settings, "moderation_enabled", True)


def test_profanity_and_scam_prefilter_respects_word_boundaries(moderation_enabled):
    assert moderation.find_profanity("địt") == "địt"
    assert moderation.find_profanity("ĐỊT!") == "địt"
    assert moderation.find_profanity("dịch vụ tốt") is None

    scam = moderation.fast_prefilter(
        "Nhận thưởng 5 triệu ngay tại bit.ly/qua-tang",
        [],
    )
    assert scam is not None
    assert scam.action == ModerationAction.BLOCK
    assert scam.violated_policies == ["scam_spam"]


def test_prefilter_rejects_profane_post_and_unsafe_image_before_persistence(
    client, registered, moderation_enabled, monkeypatch, test_upload_dir
):
    _, headers = registered

    bad_text = client.post(
        "/api/v1/posts",
        headers=headers,
        json={"content": "nói đm đi", "media_ids": []},
    )
    assert bad_text.status_code == 422
    assert bad_text.json()["detail"]["policies"] == ["hate_harassment"]

    monkeypatch.setattr(media_router.settings, "upload_dir", str(test_upload_dir))
    monkeypatch.setattr(
        media_router,
        "classify_image",
        lambda _: ImageAuthenticityResult(fake_score=0.05, real_score=0.95),
    )
    monkeypatch.setattr(
        media_router,
        "classify_image_safety",
        lambda _: ImageSafetyResult(nsfl_score=0.92, nsfw_score=0.05, sfw_score=0.03),
    )
    monkeypatch.setattr(media_router, "extract_text_from_image", lambda _: "")
    uploaded = client.post(
        "/api/v1/media",
        headers=headers,
        files={"file": ("gore.png", png_bytes(), "image/png")},
    ).json()
    assert uploaded["safety_label"] == "nsfl"

    bad_media_post = client.post(
        "/api/v1/posts",
        headers=headers,
        json={"content": "Xem ảnh này", "media_ids": [uploaded["id"]]},
    )
    assert bad_media_post.status_code == 422
    assert bad_media_post.json()["detail"]["policies"] == ["violence_selfharm"]


def test_calibrate_decision_normalizes_confidence_and_protects_ai_images():
    ai_only = moderation.calibrate_decision(
        moderation.ModerationDecision(
            action=moderation.ModerationAction.ALLOW,
            violated_policies=[],
            confidence=0.95,
            reason="",
        ),
        [{"is_ai_generated": True, "ai_score": 0.91}],
    )
    assert ai_only.action == ModerationAction.LABEL
    assert ai_only.violated_policies == ["ai_transparency"]

    low_conf_block = moderation.calibrate_decision(
        moderation.ModerationDecision(
            action=moderation.ModerationAction.BLOCK,
            violated_policies=["hate_harassment"],
            confidence=0.62,
            reason="Nghi ngờ châm biếm",
        ),
        [],
    )
    assert low_conf_block.action == ModerationAction.REVIEW

    text_label_high = moderation.calibrate_decision(
        moderation.ModerationDecision(
            action=moderation.ModerationAction.LABEL,
            violated_policies=["hate_harassment"],
            confidence=0.90,
            reason="Nội dung có dấu hiệu xúc phạm.",
        ),
        [],
    )
    assert text_label_high.action == ModerationAction.BLOCK

    text_label_mid = moderation.calibrate_decision(
        moderation.ModerationDecision(
            action=moderation.ModerationAction.LABEL,
            violated_policies=["hate_harassment"],
            confidence=0.70,
            reason="Có thể gây khó chịu.",
        ),
        [],
    )
    assert text_label_mid.action == ModerationAction.REVIEW


def test_moderate_with_ollama_parses_json_and_handles_offline_gracefully(monkeypatch):
    def fake_post(url, json, timeout):
        assert url.endswith("/api/chat")
        assert json["format"] == "json"
        assert "Chữ ẩn trong ảnh" in json["messages"][1]["content"]
        return Mock(
            raise_for_status=lambda: None,
            json=lambda: {
                "message": {
                    "content": (
                        '{"violated_policies": ["scam_spam", "invalid_policy"], '
                        '"action": "block", "confidence": 95, "reason": "Lừa đảo qua ảnh."}'
                    )
                }
            },
        )

    monkeypatch.setattr(moderation.httpx, "post", fake_post)
    result = moderation.moderate_with_ollama(
        "Xem ảnh nhé",
        [{"ocr_text": "Chữ ẩn trong ảnh", "is_ai_generated": False}],
    )
    assert result.action == ModerationAction.BLOCK
    assert result.violated_policies == ["scam_spam"]
    assert result.confidence == pytest.approx(0.95)

    monkeypatch.setattr(
        moderation.httpx,
        "post",
        lambda *args, **kwargs: (_ for _ in ()).throw(httpx.ConnectError("offline")),
    )
    with pytest.raises(moderation.ModerationUnavailableError):
        moderation.moderate_with_ollama("Xin chào", [])


def test_background_moderation_blocks_post_notifies_and_populates_admin_queue(
    client, registered, moderation_enabled, monkeypatch, test_upload_dir
):
    first, headers = registered
    monkeypatch.setattr(media_router.settings, "upload_dir", str(test_upload_dir))
    monkeypatch.setattr(
        media_router,
        "classify_image",
        lambda _: ImageAuthenticityResult(fake_score=0.05, real_score=0.95),
    )
    monkeypatch.setattr(
        media_router,
        "classify_image_safety",
        lambda _: ImageSafetyResult(nsfl_score=0.01, nsfw_score=0.02, sfw_score=0.97),
    )
    monkeypatch.setattr(media_router, "extract_text_from_image", lambda _: "Nạp rút 100% uy tín")

    uploaded = client.post(
        "/api/v1/media",
        headers=headers,
        files={"file": ("promo.png", png_bytes(), "image/png")},
    ).json()
    assert uploaded["ocr_text"] == "Nạp rút 100% uy tín"

    monkeypatch.setattr(
        moderation,
        "moderate_with_ollama",
        lambda text, signals: moderation.ModerationDecision(
            action=ModerationAction.BLOCK,
            violated_policies=["scam_spam"],
            confidence=0.93,
            reason="Ảnh chứa quảng cáo cờ bạc lừa đảo.",
        ),
    )
    created = client.post(
        "/api/v1/posts",
        headers=headers,
        json={"content": "Mọi người tham khảo", "media_ids": [uploaded["id"]]},
    )
    assert created.status_code == 201, created.text
    post_id = uuid.UUID(created.json()["id"])

    # Background task ran synchronously under TestClient; post should now be blocked and hidden from feed.
    assert client.get(f"/api/v1/posts/{post_id}", headers=headers).status_code == 404

    with TestingSession() as db:
        post = db.get(Post, post_id)
        assert post.is_blocked is True
        assert post.moderation_status == ModerationAction.BLOCK
        assert post.moderation_policies == ["scam_spam"]
        note = db.query(Notification).filter(Notification.post_id == post_id).first()
        assert note is not None
        assert note.type == NotificationType.MODERATION

        admin = db.get(User, uuid.UUID(first["user"]["id"]))
        admin.role = UserRole.ADMIN
        db.commit()

    queue = client.get("/api/v1/admin/moderation-queue", headers=headers)
    assert queue.status_code == 200, queue.text
    assert queue.json()["total"] == 1
    assert queue.json()["items"][0]["moderation_status"] == "block"

    unblocked = client.patch(f"/api/v1/admin/posts/{post_id}/unblock", headers=headers)
    assert unblocked.status_code == 200
    restored = client.get(f"/api/v1/posts/{post_id}", headers=headers)
    assert restored.status_code == 200
    assert restored.json()["moderation_status"] == "allow"


def test_offline_ollama_keeps_post_creation_successful(client, registered, moderation_enabled, monkeypatch):
    _, headers = registered
    monkeypatch.setattr(
        moderation,
        "moderate_with_ollama",
        lambda *_: (_ for _ in ()).throw(moderation.ModerationUnavailableError("offline")),
    )
    created = client.post(
        "/api/v1/posts",
        headers=headers,
        json={"content": "Chào buổi chiều mọi người!", "media_ids": []},
    )
    assert created.status_code == 201
    assert created.json()["moderation_status"] == "pending"
