import json
import io
import stat
import shutil
import zipfile
from pathlib import Path
from pathlib import PurePosixPath

from git import GitCommandError, Repo

from app.core.config import settings

IGNORED_DIRS = {'.git', 'node_modules', '.next', 'dist', 'build', '.venv', '__pycache__'}
IGNORED_FILES = {'.env', '.env.local', '.env.production', '.env.development'}
MAX_ARCHIVE_FILES = 500
MAX_ARCHIVE_BYTES = 250 * 1024 * 1024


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
    source_type: str = 'repository',
) -> tuple[Path, str | None]:
    """
    Create an isolated git workspace for a connected website and check out preview_branch.
    Returns (workspace_path, warning_message_if_fallback).
    """
    if source_type == 'repository' and '/' not in repo_or_source.strip().strip('/'):
        raise ValueError('Enter a GitHub repository as owner/repository.')

    ws_dir = get_workspace_dir(website_id)
    if ws_dir.exists():
        shutil.rmtree(ws_dir, ignore_errors=True)
    ws_dir.mkdir(parents=True, exist_ok=True)

    warning: str | None = None

    if source_type == 'repository' and '/' in repo_or_source:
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
            if source_type == 'repository':
                raise ValueError('Could not read that GitHub repository. Check the repository name and access permissions.') from exc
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


def _initialize_workspace_git(ws_dir: Path, preview_branch: str = 'morf/preview') -> None:
    files = [path for path in ws_dir.rglob('*') if path.is_file() and not any(part in IGNORED_DIRS for part in path.relative_to(ws_dir).parts)]
    if not files:
        raise ValueError('The project has no files to save.')
    repo = Repo.init(ws_dir)
    repo.index.add([path.relative_to(ws_dir).as_posix() for path in files])
    repo.index.commit('Imported source files into Morf')
    repo.git.checkout('-b', preview_branch)
    repo.create_head('morf/base', repo.head.commit)


def create_workspace_from_pasted_html(website_id: str, html: str) -> Path:
    ws_dir = get_workspace_dir(website_id)
    if ws_dir.exists():
        shutil.rmtree(ws_dir, ignore_errors=True)
    ws_dir.mkdir(parents=True, exist_ok=True)
    (ws_dir / 'index.html').write_text(html, encoding='utf-8')
    _initialize_workspace_git(ws_dir)
    return ws_dir


def create_workspace_from_zip(website_id: str, archive: bytes) -> Path:
    if len(archive) > 50 * 1024 * 1024:
        raise ValueError('The ZIP is too large. Upload a project ZIP under 50 MB.')
    try:
        zipped = zipfile.ZipFile(io.BytesIO(archive))
    except (zipfile.BadZipFile, OSError) as exc:
        raise ValueError('That file is not a readable ZIP archive.') from exc

    with zipped:
        members = [member for member in zipped.infolist() if not member.is_dir()]
        if not members:
            raise ValueError('The ZIP does not contain any project files.')
        if len(members) > MAX_ARCHIVE_FILES:
            raise ValueError(f'The ZIP contains too many files. The limit is {MAX_ARCHIVE_FILES}.')
        if sum(member.file_size for member in members) > MAX_ARCHIVE_BYTES:
            raise ValueError('The uncompressed project is too large. Keep it under 250 MB.')

        paths: list[tuple[zipfile.ZipInfo, PurePosixPath]] = []
        for member in members:
            raw_name = member.filename.replace('\\', '/')
            rel = PurePosixPath(raw_name)
            mode = member.external_attr >> 16
            if rel.is_absolute() or '..' in rel.parts or (rel.parts and ':' in rel.parts[0]) or stat.S_ISLNK(mode):
                raise ValueError('The ZIP contains an unsafe file path.')
            if any(part in IGNORED_DIRS for part in rel.parts) or _is_secret_env_file(rel.name):
                continue
            paths.append((member, rel))

        if not paths:
            raise ValueError('The ZIP does not contain any usable project files.')

        # ZIPs commonly include one wrapper directory. Remove it when every file
        # lives beneath that same folder so package.json/index.html lands at root.
        roots = {rel.parts[0] for _, rel in paths if rel.parts}
        flatten_root = len(roots) == 1 and all(len(rel.parts) > 1 for _, rel in paths)
        ws_dir = get_workspace_dir(website_id)
        if ws_dir.exists():
            shutil.rmtree(ws_dir, ignore_errors=True)
        ws_dir.mkdir(parents=True, exist_ok=True)

        for member, rel in paths:
            clean_parts = rel.parts[1:] if flatten_root else rel.parts
            if not clean_parts:
                continue
            target = ws_dir.joinpath(*clean_parts).resolve()
            if not target.is_relative_to(ws_dir.resolve()):
                raise ValueError('The ZIP contains an unsafe file path.')
            target.parent.mkdir(parents=True, exist_ok=True)
            try:
                target.write_bytes(zipped.read(member))
            except (RuntimeError, zipfile.BadZipFile, OSError) as exc:
                shutil.rmtree(ws_dir, ignore_errors=True)
                raise ValueError('The ZIP contains a file that could not be read.') from exc

    _initialize_workspace_git(ws_dir)
    return ws_dir


def _is_secret_env_file(name: str) -> bool:
    return name in IGNORED_FILES or (name.startswith('.env.') and name != '.env.example')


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
