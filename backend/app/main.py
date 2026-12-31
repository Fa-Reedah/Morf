from contextlib import asynccontextmanager
from pathlib import Path
import re

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text

from app.core.config import settings, validate_production_settings
from app.db.session import Base, engine
from app.routers import activity, ai, auth, deploy, preview, themes, websites


def _ensure_website_source_columns() -> None:
    """Add source/hosting fields to databases created by earlier Morf versions."""
    columns = {column['name'] for column in inspect(engine).get_columns('connected_websites')}
    additions = {
        'source_type': "VARCHAR(32) NOT NULL DEFAULT 'repository'",
        'hosting_provider': "VARCHAR(32) NOT NULL DEFAULT 'none'",
        'hosting_project_id': 'VARCHAR(255)',
        'encrypted_host_token': 'TEXT',
    }
    with engine.begin() as connection:
        for name, definition in additions.items():
            if name not in columns:
                connection.execute(text(f'ALTER TABLE connected_websites ADD COLUMN {name} {definition}'))
        connection.execute(text(
            "UPDATE connected_websites SET hosting_provider = provider "
            "WHERE hosting_provider = 'none' AND provider IN ('Vercel', 'Netlify')"
        ))


def _ensure_usernames() -> None:
    """Add usernames to existing local databases and give old accounts stable names."""
    columns = {column['name'] for column in inspect(engine).get_columns('users')}
    with engine.begin() as connection:
        if 'username' not in columns:
            connection.execute(text('ALTER TABLE users ADD COLUMN username VARCHAR(50)'))
        rows = connection.execute(text('SELECT id, name, email, username FROM users')).mappings().all()
        used = {str(row['username']).lower() for row in rows if row['username']}
        for row in rows:
            if row['username']:
                continue
            base = re.sub(r'[^a-z0-9_.-]+', '_', (row['name'] or row['email'].split('@')[0]).lower()).strip('_')
            base = (base or 'user')[:42]
            candidate = base
            suffix = 2
            while candidate.lower() in used:
                candidate = f'{base[:42 - len(str(suffix))]}{suffix}'
                suffix += 1
            used.add(candidate.lower())
            connection.execute(text('UPDATE users SET username = :username WHERE id = :id'), {'username': candidate, 'id': row['id']})
        connection.execute(text('CREATE UNIQUE INDEX IF NOT EXISTS ix_users_username ON users (username)'))


@asynccontextmanager
async def lifespan(_: FastAPI):
    validate_production_settings()
    Path(settings.WORKSPACES_DIR).mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(bind=engine)
    _ensure_website_source_columns()
    _ensure_usernames()
    yield


app = FastAPI(title=settings.APP_NAME, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=['*'],
    allow_headers=['*'],
)


app.include_router(auth.router)
app.include_router(websites.router)
app.include_router(ai.router)
app.include_router(deploy.router)
app.include_router(preview.owned_router)
app.include_router(preview.serve_router)
app.include_router(themes.router)
app.include_router(activity.router)


@app.get('/health')
def health_check():
    return {'status': 'ok', 'service': settings.APP_NAME}
