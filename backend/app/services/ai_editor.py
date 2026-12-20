import json
from pathlib import Path

from git import Repo
from google import genai
from google.genai import types

from app.core.config import settings
from app.services.git_workspace import inspect_workspace_files, resolve_safe_path

CODE_EXTENSIONS = {'.tsx', '.ts', '.jsx', '.js', '.css', '.scss', '.html', '.astro', '.md'}


def select_candidate_files(ws_dir: Path, max_files: int = 6, max_chars_per_file: int = 6000) -> dict[str, str]:
    all_files = inspect_workspace_files(ws_dir, limit=120)
    code_files = [f for f in all_files if Path(f).suffix.lower() in CODE_EXTENSIONS]

    def priority_key(path_str: str) -> tuple[int, str]:
        lower = path_str.lower()
        if any(k in lower for k in ('page.', 'app.', 'home', 'hero', 'globals.css', 'index.css', 'index.html')):
            return (0, path_str)
        if 'components/' in lower or 'src/' in lower:
            return (1, path_str)
        return (2, path_str)

    chosen = sorted(code_files, key=priority_key)[:max_files]
    result: dict[str, str] = {}
    for rel in chosen:
        target = resolve_safe_path(ws_dir, rel)
        if target.is_file():
            result[rel] = target.read_text(encoding='utf-8', errors='replace')[:max_chars_per_file]
    return result


def run_gemini_edit(
    instruction: str,
    website_name: str,
    framework: str,
    files_context: dict[str, str],
) -> dict:
    if not settings.GEMINI_API_KEY:
        raise RuntimeError('GEMINI_API_KEY is not configured in backend/.env.')

    client = genai.Client(api_key=settings.GEMINI_API_KEY)

    files_block = '\n\n'.join(
        f'--- FILE: {path} ---\n{content}' for path, content in files_context.items()
    )

    system_prompt = (
        'You are Morf, an AI-powered website editing engine for developers. '
        'Modify only the relevant files to fulfill the developer instruction while preserving '
        'unrelated layout, branding, typography, and components. '
        'If the instruction is ambiguous or potentially destructive, return status="clarification" '
        'with an empty edits list and explain what needs clarification.\n\n'
        'Respond strictly with valid JSON matching this schema:\n'
        '{\n'
        '  "status": "applied" | "clarification",\n'
        '  "reply": "Concise explanation for the developer",\n'
        '  "summary": "Short 1-line summary of the change",\n'
        '  "edits": [{"path": "relative/file/path", "content": "full updated file content"}]\n'
        '}'
    )

    user_prompt = (
        f'Website: {website_name} ({framework})\n'
        f'Instruction: {instruction}\n\n'
        f'Repository files:\n{files_block}'
    )

    response = client.models.generate_content(
        model=settings.GEMINI_MODEL,
        contents=user_prompt,
        config=types.GenerateContentConfig(
            system_instruction=system_prompt,
            response_mime_type='application/json',
            temperature=0.2,
        ),
    )

    raw_text = (response.text or '').strip()
    return json.loads(raw_text)


def apply_workspace_edits(
    ws_dir: Path,
    edits: list[dict[str, str]],
    commit_message: str,
) -> tuple[list[str], str]:
    changed_paths: list[str] = []
    for edit in edits:
        rel_path = edit.get('path', '').strip()
        content = edit.get('content')
        if not rel_path or content is None:
            continue
        target = resolve_safe_path(ws_dir, rel_path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding='utf-8')
        changed_paths.append(rel_path)

    repo = Repo(ws_dir)
    if changed_paths:
        repo.index.add(changed_paths)
        commit = repo.index.commit(commit_message)
        return changed_paths, commit.hexsha[:7]

    return [], repo.head.commit.hexsha[:7]


def get_workspace_diff(ws_dir: Path) -> str:
    if not ws_dir.exists():
        return ''
    repo = Repo(ws_dir)
    commits = list(repo.iter_commits(max_count=2))
    if len(commits) < 2:
        return ''
    return repo.git.diff(commits[1].hexsha, commits[0].hexsha)
