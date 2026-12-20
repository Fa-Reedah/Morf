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

    pushed_to_remote = False
    version_ref = site.preview_branch
    deploy_note = 'Preview changes marked as published in local sandbox.'

    if site.workspace_path and Path(site.workspace_path).exists():
        repo = Repo(site.workspace_path)
        if repo.head.is_valid():
            version_ref = repo.head.commit.hexsha[:7]

        if site.provider == 'GitHub' and site.encrypted_token and 'origin' in [r.name for r in repo.remotes]:
            token = decrypt_token(site.encrypted_token)
            remote_url = _build_github_url(site.repo_or_source, token)
            try:
                repo.git.push(remote_url, f'{site.preview_branch}:{site.preview_branch}')
                pushed_to_remote = True
                deploy_note = f'Pushed branch {site.preview_branch} to GitHub.'
            except GitCommandError as exc:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f'Deployment push failed: {exc}',
                ) from exc

    now = datetime.now(timezone.utc)
    site.unpublished_changes = 0
    site.last_deployed_at = now

    db.add(
        ActivityLog(
            user_id=current_user.id,
            website_id=site.id,
            website_name=site.name,
            instruction=payload.commit_message or 'Published reviewed preview changes',
            summary=deploy_note,
            change_status='Deployed',
            deployment_status='Published',
            version_ref=version_ref,
            source=site.provider,
        )
    )
    db.commit()

    return DeployResponse(
        website_id=site.id,
        status='deployed',
        version_ref=version_ref,
        pushed_to_remote=pushed_to_remote,
        message=deploy_note,
        deployed_at=now,
    )
