import json
import shutil
from pathlib import Path

from git import GitCommandError, Repo

from app.core.config import settings

IGNORED_DIRS = {'.git', 'node_modules', '.next', 'dist', 'build', '.venv', '__pycache__'}


def get_workspace_dir(website_id: str) -> Path:
    return (Path(settings.WORKSPACES_DIR) / website_id).resolve()


def _build_github_url(repo_or_source: str, token: str | None) -> str:
    cleaned = repo_or_source.strip()
    if cleaned.startswith('https://github.com/'):
        repo_path = cleaned.removeprefix('https://github.com/')
    elif cleaned.startswith('http://') or cleaned.startswith('https://'):
        return cleaned
    else:
        repo_path = cleaned.lstrip('/')
    if not repo_path.endswith('.git'):
        repo_path = f'{repo_path}.git'
    if token:
        return f'https://x-access-token:{token}@github.com/{repo_path}'
    return f'https://github.com/{repo_path}'


def clone_or_init_workspace(
    website_id: str,
    repo_or_source: str,
    provider: str,
    preview_branch: str = 'morf/preview',
    access_token: str | None = None,
) -> tuple[Path, str | None]:
    """
    Create an isolated git workspace for a connected website and check out preview_branch.
    Returns (workspace_path, warning_message_if_fallback).
    """
    ws_dir = get_workspace_dir(website_id)
    if ws_dir.exists():
        shutil.rmtree(ws_dir, ignore_errors=True)
    ws_dir.mkdir(parents=True, exist_ok=True)

    warning: str | None = None

    if provider == 'GitHub' and '/' in repo_or_source:
        clone_url = _build_github_url(repo_or_source, access_token)
        try:
            repo = Repo.clone_from(clone_url, ws_dir, depth=1)
            if preview_branch not in repo.heads:
                repo.git.checkout('-b', preview_branch)
            else:
                repo.git.checkout(preview_branch)
            if 'morf/base' not in repo.heads:
                repo.create_head('morf/base', repo.head.commit)
            return ws_dir, None
        except GitCommandError as exc:
            shutil.rmtree(ws_dir, ignore_errors=True)
            ws_dir.mkdir(parents=True, exist_ok=True)
            warning = f'GitHub clone unavailable ({exc.status}); initialized local sandbox instead.'

    # Initialize local git sandbox for non-GitHub or offline/demo repositories
    repo = Repo.init(ws_dir)
    readme = ws_dir / 'README.md'
    readme.write_text(f'# {repo_or_source}\n\nManaged by Morf preview sandbox.\n', encoding='utf-8')
    repo.index.add(['README.md'])
    repo.index.commit('Initial Morf sandbox commit')
    if preview_branch not in repo.heads:
        repo.git.checkout('-b', preview_branch)
    if 'morf/base' not in repo.heads:
        repo.create_head('morf/base', repo.head.commit)
    return ws_dir, warning


def detect_framework(ws_dir: Path, fallback: str = 'Unknown') -> str:
    pkg_file = ws_dir / 'package.json'
    if not pkg_file.exists():
        return fallback
    try:
        data = json.loads(pkg_file.read_text(encoding='utf-8'))
        deps = {**data.get('dependencies', {}), **data.get('devDependencies', {})}
        if 'next' in deps:
            return 'Next.js'
        if 'astro' in deps:
            return 'Astro'
        if 'vite' in deps and 'react' in deps:
            return 'React + Vite'
        if 'react' in deps:
            return 'React'
    except (OSError, json.JSONDecodeError):
        pass
    return fallback


def inspect_workspace_files(ws_dir: Path, limit: int = 100) -> list[str]:
    if not ws_dir.exists():
        return []
    files: list[str] = []
    for path in sorted(ws_dir.rglob('*')):
        if any(part in IGNORED_DIRS for part in path.parts):
            continue
        if path.is_file():
            files.append(path.relative_to(ws_dir).as_posix())
            if len(files) >= limit:
                break
    return files


def resolve_safe_path(ws_dir: Path, rel_path: str) -> Path:
    root = ws_dir.resolve()
    target = (root / rel_path).resolve()
    if not target.is_relative_to(root):
        raise ValueError('Invalid file path outside workspace.')
    return target


def remove_workspace(workspace_path: str | None) -> None:
    if not workspace_path:
        return
    path = Path(workspace_path)
    if path.exists():
        shutil.rmtree(path, ignore_errors=True)
