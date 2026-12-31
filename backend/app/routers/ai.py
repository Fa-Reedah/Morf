from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, status
from git import GitCommandError, Repo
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
    MAX_HISTORY_MESSAGES,
    apply_workspace_edits,
    get_workspace_diff,
    run_gemini_edit,
)
from app.services.themes import build_theme_instruction, get_theme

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

    # A preset theme adds a detailed brief for the model. The chat and activity log keep the short text.
    model_instruction = payload.instruction.strip()
    if payload.theme_id:
        theme = get_theme(payload.theme_id)
        if not theme:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Unknown theme.')
        model_instruction = build_theme_instruction(theme)

    # Earlier messages go to the model with every request, because the model
    # itself remembers nothing between calls. Read them before saving the new one.
    recent = db.scalars(
        select(ChatMessage)
        .where(ChatMessage.website_id == site.id)
        .order_by(ChatMessage.created_at.desc())
        .limit(MAX_HISTORY_MESSAGES)
    ).all()
    history = [{'role': msg.role, 'content': msg.content} for msg in reversed(recent)]

    user_msg = ChatMessage(
        website_id=site.id,
        role='user',
        content=payload.instruction.strip(),
    )
    db.add(user_msg)
    db.flush()

    try:
        result = run_gemini_edit(
            instruction=model_instruction,
            website_name=site.name,
            framework=site.framework,
            ws_dir=ws_dir,
            history=history,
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

    if not isinstance(result, dict):
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail='AI editing returned an invalid response.')
    ai_status = result.get('status', 'clarification')
    reply = result.get('reply', 'No response generated.')
    summary = result.get('summary', payload.instruction.strip()[:120])
    edits = result.get('edits', [])
    details = result.get('details', [])
    if ai_status not in {'applied', 'clarification'} or not isinstance(reply, str) or not isinstance(summary, str):
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail='AI editing returned an invalid response.')
    if not isinstance(details, list) or any(not isinstance(detail, str) for detail in details):
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail='AI editing returned an invalid change explanation.')
    if ai_status == 'applied' and not edits:
        ai_status = 'clarification'
        reply = 'I couldn’t find a safe file change to apply. Try naming the section or behavior you want to change.'
    if ai_status == 'clarification' and edits:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail='AI response included edits with a clarification status.')

    changed_files: list[str] = []
    version_ref = site.preview_branch
    previous_head: str | None = None

    if ai_status == 'applied' and edits:
        try:
            previous_head = Repo(ws_dir).head.commit.hexsha
            changed_files, version_ref = apply_workspace_edits(
                ws_dir=ws_dir,
                edits=edits,
                commit_message=f'Morf AI edit: {summary[:72]}',
            )
        except (ValueError, OSError) as exc:
            db.rollback()
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f'AI edits could not be applied: {exc}') from exc
        except Exception as exc:
            db.rollback()
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail='AI changes could not be committed to the preview branch.') from exc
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

    plain_details = [detail.strip()[:320] for detail in details[:5] if detail.strip()]
    if ai_status == 'applied' and not plain_details:
        plain_details = [summary.strip()[:320]]
    assistant_content = reply
    if ai_status == 'applied':
        assistant_content = f"{reply}\n\nChanges made:\n" + '\n'.join(f'• {detail}' for detail in plain_details)

    assistant_msg = ChatMessage(
        website_id=site.id,
        role='assistant',
        content=assistant_content,
        target_file=changed_files[0] if changed_files else None,
        status=ai_status,
    )
    db.add(assistant_msg)
    try:
        db.commit()
    except Exception as exc:
        db.rollback()
        if previous_head:
            try:
                Repo(ws_dir).git.reset('--hard', previous_head)
            except Exception:
                pass
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail='The edit could not be saved. The preview branch was restored.') from exc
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
    if not site.workspace_path or not Path(site.workspace_path).exists():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Preview workspace not found.')
    try:
        repo = Repo(site.workspace_path)
        if 'morf/base' not in repo.heads:
            roots = repo.git.rev_list('--max-parents=0', '--reverse', 'HEAD').splitlines()
            if not roots:
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail='Preview baseline is unavailable.')
            repo.create_head('morf/base', repo.commit(roots[0]))
        repo.git.reset('--hard', 'morf/base')
    except GitCommandError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail='Could not restore the preview baseline.') from exc
    site.unpublished_changes = 0
    db.commit()
    return {'website_id': site.id, 'unpublished_changes': 0, 'status': 'reset'}
