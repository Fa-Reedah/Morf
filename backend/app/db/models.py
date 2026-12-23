from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_id() -> str:
    return str(uuid4())


class User(Base):
    __tablename__ = 'users'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    username: Mapped[str] = mapped_column(String(50), unique=True, index=True, nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    websites: Mapped[list['ConnectedWebsite']] = relationship(
        back_populates='owner', cascade='all, delete-orphan'
    )
    activities: Mapped[list['ActivityLog']] = relationship(
        back_populates='user', cascade='all, delete-orphan'
    )


class ConnectedWebsite(Base):
    __tablename__ = 'connected_websites'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey('users.id', ondelete='CASCADE'), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    url: Mapped[str] = mapped_column(String(500), nullable=False, default='')
    repo_or_source: Mapped[str] = mapped_column(String(255), nullable=False)
    provider: Mapped[str] = mapped_column(String(50), default='GitHub', nullable=False)
    source_type: Mapped[str] = mapped_column(String(32), default='repository', nullable=False)
    hosting_provider: Mapped[str] = mapped_column(String(32), default='none', nullable=False)
    hosting_project_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    encrypted_host_token: Mapped[str | None] = mapped_column(Text, nullable=True)
    framework: Mapped[str] = mapped_column(String(80), default='Next.js', nullable=False)
    status: Mapped[str] = mapped_column(String(32), default='connected', nullable=False)
    encrypted_token: Mapped[str | None] = mapped_column(Text, nullable=True)
    workspace_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    preview_branch: Mapped[str] = mapped_column(String(120), default='morf/preview', nullable=False)
    unpublished_changes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_edited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_deployed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    owner: Mapped['User'] = relationship(back_populates='websites')
    messages: Mapped[list['ChatMessage']] = relationship(
        back_populates='website', cascade='all, delete-orphan'
    )


class ChatMessage(Base):
    __tablename__ = 'chat_messages'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    website_id: Mapped[str] = mapped_column(
        String(36), ForeignKey('connected_websites.id', ondelete='CASCADE'), index=True, nullable=False
    )
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    target_file: Mapped[str | None] = mapped_column(String(255), nullable=True)
    status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    website: Mapped['ConnectedWebsite'] = relationship(back_populates='messages')


class ActivityLog(Base):
    __tablename__ = 'activity_logs'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey('users.id', ondelete='CASCADE'), index=True, nullable=False
    )
    website_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    website_name: Mapped[str] = mapped_column(String(120), nullable=False)
    instruction: Mapped[str] = mapped_column(Text, nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    change_status: Mapped[str] = mapped_column(String(50), nullable=False)
    deployment_status: Mapped[str] = mapped_column(String(50), nullable=False)
    version_ref: Mapped[str] = mapped_column(String(80), nullable=False)
    source: Mapped[str] = mapped_column(String(50), default='GitHub', nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped['User'] = relationship(back_populates='activities')
