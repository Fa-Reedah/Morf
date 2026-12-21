from datetime import datetime

from pydantic import BaseModel, Field


class ConnectWebsiteRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    url: str = Field(min_length=1, max_length=500)
    repo_or_source: str = Field(min_length=1, max_length=255)
    provider: str = Field(default='GitHub', max_length=50)
    framework: str = Field(default='Next.js', max_length=80)
    access_token: str | None = Field(default=None, max_length=500)


class UpdateWebsiteRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    url: str | None = Field(default=None, min_length=1, max_length=500)
    repo_or_source: str | None = Field(default=None, min_length=1, max_length=255)
    provider: str | None = Field(default=None, max_length=50)
    framework: str | None = Field(default=None, max_length=80)
    access_token: str | None = Field(default=None, max_length=500)


class WebsiteResponse(BaseModel):
    id: str
    name: str
    url: str
    repo_or_source: str
    provider: str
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
