from pathlib import Path
from io import BytesIO
from datetime import datetime, timezone
import ipaddress
import socket
import zipfile
from urllib.parse import urljoin, urlsplit

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import StreamingResponse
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
    PasteWebsiteRequest,
    SaveWebsiteFileRequest,
    UpdateWebsiteRequest,
    WebsiteResponse,
)
from app.services.git_workspace import (
    clone_or_init_workspace,
    create_workspace_from_pasted_html,
    create_workspace_from_zip,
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


def _clean_optional_url(url: str | None) -> str:
    return _normalize_url(url) if url and url.strip() else ''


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


def _check_duplicate_site(db: Session, user_id: str, name: str, url: str) -> None:
    existing = db.scalars(
        select(ConnectedWebsite).where(ConnectedWebsite.user_id == user_id)
    ).all()
    for site in existing:
        if site.name.lower() == name.lower() or (url and site.url and site.url.lower() == url.lower()):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail='A website with this name or URL is already connected.',
            )


def _provider_label(source_type: str, hosting_provider: str) -> str:
    if hosting_provider != 'none':
        return hosting_provider
    return 'GitHub' if source_type == 'repository' else 'Local Reference'


def _save_website_record(
    *,
    db: Session,
    current_user: User,
    website_id: str,
    name: str,
    url: str,
    repo_or_source: str,
    provider: str,
    source_type: str,
    hosting_provider: str,
    hosting_project_id: str | None,
    access_token: str | None,
    hosting_access_token: str | None,
    framework: str,
    workspace_path: Path,
) -> ConnectedWebsite:
    site = ConnectedWebsite(
        id=website_id,
        user_id=current_user.id,
        name=name,
        url=url,
        repo_or_source=repo_or_source,
        provider=provider,
        source_type=source_type,
        hosting_provider=hosting_provider,
        hosting_project_id=hosting_project_id or None,
        encrypted_token=encrypt_token(access_token) if access_token else None,
        encrypted_host_token=encrypt_token(hosting_access_token) if hosting_access_token else None,
        framework=framework,
        status='connected',
        workspace_path=str(workspace_path),
        preview_branch='morf/preview',
    )
    db.add(site)
    db.flush()
    db.add(ActivityLog(
        user_id=current_user.id,
        website_id=site.id,
        website_name=site.name,
        instruction='Connected project to Morf',
        summary=f'Saved {source_type} source files for {site.name}.',
        change_status='Connected',
        deployment_status='Preview only',
        version_ref=site.preview_branch,
        source=provider,
    ))
    db.commit()
    db.refresh(site)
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
    normalized_url = _clean_optional_url(payload.url)
    _check_duplicate_site(db, current_user.id, clean_name, normalized_url)
    if normalized_url:
        _verify_url_reachable(normalized_url)

    if payload.source_type != 'repository':
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Choose upload or paste to create a non-repository project.')

    website_id = new_id()
    try:
        ws_dir, warning = clone_or_init_workspace(
            website_id=website_id,
            repo_or_source=payload.repo_or_source.strip(),
            provider='GitHub',
            access_token=payload.access_token,
            source_type='repository',
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc
    detected_fw = detect_framework(ws_dir, fallback=payload.framework)
    site = _save_website_record(
        db=db,
        current_user=current_user,
        website_id=website_id,
        name=clean_name,
        url=normalized_url,
        repo_or_source=payload.repo_or_source.strip(),
        provider=_provider_label('repository', payload.hosting_provider),
        source_type='repository',
        hosting_provider=payload.hosting_provider,
        hosting_project_id=payload.hosting_project_id,
        access_token=payload.access_token,
        hosting_access_token=payload.hosting_access_token,
        framework=detected_fw,
        workspace_path=ws_dir,
    )

    return ConnectWebsiteResponse(website=WebsiteResponse.model_validate(site), warning=warning)


@router.post('/upload', response_model=ConnectWebsiteResponse, status_code=status.HTTP_201_CREATED)
async def upload_website_project(
    name: str = Form(..., min_length=1, max_length=120),
    url: str = Form(default=''),
    hosting_provider: str = Form(default='none'),
    hosting_project_id: str = Form(default=''),
    hosting_access_token: str = Form(default=''),
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if hosting_provider not in {'none', 'Vercel', 'Netlify'}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Choose Vercel, Netlify, or no preview host.')
    clean_name = name.strip()
    normalized_url = _clean_optional_url(url)
    _check_duplicate_site(db, current_user.id, clean_name, normalized_url)
    if normalized_url:
        _verify_url_reachable(normalized_url)
    if not file.filename or not file.filename.lower().endswith('.zip'):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Upload a ZIP file containing the project.')
    try:
        contents = await file.read(50 * 1024 * 1024 + 1)
        website_id = new_id()
        ws_dir = create_workspace_from_zip(website_id, contents)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    finally:
        await file.close()

    detected_fw = detect_framework(ws_dir, fallback='Unknown')
    provider = _provider_label('upload', hosting_provider)
    site = _save_website_record(
        db=db,
        current_user=current_user,
        website_id=website_id,
        name=clean_name,
        url=normalized_url,
        repo_or_source=file.filename[:255],
        provider=provider,
        source_type='upload',
        hosting_provider=hosting_provider,
        hosting_project_id=hosting_project_id,
        access_token=None,
        hosting_access_token=hosting_access_token or None,
        framework=detected_fw,
        workspace_path=ws_dir,
    )
    return ConnectWebsiteResponse(website=WebsiteResponse.model_validate(site))


@router.post('/paste', response_model=ConnectWebsiteResponse, status_code=status.HTTP_201_CREATED)
def paste_website_project(
    payload: PasteWebsiteRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.hosting_provider not in {'none', 'Vercel', 'Netlify'}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail='Choose Vercel, Netlify, or no preview host.')
    clean_name = payload.name.strip()
    normalized_url = _clean_optional_url(payload.url)
    _check_duplicate_site(db, current_user.id, clean_name, normalized_url)
    if normalized_url:
        _verify_url_reachable(normalized_url)
    website_id = new_id()
    ws_dir = create_workspace_from_pasted_html(website_id, payload.html)
    provider = _provider_label('paste', payload.hosting_provider)
    site = _save_website_record(
        db=db,
        current_user=current_user,
        website_id=website_id,
        name=clean_name,
        url=normalized_url,
        repo_or_source='index.html',
        provider=provider,
        source_type='paste',
        hosting_provider=payload.hosting_provider,
        hosting_project_id=payload.hosting_project_id,
        access_token=None,
        hosting_access_token=payload.hosting_access_token,
        framework='HTML / CSS',
        workspace_path=ws_dir,
    )
    return ConnectWebsiteResponse(website=WebsiteResponse.model_validate(site))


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
    next_url = _normalize_url(payload.url) if payload.url and payload.url.strip() else ('' if payload.url is not None else site.url)

    others = db.scalars(
        select(ConnectedWebsite).where(
            ConnectedWebsite.user_id == current_user.id,
            ConnectedWebsite.id != site.id,
        )
    ).all()
    for other in others:
        if other.name.lower() == next_name.lower() or (next_url and other.url and other.url.lower() == next_url.lower()):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail='Another connected website already uses this name or URL.',
            )

    if payload.url and next_url:
        _verify_url_reachable(next_url)

    site.name = next_name
    site.url = next_url
    if payload.repo_or_source is not None:
        site.repo_or_source = payload.repo_or_source.strip()
    if payload.provider is not None:
        site.provider = payload.provider
    if payload.hosting_provider is not None:
        site.hosting_provider = payload.hosting_provider
        site.provider = _provider_label(site.source_type, payload.hosting_provider)
    if payload.hosting_project_id is not None:
        site.hosting_project_id = payload.hosting_project_id or None
    if payload.hosting_access_token:
        site.encrypted_host_token = encrypt_token(payload.hosting_access_token)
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


@router.get('/{website_id}/source.zip')
def download_website_source(
    website_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    site = _get_owned_website(db, current_user.id, website_id)
    if not site.workspace_path or not Path(site.workspace_path).exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Project files not found.')
    workspace = Path(site.workspace_path)
    bundle = BytesIO()
    ignored_dirs = {'.git', 'node_modules', '.next', 'dist', 'build', '.venv', '__pycache__'}
    with zipfile.ZipFile(bundle, 'w', zipfile.ZIP_DEFLATED) as archive:
        for path in workspace.rglob('*'):
            rel = path.relative_to(workspace)
            is_secret_env = rel.name == '.env' or (rel.name.startswith('.env.') and rel.name != '.env.example')
            if path.is_symlink() or not path.is_file() or any(part in ignored_dirs for part in rel.parts) or is_secret_env:
                continue
            archive.write(path, rel.as_posix())
    bundle.seek(0)
    safe_name = ''.join(character if character.isascii() and (character.isalnum() or character in {'-', '_', '.'}) else '-' for character in site.name).strip('-.') or 'project'
    return StreamingResponse(
        bundle,
        media_type='application/zip',
        headers={'Content-Disposition': f'attachment; filename="{safe_name}-source.zip"'},
    )
