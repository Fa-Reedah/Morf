from pathlib import Path
from datetime import datetime, timezone
import ipaddress
import socket
from urllib.parse import urljoin, urlsplit

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status
from git import Repo
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import encrypt_token, get_current_user
from app.db.models import ActivityLog, ConnectedWebsite, User, new_id
from app.db.session import get_db
from app.schemas.websites import (
    ConnectWebsiteRequest,
    ConnectWebsiteResponse,
    FileTreeResponse,
    SaveWebsiteFileRequest,
    UpdateWebsiteRequest,
    WebsiteResponse,
)
from app.services.git_workspace import (
    clone_or_init_workspace,
    detect_framework,
    inspect_workspace_files,
    remove_workspace,
    resolve_safe_path,
)
from app.services.ai_editor import apply_workspace_edits

router = APIRouter(prefix='/api/websites', tags=['websites'])


def _normalize_url(url: str) -> str:
    cleaned = url.strip()
    if not cleaned.startswith(('http://', 'https://')):
        return f'https://{cleaned}'
    return cleaned


def _validate_public_url(url: str) -> None:
    parsed = urlsplit(url)
    if parsed.scheme not in {'http', 'https'} or not parsed.hostname or parsed.username or parsed.password:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Enter a public HTTP or HTTPS website URL.')
    try:
        addresses = {info[4][0] for info in socket.getaddrinfo(parsed.hostname, parsed.port or (443 if parsed.scheme == 'https' else 80), type=socket.SOCK_STREAM)}
    except (OSError, ValueError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='That website host could not be resolved.') from exc
    if not addresses or any(not ipaddress.ip_address(address).is_global for address in addresses):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='That URL resolves to a private or reserved network address.')


def _verify_url_reachable(url: str) -> None:
    current = url
    try:
        with httpx.Client(timeout=5.0, follow_redirects=False, trust_env=False) as client:
            for _ in range(6):
                _validate_public_url(current)
                res = client.head(current)
                if res.status_code == 405:
                    res = client.get(current)
                if res.is_redirect:
                    location = res.headers.get('location')
                    if not location:
                        break
                    current = urljoin(current, location)
                    continue
                if res.status_code >= 400:
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f'{res.status_code}: That site is not reachable.')
                return
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='That website redirects too many times.')
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Couldn't reach that site. Check the URL and make sure it's live.",
        ) from exc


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


