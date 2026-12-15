from datetime import datetime, timezone
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field


def _as_utc(value: datetime) -> datetime:
    # SQLite drops tzinfo; always send explicit UTC so browsers parse timestamps correctly.
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


UTCDateTime = Annotated[datetime, AfterValidator(_as_utc)]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---- auth ----
class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    name: str = Field(default="", max_length=120)


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserOut(ORM):
    id: str
    email: str
    name: str


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---- documents ----
class DocumentOut(ORM):
    id: str
    filename: str
    size_bytes: int
    page_count: int
    chunk_count: int
    status: str
    error: str | None
    created_at: UTCDateTime


# ---- chats ----
class Source(BaseModel):
    index: int
    document_id: str
    filename: str
    page: int
    snippet: str
    score: float | None = None


class MessageOut(ORM):
    id: str
    role: str
    content: str
    sources: list[Source] | None = None
    created_at: UTCDateTime


class ChatCreate(BaseModel):
    document_id: str | None = None
    title: str | None = Field(default=None, max_length=200)


class ChatUpdate(BaseModel):
    title: str = Field(min_length=1, max_length=200)


class ChatOut(ORM):
    id: str
    title: str
    document_id: str | None
    document_name: str | None = None
    created_at: UTCDateTime
    updated_at: UTCDateTime


class ChatDetail(ChatOut):
    messages: list[MessageOut]


class AskIn(BaseModel):
    question: str = Field(min_length=1, max_length=4000)
