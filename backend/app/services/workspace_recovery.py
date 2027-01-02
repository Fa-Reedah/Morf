import threading
from pathlib import Path

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import decrypt_token
from app.db.models import ConnectedWebsite
from app.services.git_workspace import clone_or_init_workspace

# One re-clone at a time, so two requests for the same lost site do not delete each other's folder.
_restore_lock = threading.Lock()

LOST_UPLOAD_MESSAGE = (
    'The project files for this site are no longer on the server. This can happen after the server '
    'restarts. Upload or paste the site again to keep editing it.'
)


def workspace_is_valid(workspace_path: str | None) -> bool:
    if not workspace_path:
        return False
    ws_dir = Path(workspace_path)
    return ws_dir.is_dir() and (ws_dir / '.git').exists()


def ensure_site_workspace(db: Session, site: ConnectedWebsite) -> Path:
    """
    Return the site's workspace folder, bringing it back first if it has gone missing.

    - GitHub sites are cloned again. Edits that were not deployed were only in the lost folder,
      so the unpublished change count goes back to 0.
    - Uploaded and pasted sites have no copy elsewhere, so we say so clearly instead of failing later.
    """
    if workspace_is_valid(site.workspace_path):
        return Path(site.workspace_path)  # type: ignore[arg-type]

    if site.source_type != 'repository':
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=LOST_UPLOAD_MESSAGE)

    with _restore_lock:
        # Another request may have finished the restore while this one waited.
        if workspace_is_valid(site.workspace_path):
            return Path(site.workspace_path)  # type: ignore[arg-type]
        try:
            token = decrypt_token(site.encrypted_token) if site.encrypted_token else None
            ws_dir, _ = clone_or_init_workspace(
                website_id=site.id,
                repo_or_source=site.repo_or_source,
                provider='GitHub',
                preview_branch=site.preview_branch,
                access_token=token,
                source_type='repository',
            )
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f'The site files were lost and could not be restored from GitHub: {exc}',
            ) from exc
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail='The site files were lost and could not be restored from GitHub. Try again in a moment.',
            ) from exc

        site.workspace_path = str(ws_dir)
        site.unpublished_changes = 0
        db.commit()
        return ws_dir
