from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.db.session import Base, engine
from app.routers import activity, ai, auth, deploy, websites


@asynccontextmanager
async def lifespan(_: FastAPI):
    Path(settings.WORKSPACES_DIR).mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(bind=engine)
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
app.include_router(activity.router)


@app.get('/health')
def health_check():
    return {'status': 'ok', 'service': settings.APP_NAME}
