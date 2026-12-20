from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.db.models import ActivityLog, ChatMessage, ConnectedWebsite, User
from app.db.session import get_db
from app.schemas.ai import (
    AIEditRequest,
    AIEditResponse,
    ChatMessageResponse,
    PreviewDiffResponse,
)
from app.services.ai_editor import (
    apply_workspace_edits,
    get_workspace_diff,
    run_gemini_edit,
    select_candidate_files,
)

router = APIRouter(prefix='/api/websites/{website_id}', tags=['ai-workspace'])


def _get_owned_website(db: Session, user_id: str, website_id: str) -> ConnectedWebsite:
    site = db.scalar(
        select(ConnectedWebsite).where(
            ConnectedWebsite.id == website_id,
            ConnectedWebsite.user_id == user_id,
        )
    )
    if not site:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Website not found.')
    return site


@router.get('/chat', response_model=list[ChatMessageResponse])
def get_chat_history(
    website_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    site = _get_owned_website(db, current_user.id, website_id)
    msgs = db.scalars(
        select(ChatMessage)
        .where(ChatMessage.website_id == site.id)
        .order_by(ChatMessage.created_at.asc())
    ).all()
    return list(msgs)


@router.post('/ai/edit', response_model=AIEditResponse)
def submit_ai_edit(
    website_id: str,
    payload: AIEditRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    site = _get_owned_website(db, current_user.id, website_id)
    if not site.workspace_path:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Workspace not initialized.')

    ws_dir = Path(site.workspace_path)
    files_context = select_candidate_files(ws_dir)

    user_msg = ChatMessage(
        website_id=site.id,
        role='user',
        content=payload.instruction.strip(),
    )
    db.add(user_msg)
    db.flush()

    try:
        result = run_gemini_edit(
            instruction=payload.instruction.strip(),
            website_name=site.name,
            framework=site.framework,
            files_context=files_context,
        )
    except RuntimeError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f'AI editing failed: {exc}',
        ) from exc

    ai_status = result.get('status', 'clarification')
    reply = result.get('reply', 'No response generated.')
    summary = result.get('summary', payload.instruction.strip()[:120])
    edits = result.get('edits', [])

    changed_files: list[str] = []
    version_ref = site.preview_branch

    if ai_status == 'applied' and edits:
        changed_files, version_ref = apply_workspace_edits(
            ws_dir=ws_dir,
            edits=edits,
            commit_message=f'Morf AI edit: {summary[:72]}',
        )
        site.unpublished_changes += 1
        site.last_edited_at = datetime.now(timezone.utc)

        db.add(
            ActivityLog(
                user_id=current_user.id,
                website_id=site.id,
                website_name=site.name,
                instruction=payload.instruction.strip(),
                summary=summary,
                change_status='Applied to preview',
                deployment_status='Preview only',
                version_ref=version_ref,
                source=site.provider,
            )
        )

    assistant_msg = ChatMessage(
        website_id=site.id,
        role='assistant',
        content=reply,
        target_file=changed_files[0] if changed_files else None,
        status=ai_status,
    )
    db.add(assistant_msg)
    db.commit()
    db.refresh(user_msg)
    db.refresh(assistant_msg)
    db.refresh(site)

    return AIEditResponse(
        user_message=ChatMessageResponse.model_validate(user_msg),
        assistant_message=ChatMessageResponse.model_validate(assistant_msg),
        changed_files=changed_files,
        unpublished_changes=site.unpublished_changes,
        version_ref=version_ref,
    )


@router.get('/preview/diff', response_model=PreviewDiffResponse)
def get_preview_diff(
    website_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    site = _get_owned_website(db, current_user.id, website_id)
    diff = get_workspace_diff(Path(site.workspace_path)) if site.workspace_path else ''
    return PreviewDiffResponse(
        website_id=site.id,
        preview_branch=site.preview_branch,
        unpublished_changes=site.unpublished_changes,
        diff=diff,
    )


@router.post('/preview/reset')
def reset_preview(
    website_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    site = _get_owned_website(db, current_user.id, website_id)
    site.unpublished_changes = 0
    db.commit()
    return {'website_id': site.id, 'unpublished_changes': 0, 'status': 'reset'}
