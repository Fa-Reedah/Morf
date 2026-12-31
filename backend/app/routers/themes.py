from fastapi import APIRouter, Depends

from app.core.security import get_current_user
from app.db.models import User
from app.services.themes import PRESET_THEMES, public_theme

router = APIRouter(prefix='/api/themes', tags=['themes'])


@router.get('')
def list_preset_themes(_: User = Depends(get_current_user)):
    return [public_theme(theme) for theme in PRESET_THEMES]
