from datetime import datetime, timezone
from pathlib import Path
import re

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from git import GitCommandError, Repo
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import decrypt_token, encrypt_token, get_current_user
from app.db.models import ActivityLog, ConnectedWebsite, User
from app.db.session import get_db
from app.schemas.deploy import DeployRequest, DeployResponse, GitHubSaveRequest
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

    if site.source_type != 'repository':
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='This project has no GitHub repository yet. Use Save to GitHub to create one first.')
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


def _safe_git_push_detail(exc: GitCommandError, token: str) -> str:
    output = exc.stderr or exc.stdout or ''
    if isinstance(output, bytes):
        output = output.decode('utf-8', errors='replace')
    output = ' '.join(str(output).split())
    if token:
        output = output.replace(token, '[redacted]')
    output = re.sub(r'(https://x-access-token:)[^@\s]+(@github\.com)', r'\1[redacted]\2', output)
    return output[:400]


@router.post('/github/save', response_model=DeployResponse)
def save_to_github(
    website_id: str,
    payload: GitHubSaveRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    site = db.scalar(
        select(ConnectedWebsite).where(
            ConnectedWebsite.id == website_id,
            ConnectedWebsite.user_id == current_user.id,
        )
    )
    if not site:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Website not found.')
    if not site.workspace_path or not Path(site.workspace_path).exists():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail='Project files were not found in this Morf workspace.')

    token = payload.token.strip() if payload.token else None
    if not token and site.encrypted_token:
        token = decrypt_token(site.encrypted_token)
    if not token:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Paste a GitHub token with permission to create or push repositories.')

    if payload.create_repository:
        repo_name = (payload.new_repository_name or '').strip()
        if not re.fullmatch(r'[A-Za-z0-9_.-]{1,100}', repo_name):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Use a repository name with letters, numbers, dots, dashes, or underscores.')
        try:
            response = httpx.post(
                'https://api.github.com/user/repos',
                headers={'Authorization': f'Bearer {token}', 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28'},
                json={'name': repo_name, 'private': payload.private, 'auto_init': False},
                timeout=15,
            )
        except httpx.HTTPError as exc:
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail='Could not reach GitHub. Try again in a moment.') from exc
        if response.status_code not in {201, 422}:
            if response.status_code == 401:
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail='GitHub could not authenticate this token. Check that it is valid and has not expired.')
            if response.status_code == 403:
                visibility = 'private' if payload.private else 'public'
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=(
                        f'GitHub denied permission to create a {visibility} repository. For a classic token, enable '
                        f'"repo" access for a private repository or "public_repo"/"repo" for a public one. For a '
                        'fine-grained token, grant "Repository creation: write" or "Administration: write". The token also needs repository '
                        'contents write access so Morf can push your code after creation. You can instead create the '
                        'repository in GitHub first, then choose “Update an existing repository”.'
                    ),
                )
            if response.status_code == 404:
                try:
                    github_detail = response.json().get('message')
                except (ValueError, AttributeError):
                    github_detail = None
                detail = 'GitHub returned 404 while Morf asked it to create this repository through the authenticated-user endpoint.'
                if github_detail:
                    detail += f' GitHub says: {github_detail}.'
                detail += (
                    ' GitHub can use 404 when the token cannot access an endpoint or resource. Check that the token is valid '
                    'and has permission to create repositories: a classic token needs repo for a private repository or '
                    'public_repo for a public one; a fine-grained token needs Repository creation: write or Administration: write. '
                    'You can also create the repository in GitHub first and choose “Update an existing repository”.'
                )
                raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=detail)
            raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f'GitHub could not create the repository (HTTP {response.status_code}).')
        if response.status_code == 201:
            repo_data = response.json()
            repository = repo_data.get('full_name', '')
            repository_url = repo_data.get('html_url', f'https://github.com/{repository}')
        else:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail='That GitHub repository name already exists. Choose another name or select an existing repository.')
    else:
        repository = (payload.repository or '').strip()
        if not repository and site.source_type == 'repository':
            repository = site.repo_or_source
        repository = repository.removeprefix('https://github.com/').removesuffix('.git').strip('/')
        if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', repository):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Enter the GitHub owner/repository to update, or choose Create a new repository.')
        repository_url = f'https://github.com/{repository}'

    repo = Repo(site.workspace_path)
    if not repo.head.is_valid():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail='The project has no saved code to push yet.')
    remote_url = _build_github_url(repository, token)
    public_remote_url = f'https://github.com/{repository}.git'
    if 'origin' in [remote.name for remote in repo.remotes]:
        repo.remote('origin').set_url(public_remote_url)
    else:
        repo.create_remote('origin', public_remote_url)
    try:
        repo.git.push(remote_url, f'{site.preview_branch}:{site.preview_branch}')
    except GitCommandError as exc:
        git_detail = _safe_git_push_detail(exc, token)
        detail = 'Morf could not push the code to GitHub. Check that the fine-grained token has Contents: write access and access to this repository.'
        if git_detail:
            detail += f' Git reported: {git_detail}'
        if payload.create_repository:
            detail += ' The repository may already have been created; if so, choose “Update an existing repository” on the next attempt.'
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=detail,
        ) from exc

    site.repo_or_source = repository
    site.encrypted_token = encrypt_token(token)
    if site.source_type == 'repository':
        site.provider = 'GitHub'
    version_ref = repo.head.commit.hexsha[:7]
    push_note = f'Saved the current Morf edits to {repository} on the {site.preview_branch} branch. The live website has not changed.'
    db.add(ActivityLog(
        user_id=current_user.id,
        website_id=site.id,
        website_name=site.name,
        instruction='Saved Morf edits to GitHub',
        summary=push_note,
        change_status='Pushed',
        deployment_status='Preview only',
        version_ref=version_ref,
        source='GitHub',
    ))
    db.commit()
    return DeployResponse(
        website_id=site.id,
        status='preview_pushed',
        version_ref=version_ref,
        pushed_to_remote=True,
        message=push_note,
        completed_at=datetime.now(timezone.utc),
        repository_url=repository_url,
    )
