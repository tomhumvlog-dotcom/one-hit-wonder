import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models import DirectMessage, Friendship, Media, Post, User
from app.services import user_public

router = APIRouter(tags=["Friends and messages"])


class MessageCreate(BaseModel):
    content: str = Field(default="", max_length=2000)
    media_id: uuid.UUID | None = None
    post_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def has_payload(self):
        if not self.content.strip() and not self.media_id and not self.post_id:
            raise ValueError("Tin nhắn cần nội dung, ảnh hoặc bài viết")
        return self


def are_friends(db: Session, first: uuid.UUID, second: uuid.UUID) -> bool:
    row = db.scalar(select(Friendship).where(
        Friendship.status == "accepted",
        or_(and_(Friendship.requester_id == first, Friendship.addressee_id == second),
            and_(Friendship.requester_id == second, Friendship.addressee_id == first)),
    ))
    return row is not None


def _message_out(db: Session, item: DirectMessage, viewer: User):
    sender = db.get(User, item.sender_id)
    media = db.get(Media, item.media_id) if item.media_id else None
    media_data = {"id": media.id, "url": media.url, "mime_type": media.mime_type,
                  "size_bytes": media.size_bytes, "created_at": media.created_at} if media else None
    post = db.get(Post, item.post_id) if item.post_id else None
    post_data = None
    if post:
        author = db.get(User, post.author_id)
        post_data = {"id": post.id, "content": post.content, "author": user_public(db, author, viewer)}
    return {"id": item.id, "content": item.content, "sender": user_public(db, sender, viewer),
            "recipient_id": item.recipient_id, "media": media_data, "post": post_data,
            "created_at": item.created_at, "read_at": item.read_at}


@router.post("/friends/requests/{user_id}", status_code=status.HTTP_201_CREATED)
def send_request(user_id: uuid.UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user_id == user.id:
        raise HTTPException(400, "Bạn không thể tự kết bạn với mình")
    target = db.get(User, user_id)
    if not target or target.status.value != "active":
        raise HTTPException(404, "Không tìm thấy người dùng")
    existing = db.scalar(select(Friendship).where(or_(
        and_(Friendship.requester_id == user.id, Friendship.addressee_id == user_id),
        and_(Friendship.requester_id == user_id, Friendship.addressee_id == user.id),
    )))
    if existing:
        if existing.status == "accepted": raise HTTPException(409, "Hai bạn đã là bạn bè")
        if existing.requester_id == user_id: existing.status = "accepted"
        else: raise HTTPException(409, "Lời mời kết bạn đã được gửi")
    else:
        db.add(Friendship(requester_id=user.id, addressee_id=user_id))
    db.commit()
    return {"message": "Đã gửi hoặc chấp nhận lời mời kết bạn"}


@router.get("/friends")
def friends(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Friendship).where(Friendship.status == "accepted", or_(
        Friendship.requester_id == user.id, Friendship.addressee_id == user.id))).all()
    ids = [r.addressee_id if r.requester_id == user.id else r.requester_id for r in rows]
    people = db.scalars(select(User).where(User.id.in_(ids))).all() if ids else []
    return {"items": [user_public(db, p, user) for p in people]}


@router.get("/friends/requests")
def incoming_requests(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Friendship).where(Friendship.addressee_id == user.id, Friendship.status == "pending")).all()
    return {"items": [user_public(db, db.get(User, r.requester_id), user) for r in rows]}


@router.delete("/friends/{user_id}")
def remove_friend(user_id: uuid.UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.scalar(select(Friendship).where(Friendship.status == "accepted", or_(
        and_(Friendship.requester_id == user.id, Friendship.addressee_id == user_id),
        and_(Friendship.requester_id == user_id, Friendship.addressee_id == user.id))))
    if row: db.delete(row); db.commit()
    return {"message": "Đã cập nhật danh sách bạn bè"}


@router.get("/messages/conversations")
def conversations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Friendship).where(Friendship.status == "accepted", or_(
        Friendship.requester_id == user.id, Friendship.addressee_id == user.id))).all()
    result = []
    for relation in rows:
        friend_id = relation.addressee_id if relation.requester_id == user.id else relation.requester_id
        last = db.scalar(select(DirectMessage).where(or_(
            and_(DirectMessage.sender_id == user.id, DirectMessage.recipient_id == friend_id),
            and_(DirectMessage.sender_id == friend_id, DirectMessage.recipient_id == user.id),
        )).order_by(DirectMessage.created_at.desc()).limit(1))
        friend = db.get(User, friend_id)
        result.append({"user": user_public(db, friend, user), "last_message": _message_out(db, last, user) if last else None})
    result.sort(key=lambda item: item["last_message"]["created_at"] if item["last_message"] else "", reverse=True)
    return {"items": result}


@router.get("/messages/{user_id}")
def conversation(user_id: uuid.UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not are_friends(db, user.id, user_id): raise HTTPException(403, "Chỉ có thể nhắn tin với bạn bè")
    rows = db.scalars(select(DirectMessage).where(or_(
        and_(DirectMessage.sender_id == user.id, DirectMessage.recipient_id == user_id),
        and_(DirectMessage.sender_id == user_id, DirectMessage.recipient_id == user.id),
    )).order_by(DirectMessage.created_at.asc()).limit(500)).all()
    now = datetime.now(UTC)
    for item in rows:
        if item.recipient_id == user.id and item.read_at is None: item.read_at = now
    db.commit()
    return {"items": [_message_out(db, item, user) for item in rows]}


@router.post("/messages/{user_id}", status_code=201)
def send_message(user_id: uuid.UUID, payload: MessageCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not are_friends(db, user.id, user_id): raise HTTPException(403, "Chỉ có thể nhắn tin với bạn bè")
    if payload.media_id:
        media = db.get(Media, payload.media_id)
        if not media or media.owner_id != user.id or media.post_id is not None:
            raise HTTPException(403, "Ảnh không hợp lệ hoặc không thuộc về bạn")
    if payload.post_id:
        post = db.get(Post, payload.post_id)
        if not post or post.is_blocked: raise HTTPException(404, "Không tìm thấy bài viết")
    item = DirectMessage(sender_id=user.id, recipient_id=user_id, content=payload.content.strip(), media_id=payload.media_id, post_id=payload.post_id)
    db.add(item); db.commit(); db.refresh(item)
    return _message_out(db, item, user)
