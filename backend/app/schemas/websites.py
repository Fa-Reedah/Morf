from datetime import datetime

from pydantic import BaseModel, Field
from typing import Literal


class ConnectWebsiteRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    url: str | None = Field(default=None, max_length=500)
    repo_or_source: str = Field(min_length=1, max_length=255)
    provider: str = Field(default='GitHub', max_length=50)
    source_type: Literal['repository', 'upload', 'paste'] = 'repository'
    hosting_provider: Literal['none', 'Vercel', 'Netlify'] = 'none'
    hosting_project_id: str | None = Field(default=None, max_length=255)
    hosting_access_token: str | None = Field(default=None, max_length=500)
    framework: str = Field(default='Unknown', max_length=80)
    access_token: str | None = Field(default=None, max_length=500)


class UpdateWebsiteRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    url: str | None = Field(default=None, max_length=500)
    repo_or_source: str | None = Field(default=None, min_length=1, max_length=255)
    provider: str | None = Field(default=None, max_length=50)
    hosting_provider: Literal['none', 'Vercel', 'Netlify'] | None = None
    hosting_project_id: str | None = Field(default=None, max_length=255)
    hosting_access_token: str | None = Field(default=None, max_length=500)
    framework: str | None = Field(default=None, max_length=80)
    access_token: str | None = Field(default=None, max_length=500)


class WebsiteResponse(BaseModel):
    id: str
    name: str
    url: str | None
    repo_or_source: str
    provider: str
    source_type: str = 'repository'
    hosting_provider: str = 'none'
    hosting_project_id: str | None = None
    framework: str
    status: str
    preview_branch: str
    unpublished_changes: int
    last_edited_at: datetime | None
    last_deployed_at: datetime | None
    created_at: datetime

    model_config = {'from_attributes': True}


class ConnectWebsiteResponse(BaseModel):
    website: WebsiteResponse
    warning: str | None = None


class FileTreeResponse(BaseModel):
    website_id: str
    framework: str
    files: list[str]


class SaveWebsiteFileRequest(BaseModel):
    path: str = Field(min_length=1, max_length=500)
    content: str = Field(max_length=500_000)


class PasteWebsiteRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    url: str | None = Field(default=None, max_length=500)
    html: str = Field(min_length=1, max_length=500_000)
    hosting_provider: Literal['none', 'Vercel', 'Netlify'] = 'none'
    hosting_project_id: str | None = Field(default=None, max_length=255)
    hosting_access_token: str | None = Field(default=None, max_length=500)