@router.get('', response_model=list[WebsiteResponse])
def list_websites(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sites = db.scalars(
        select(ConnectedWebsite)
        .where(ConnectedWebsite.user_id == current_user.id)
        .order_by(ConnectedWebsite.created_at.desc())
    ).all()
    return list(sites)


@router.post('', response_model=ConnectWebsiteResponse, status_code=status.HTTP_201_CREATED)
def connect_website(
    payload: ConnectWebsiteRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    clean_name = payload.name.strip()
    normalized_url = _normalize_url(payload.url)

    existing = db.scalars(
        select(ConnectedWebsite).where(ConnectedWebsite.user_id == current_user.id)
    ).all()
    for site in existing:
        if site.name.lower() == clean_name.lower() or site.url.lower() == normalized_url.lower():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail='A website with this name or URL is already connected.',
            )

    if payload.provider != 'Local Reference':
        _verify_url_reachable(normalized_url)

    website_id = new_id()
    ws_dir, warning = clone_or_init_workspace(
        website_id=website_id,
        repo_or_source=payload.repo_or_source.strip(),
        provider=payload.provider,
        access_token=payload.access_token,
    )
    detected_fw = detect_framework(ws_dir, fallback=payload.framework)

    site = ConnectedWebsite(
        id=website_id,
        user_id=current_user.id,
        name=clean_name,
        url=normalized_url,
        repo_or_source=payload.repo_or_source.strip(),
        provider=payload.provider,
        framework=detected_fw,
        status='connected',
        encrypted_token=encrypt_token(payload.access_token) if payload.access_token else None,
        workspace_path=str(ws_dir),
        preview_branch='morf/preview',
    )
    db.add(site)
    db.flush()

    log = ActivityLog(
        user_id=current_user.id,
        website_id=site.id,
        website_name=site.name,
        instruction='Connected website to Morf',
        summary=f'Provisioned {site.provider} sandbox on branch {site.preview_branch}',
        change_status='Connected',
        deployment_status='In sync',
        version_ref=site.preview_branch,
        source=site.provider,
    )
    db.add(log)
    db.commit()
    db.refresh(site)

    return ConnectWebsiteResponse(website=WebsiteResponse.model_validate(site), warning=warning)


@router.get('/{website_id}', response_model=WebsiteResponse)
def get_website(
    website_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _get_owned_website(db, current_user.id, website_id)


@router.patch('/{website_id}', response_model=WebsiteResponse)
def update_website(
    website_id: str,
    payload: UpdateWebsiteRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    site = _get_owned_website(db, current_user.id, website_id)

    next_name = payload.name.strip() if payload.name else site.name
    next_url = _normalize_url(payload.url) if payload.url else site.url

    others = db.scalars(
        select(ConnectedWebsite).where(
            ConnectedWebsite.user_id == current_user.id,
            ConnectedWebsite.id != site.id,
        )
    ).all()
    for other in others:
        if other.name.lower() == next_name.lower() or other.url.lower() == next_url.lower():
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail='Another connected website already uses this name or URL.',
            )

    next_provider = payload.provider if payload.provider is not None else site.provider
    if payload.url and next_provider != 'Local Reference':
        _verify_url_reachable(next_url)

    site.name = next_name
    site.url = next_url
    if payload.repo_or_source is not None:
        site.repo_or_source = payload.repo_or_source.strip()
    if payload.provider is not None:
        site.provider = payload.provider
    if payload.framework is not None:
        site.framework = payload.framework
    if payload.access_token:
        site.encrypted_token = encrypt_token(payload.access_token)

    db.commit()
    db.refresh(site)
    return site


@router.delete('/{website_id}', status_code=status.HTTP_204_NO_CONTENT)
def disconnect_website(
    website_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    site = _get_owned_website(db, current_user.id, website_id)
    remove_workspace(site.workspace_path)
    db.delete(site)
    db.commit()


@router.get('/{website_id}/files', response_model=FileTreeResponse)
def list_website_files(
    website_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    site = _get_owned_website(db, current_user.id, website_id)
    ws_dir = Path(site.workspace_path) if site.workspace_path else Path()
    files = inspect_workspace_files(ws_dir)
    return FileTreeResponse(website_id=site.id, framework=site.framework, files=files)


@router.get('/{website_id}/files/content')
def get_website_file_content(
    website_id: str,
    path: str = Query(..., min_length=1),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    site = _get_owned_website(db, current_user.id, website_id)
    if not site.workspace_path:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Workspace not found.')
    try:
        target = resolve_safe_path(Path(site.workspace_path), path)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='File not found.')

    return {'path': path, 'content': target.read_text(encoding='utf-8', errors='replace')}


@router.put('/{website_id}/files/content')
def save_website_file_content(
    website_id: str,
    payload: SaveWebsiteFileRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    site = _get_owned_website(db, current_user.id, website_id)
    if not site.workspace_path:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Workspace not found.')
    ws_dir = Path(site.workspace_path)
    try:
        target = resolve_safe_path(ws_dir, payload.path)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='File not found.')
    current_content = target.read_text(encoding='utf-8', errors='replace')
    if current_content == payload.content:
        return {'path': payload.path, 'saved': False, 'message': 'No changes to save.', 'unpublished_changes': site.unpublished_changes}

    previous_head = Repo(ws_dir).head.commit.hexsha
    try:
        changed_files, version_ref = apply_workspace_edits(
            ws_dir,
            [{'path': payload.path, 'content': payload.content}],
            f'Morf manual edit: {Path(payload.path).name[:48]}',
        )
    except (ValueError, OSError) as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f'File could not be saved: {exc}') from exc
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail='File changes could not be committed.') from exc

    site.unpublished_changes += 1
    site.last_edited_at = datetime.now(timezone.utc)
    db.add(ActivityLog(
        user_id=current_user.id,
        website_id=site.id,
        website_name=site.name,
        instruction=f'Manually edited {changed_files[0]} in the code diff',
        summary=f'Saved edits to {changed_files[0]} in the preview branch.',
        change_status='Applied to preview',
        deployment_status='Preview only',
        version_ref=version_ref,
        source=site.provider,
    ))
    try:
        db.commit()
    except Exception as exc:
        db.rollback()
        try:
            Repo(ws_dir).git.reset('--hard', previous_head)
        except Exception:
            pass
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail='The save did not complete. The preview branch was restored.') from exc
    return {'path': changed_files[0], 'saved': True, 'version_ref': version_ref, 'unpublished_changes': site.unpublished_changes}
