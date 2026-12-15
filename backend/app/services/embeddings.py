"""Embedding providers: openai | gemini | local (Sentence-Transformers MiniLM via ONNX) | mock."""
import hashlib
import math
import re
from abc import ABC, abstractmethod
from functools import lru_cache

from app.core.config import get_settings


class Embedder(ABC):
    name: str

    @abstractmethod
    def embed_documents(self, texts: list[str]) -> list[list[float]]: ...

    def embed_query(self, text: str) -> list[float]:
        return self.embed_documents([text])[0]


def _batched(items: list[str], size: int):
    for i in range(0, len(items), size):
        yield items[i : i + size]


class OpenAIEmbedder(Embedder):
    def __init__(self, api_key: str, model: str):
        from openai import OpenAI

        if not api_key:
            raise RuntimeError("OPENAI_API_KEY is not set.")
        self.client = OpenAI(api_key=api_key)
        self.model = model
        self.name = f"openai-{model}"

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        out: list[list[float]] = []
        for batch in _batched(texts, 100):
            res = self.client.embeddings.create(model=self.model, input=batch)
            out.extend(d.embedding for d in res.data)
        return out


class GeminiEmbedder(Embedder):
    def __init__(self, api_key: str, model: str):
        from google import genai

        if not api_key:
            raise RuntimeError("GEMINI_API_KEY is not set.")
        self.client = genai.Client(api_key=api_key)
        self.model = model
        self.name = f"gemini-{model}"

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        out: list[list[float]] = []
        for batch in _batched(texts, 50):
            res = self.client.models.embed_content(model=self.model, contents=batch)
            out.extend(e.values for e in res.embeddings)
        return out


class LocalEmbedder(Embedder):
    """all-MiniLM-L6-v2 (the Sentence-Transformers model) via Chroma's ONNX runtime — no torch needed."""

    name = "local-all-MiniLM-L6-v2"

    def __init__(self):
        from chromadb.utils.embedding_functions import ONNXMiniLM_L6_V2

        self.fn = ONNXMiniLM_L6_V2()

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [list(map(float, v)) for v in self.fn(texts)]


class MockEmbedder(Embedder):
    """Deterministic hashed bag-of-words. Lets you run the app and tests offline."""

    name = "mock-hash-256"
    dim = 256

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [self._vec(t) for t in texts]

    def _vec(self, text: str) -> list[float]:
        v = [0.0] * self.dim
        for tok in re.findall(r"[a-z0-9]+", text.lower()):
            h = int(hashlib.md5(tok.encode()).hexdigest(), 16)
            v[h % self.dim] += 1.0
        norm = math.sqrt(sum(x * x for x in v)) or 1.0
        return [x / norm for x in v]


@lru_cache
def get_embedder() -> Embedder:
    s = get_settings()
    if s.embedding_provider == "openai":
        return OpenAIEmbedder(s.openai_api_key, s.openai_embedding_model)
    if s.embedding_provider == "gemini":
        return GeminiEmbedder(s.gemini_api_key, s.gemini_embedding_model)
    if s.embedding_provider == "local":
        return LocalEmbedder()
    return MockEmbedder()
