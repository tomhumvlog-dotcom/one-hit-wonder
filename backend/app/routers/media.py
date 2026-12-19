import asyncio
import logging
import os
import time
import uuid
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.deps import get_current_user
from app.image_authenticity import (
    ImageAuthenticityUnavailableError,
    InvalidImageError,
    classify_image,
)
from app.image_ocr import OCRUnavailableError, extract_text_from_image
from app.image_safety import ImageSafetyUnavailableError, classify_image_safety
from app.models import Media, User
from app.schemas import MediaOut, Message

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/media", tags=["Media"])

IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}
VIDEO_TYPES = {"video/mp4": ".mp4", "video/webm": ".webm"}
ALLOWED_TYPES = IMAGE_TYPES | VIDEO_TYPES


@router.post("", response_model=MediaOut, status_code=status.HTTP_201_CREATED)
async def upload_media(
    request: Request,
    file: UploadFile = File(...),
    purpose: Literal["post", "avatar"] = Query(default="post"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    content_type = file.content_type or ""
    if content_type not in ALLOWED_TYPES:
        raise HTTPException(status_code=415, detail="Định dạng tệp không được hỗ trợ")

    content = await file.read(settings.max_upload_mb * 1024 * 1024 + 1)
    if len(content) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"Tệp vượt quá {settings.max_upload_mb} MB")

    is_ai_generated = None
    ai_score = None
    safety_label = None
    safety_score = None
    ocr_text = None
    if content_type in IMAGE_TYPES:
        started_at = time.perf_counter()
        if purpose == "avatar":
            try:
                safety_result = await run_in_threadpool(classify_image_safety, content)
            except InvalidImageError:
                raise HTTPException(status_code=415, detail="Tệp tải lên không phải là ảnh hợp lệ")
            except (ImageSafetyUnavailableError, Exception):
                safety_result = None
            if safety_result is not None:
                safety_label = safety_result.label
                safety_score = safety_result.score
                if (
                    settings.moderation_enabled
                    and safety_result.is_unsafe
                    and safety_result.score >= settings.moderation_block_threshold
                ):
                    raise HTTPException(
                        status_code=422,
                        detail="Ảnh đại diện có dấu hiệu nội dung không phù hợp.",
                    )
        else:
            auth_task = run_in_threadpool(classify_image, content)
            safety_task = run_in_threadpool(classify_image_safety, content)
            ocr_task = run_in_threadpool(extract_text_from_image, content)
            results = await asyncio.gather(auth_task, safety_task, ocr_task, return_exceptions=True)
            auth_result, safety_result, extracted = results

            if isinstance(auth_result, InvalidImageError) or (
                isinstance(safety_result, InvalidImageError) and isinstance(auth_result, BaseException)
            ):
                raise HTTPException(status_code=415, detail="Tệp tải lên không phải là ảnh hợp lệ")
            if isinstance(auth_result, ImageAuthenticityUnavailableError):
                is_ai_generated = None
                ai_score = None
            elif isinstance(auth_result, BaseException):
                is_ai_generated = None
                ai_score = None
            else:
                is_ai_generated = auth_result.is_ai_generated
                ai_score = auth_result.fake_score

            if not isinstance(safety_result, (ImageSafetyUnavailableError, BaseException)):
                safety_label = safety_result.label
                safety_score = safety_result.score
            if not isinstance(extracted, (InvalidImageError, OCRUnavailableError, BaseException)):
                ocr_text = extracted or None

        elapsed_ms = (time.perf_counter() - started_at) * 1000
        logger.info("Analyzed %s image (%d bytes) in %.1f ms", purpose, len(content), elapsed_ms)

    suffix = ALLOWED_TYPES[content_type]
    filename = f"{uuid.uuid4().hex}{suffix}"
    upload_dir = Path(settings.upload_dir)
    upload_dir.mkdir(parents=True, exist_ok=True)
    path = upload_dir / filename
    path.write_bytes(content)

    media = Media(
        owner_id=user.id,
        url=str(request.base_url).rstrip("/") + f"/uploads/{filename}",
        storage_path=str(path),
        mime_type=content_type,
        size_bytes=len(content),
        is_ai_generated=is_ai_generated,
        ai_score=ai_score,
        safety_label=safety_label,
        safety_score=safety_score,
        ocr_text=ocr_text,
    )
    try:
        db.add(media)
        db.commit()
        db.refresh(media)
    except Exception:
        db.rollback()
        path.unlink(missing_ok=True)
        raise
    return media


@router.get("/{media_id}", response_model=MediaOut)
def get_media(media_id: uuid.UUID, db: Session = Depends(get_db)):
    media = db.get(Media, media_id)
    if not media:
        raise HTTPException(status_code=404, detail="Media not found")
    return media


@router.delete("/{media_id}", response_model=Message)
def delete_media(
    media_id: uuid.UUID,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    media = db.get(Media, media_id)
    if not media:
        raise HTTPException(status_code=404, detail="Media not found")
    if media.owner_id != user.id:
        raise HTTPException(status_code=403, detail="You can only delete your own media")
    if media.post_id:
        raise HTTPException(status_code=409, detail="Delete the post that uses this media")
    path = Path(media.storage_path).resolve()
    root = Path(settings.upload_dir).resolve()
    if root in path.parents and path.exists():
        os.remove(path)
    db.delete(media)
    db.commit()
    return Message(message="Media deleted")
