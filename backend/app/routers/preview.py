import json
import mimetypes
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse, Response
from jose import JWTError, jwt
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import get_current_user
from app.db.models import ConnectedWebsite, User
from app.db.session import get_db
from app.services.git_workspace import IGNORED_DIRS, IGNORED_FILES, resolve_safe_path
from app.services.workspace_recovery import ensure_site_workspace

# A preview link is short lived. An iframe cannot send an Authorization header,
# so the link itself carries a signed token that only allows reading one site.
PREVIEW_TOKEN_MINUTES = 120
PREVIEW_SCOPE = 'preview'
SERVE_PREFIX = '/preview-site'

FRAMEWORK_PACKAGES = {
    'next', 'react', 'react-dom', 'vue', 'nuxt', 'svelte', '@sveltejs/kit',
    'astro', 'vite', 'solid-js', '@angular/core', 'gatsby', 'remix',
}

owned_router = APIRouter(prefix='/api/websites/{website_id}/preview', tags=['preview'])
serve_router = APIRouter(prefix=SERVE_PREFIX, tags=['preview'])


class PreviewSessionResponse(BaseModel):
    kind: str  # 'static', 'framework', 'empty' or 'missing'
    url: str | None = None
    message: str = ''


def _create_preview_token(user_id: str, website_id: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=PREVIEW_TOKEN_MINUTES)
    payload = {'sub': user_id, 'site': website_id, 'scope': PREVIEW_SCOPE, 'exp': expire}
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def _read_preview_token(token: str) -> tuple[str, str]:
    try:
        payload = jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
    except JWTError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail='Preview link expired. Refresh the preview.') from exc
    if payload.get('scope') != PREVIEW_SCOPE or not payload.get('sub') or not payload.get('site'):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail='Invalid preview link.')
    return payload['sub'], payload['site']


def detect_preview_kind(ws_dir: Path) -> str:
    """static: can be shown as is. framework: needs a build step. empty: nothing to show."""
    if not ws_dir.is_dir():
        return 'missing'
    package_json = ws_dir / 'package.json'
    if package_json.is_file():
        try:
            data = json.loads(package_json.read_text(encoding='utf-8'))
            names = set((data.get('dependencies') or {}).keys()) | set((data.get('devDependencies') or {}).keys())
        except (OSError, ValueError, AttributeError):
            names = set()
        if names & FRAMEWORK_PACKAGES:
            return 'framework'
    if (ws_dir / 'index.html').is_file():
        return 'static'
    return 'empty'


def _is_blocked(rel_path: Path) -> bool:
    parts = rel_path.parts
    if any(part in IGNORED_DIRS for part in parts):
        return True
    name = rel_path.name
    return name in IGNORED_FILES or name.startswith('.env')


_HTML_ATTR_ROOT = re.compile(r'''(\s(?:src|href|action|poster)\s*=\s*["'])/(?!/)''', re.IGNORECASE)
_CSS_URL_ROOT = re.compile(r'''(url\(\s*["']?)/(?!/)''', re.IGNORECASE)


def _rewrite_root_links(text: str, prefix: str, is_css: bool) -> str:
    """Links such as src="/app.js" point at the server root. Move them under the preview path."""
    pattern = _CSS_URL_ROOT if is_css else _HTML_ATTR_ROOT
    return pattern.sub(lambda m: f'{m.group(1)}{prefix}', text)


@owned_router.post('/session', response_model=PreviewSessionResponse)
def create_preview_session(
    website_id: str,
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

    try:
        ws_dir = ensure_site_workspace(db, site)
    except HTTPException as exc:
        return PreviewSessionResponse(kind='missing', message=str(exc.detail))
    kind = detect_preview_kind(ws_dir)

    if kind == 'missing':
        return PreviewSessionResponse(
            kind=kind,
            message='The project files are not on this server right now. Upload or reconnect the site to preview it.',
        )
    if kind == 'framework':
        return PreviewSessionResponse(
            kind=kind,
            message='This project needs a build step (for example Next.js, React or Vite), so it cannot be previewed as plain files yet. Your edits are saved in the preview branch. Use the Code changes tab to review them.',
        )
    if kind == 'empty':
        return PreviewSessionResponse(
            kind=kind,
            message='No index.html was found at the top of this project, so there is no page to show yet.',
        )

    token = _create_preview_token(current_user.id, site.id)
    return PreviewSessionResponse(kind=kind, url=f'{SERVE_PREFIX}/{token}/')


@serve_router.get('/{token}/{file_path:path}')
def serve_preview_file(token: str, file_path: str, db: Session = Depends(get_db)):
    user_id, website_id = _read_preview_token(token)
    site = db.scalar(
        select(ConnectedWebsite).where(
            ConnectedWebsite.id == website_id,
            ConnectedWebsite.user_id == user_id,
        )
    )
    if not site or not site.workspace_path:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='Website not found.')

    ws_dir = Path(site.workspace_path).resolve()
    try:
        target = resolve_safe_path(ws_dir, file_path or '')
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='File not found.') from exc
    if target.is_dir():
        target = target / 'index.html'
    if not target.is_file() or _is_blocked(target.relative_to(ws_dir)):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail='File not found.')

    headers = {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'}
    suffix = target.suffix.lower()
    prefix = f'{SERVE_PREFIX}/{token}/'

    if suffix in {'.html', '.htm', '.css'}:
        try:
            text = target.read_text(encoding='utf-8')
        except UnicodeDecodeError:
            return FileResponse(target, headers=headers)
        text = _rewrite_root_links(text, prefix, is_css=suffix == '.css')
        media = 'text/css' if suffix == '.css' else 'text/html'
        return Response(content=text, media_type=f'{media}; charset=utf-8', headers=headers)

    media_type = mimetypes.guess_type(target.name)[0] or 'application/octet-stream'
    return FileResponse(target, media_type=media_type, headers=headers)
