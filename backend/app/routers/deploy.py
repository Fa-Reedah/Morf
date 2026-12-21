from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, status
from git import GitCommandError, Repo
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import decrypt_token, get_current_user
from app.db.models import ActivityLog, ConnectedWebsite, User
from app.db.session import get_db
from app.schemas.deploy import DeployRequest, DeployResponse
from app.services.git_workspace import _build_github_url

router = APIRouter(prefix='/api/websites/{website_id}', tags=['deploy'])


@router.post('/deploy', response_model=DeployResponse)
def deploy_website(
    website_id: str,
    payload: DeployRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not payload.confirm_reviewed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail='Please confirm you reviewed the preview changes before deploying.',
        )

    site = db.scalar(
        select(ConnectedWebsite).where(
            ConnectedWebsite.id == website_id,
            ConnectedWebsite.user_id == current_user.id,
        )
    )
    if not site:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Website not found.')

    if site.unpublished_changes == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail='There are no unpublished preview changes to deploy.',
        )

    if site.provider != 'GitHub':
        raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED, detail=f'Live deployment is not connected for {site.provider}.')
    if not site.encrypted_token:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Connect a GitHub token with repository write access to push this preview branch.')
    if not site.workspace_path or not Path(site.workspace_path).exists():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail='Preview workspace not found.')

    repo = Repo(site.workspace_path)
    if not repo.head.is_valid():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail='Preview branch has no commit to push.')
    if 'origin' not in [remote.name for remote in repo.remotes]:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail='This workspace has no GitHub remote. Reconnect the repository before pushing.')
    version_ref = repo.head.commit.hexsha[:7]
    token = decrypt_token(site.encrypted_token)
    remote_url = _build_github_url(site.repo_or_source, token)
    try:
        repo.git.push(remote_url, f'{site.preview_branch}:{site.preview_branch}')
    except GitCommandError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail='GitHub rejected the preview branch push. Check the token permissions and repository branch rules.') from exc

    push_note = f'Pushed {site.preview_branch} to GitHub. This does not publish the live website.'

    now = datetime.now(timezone.utc)
    db.add(
        ActivityLog(
            user_id=current_user.id,
            website_id=site.id,
            website_name=site.name,
            instruction=payload.commit_message or 'Pushed reviewed preview branch',
            summary=push_note,
            change_status='Pushed',
            deployment_status='Preview only',
            version_ref=version_ref,
            source=site.provider,
        )
    )
    db.commit()

    return DeployResponse(
        website_id=site.id,
        status='preview_pushed',
        version_ref=version_ref,
        pushed_to_remote=True,
        message=push_note,
        completed_at=now,
    )
