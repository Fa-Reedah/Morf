from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.db.models import ActivityLog, User
from app.db.session import get_db
from app.schemas.deploy import ActivityResponse

router = APIRouter(prefix='/api/activity', tags=['activity'])


@router.get('', response_model=list[ActivityResponse])
def list_activity(
    website_id: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(ActivityLog).where(ActivityLog.user_id == current_user.id)
    if website_id:
        stmt = stmt.where(ActivityLog.website_id == website_id)
    stmt = stmt.order_by(ActivityLog.created_at.desc()).limit(limit)
    return list(db.scalars(stmt).all())
