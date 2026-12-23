from datetime import datetime

from pydantic import BaseModel, Field


class DeployRequest(BaseModel):
    confirm_reviewed: bool = Field(default=False)
    commit_message: str | None = Field(default=None, max_length=200)


class GitHubSaveRequest(BaseModel):
    create_repository: bool = False
    repository: str | None = Field(default=None, max_length=255)
    new_repository_name: str | None = Field(default=None, max_length=100)
    private: bool = True
    token: str | None = Field(default=None, min_length=1, max_length=500)


class DeployResponse(BaseModel):
    website_id: str
    status: str
    version_ref: str
    pushed_to_remote: bool
    message: str
    completed_at: datetime
    repository_url: str | None = None


class ActivityResponse(BaseModel):
    id: str
    website_id: str | None
    website_name: str
    instruction: str
    summary: str
    change_status: str
    deployment_status: str
    version_ref: str
    source: str
    created_at: datetime

    model_config = {'from_attributes': True}
