from datetime import datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models import Friendship, GameLeaderboard, User
from app.services import user_public

router = APIRouter(prefix="/games", tags=["Vice Social City"])


class ScoreUpdate(BaseModel):
    cash: int = Field(ge=0, le=100_000_000)
    wanted: int = Field(ge=0, le=5)
    distance_driven: float = Field(ge=0, le=1_000_000_000)
    missions_completed: int = Field(ge=0, le=100_000)
    score: int = Field(ge=0, le=1_000_000_000)


@router.post("/score")
def update_score(payload: ScoreUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    record = db.get(GameLeaderboard, user.id)
    if record is None:
        record = GameLeaderboard(user_id=user.id)
        db.add(record)
    record.cash = payload.cash
    record.wanted = payload.wanted
    record.distance_driven = payload.distance_driven
    record.missions_completed = payload.missions_completed
    record.score = payload.score
    record.updated_at = datetime.now().astimezone()
    db.commit()
    return {"message": "Vice Social City score saved", "score": record.score}


@router.get("/leaderboard")
def leaderboard(limit: int = 20, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    limit = max(1, min(limit, 100))
    friendships = db.scalars(select(Friendship).where(Friendship.status == "accepted", or_(
        Friendship.requester_id == user.id, Friendship.addressee_id == user.id))).all()
    friend_ids = {row.addressee_id if row.requester_id == user.id else row.requester_id for row in friendships}
    friend_ids.add(user.id)
    records = db.scalars(select(GameLeaderboard).where(GameLeaderboard.user_id.in_(friend_ids)).order_by(
        GameLeaderboard.score.desc(), GameLeaderboard.updated_at.asc()).limit(limit)).all()
    return {"items": [{"user": user_public(db, db.get(User, row.user_id), user), "score": row.score,
                        "cash": row.cash, "wanted": row.wanted, "distance_driven": row.distance_driven,
                        "missions_completed": row.missions_completed, "updated_at": row.updated_at} for row in records]}
