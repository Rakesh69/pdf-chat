from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(".env", "../.env"), extra="ignore")

    app_name: str = "TalkPDF API"
    environment: str = "development"

    # Database (SQLite by default so the API runs without Docker)
    database_url: str = f"sqlite:///{BASE_DIR / 'data' / 'app.db'}"

    # Auth
    auth_secret: str = "change-me-in-production-use-a-long-random-secret"
    access_token_expire_minutes: int = 60 * 24 * 7
    cors_origins: str = "http://localhost:3000"

    # Storage
    upload_dir: str = str(BASE_DIR / "data" / "uploads")
    chroma_dir: str = str(BASE_DIR / "data" / "chroma_db")
    max_upload_mb: int = 25

    # Providers: openai | gemini | local (embeddings only) | mock (offline demo/tests)
    llm_provider: Literal["openai", "gemini", "mock"] = "openai"
    embedding_provider: Literal["openai", "gemini", "local", "mock"] = "openai"

    openai_api_key: str = ""
    openai_chat_model: str = "gpt-4o-mini"
    openai_embedding_model: str = "text-embedding-3-small"

    gemini_api_key: str = ""
    gemini_chat_model: str = "gemini-2.0-flash"
    gemini_embedding_model: str = "gemini-embedding-001"

    # RAG
    chunk_size: int = 1000
    chunk_overlap: int = 200
    top_k: int = 5
    # Drop passages scoring below this cosine similarity. 0 = always pass the top_k to the LLM,
    # which is safer for generic queries ("summarize this") whose similarity scores are naturally low.
    min_relevance_score: float = 0.0
    history_messages: int = 6

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
