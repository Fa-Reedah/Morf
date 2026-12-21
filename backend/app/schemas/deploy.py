from datetime import datetime

from pydantic import BaseModel, Field


class DeployRequest(BaseModel):
    confirm_reviewed: bool = Field(default=False)
    commit_message: str | None = Field(default=None, max_length=200)


class DeployResponse(BaseModel):
    website_id: str
    status: str
    version_ref: str
    pushed_to_remote: bool
    message: str
    completed_at: datetime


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
