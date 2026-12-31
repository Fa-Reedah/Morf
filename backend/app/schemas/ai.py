from datetime import datetime

from pydantic import BaseModel, Field


class ChatMessageResponse(BaseModel):
    id: str
    website_id: str
    role: str
    content: str
    target_file: str | None
    status: str | None
    created_at: datetime

    model_config = {'from_attributes': True}


class AIEditRequest(BaseModel):
    instruction: str = Field(min_length=1, max_length=2000)
    # Optional preset theme. The chat shows `instruction`; the model also receives the theme's full brief.
    theme_id: str | None = Field(default=None, max_length=40)


class AIEditResponse(BaseModel):
    user_message: ChatMessageResponse
    assistant_message: ChatMessageResponse
    changed_files: list[str]
    unpublished_changes: int
    version_ref: str


class PreviewDiffResponse(BaseModel):
    website_id: str
    preview_branch: str
    unpublished_changes: int
    diff: str
