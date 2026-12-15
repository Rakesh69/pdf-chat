"""ChromaDB persistent vector store. One collection per embedding model (dimensions differ)."""
import re
from dataclasses import dataclass
from functools import lru_cache

import chromadb

from app.core.config import get_settings
from app.services.chunking import Chunk
from app.services.embeddings import get_embedder


@dataclass
class Hit:
    document_id: str
    filename: str
    page: int
    text: str
    score: float  # cosine similarity, 0..1 (higher is better)


@lru_cache
def _client() -> chromadb.ClientAPI:
    return chromadb.PersistentClient(path=get_settings().chroma_dir)


def _collection():
    name = "pdf_" + re.sub(r"[^a-zA-Z0-9_-]", "_", get_embedder().name)[:55]
    return _client().get_or_create_collection(name=name, metadata={"hnsw:space": "cosine"})


def add_chunks(user_id: str, document_id: str, filename: str, chunks: list[Chunk], embeddings: list[list[float]]):
    col = _collection()
    batch = 500
    for i in range(0, len(chunks), batch):
        part = chunks[i : i + batch]
        col.add(
            ids=[f"{document_id}:{c.index}" for c in part],
            documents=[c.text for c in part],
            embeddings=embeddings[i : i + batch],
            metadatas=[
                {"user_id": user_id, "document_id": document_id, "filename": filename, "page": c.page}
                for c in part
            ],
        )


def delete_document(document_id: str) -> None:
    # remove from every embedding collection so switching providers leaves nothing behind
    for col_info in _client().list_collections():
        name = col_info if isinstance(col_info, str) else col_info.name
        if name.startswith("pdf_"):
            _client().get_collection(name).delete(where={"document_id": document_id})


def search(user_id: str, query_embedding: list[float], top_k: int, document_id: str | None = None) -> list[Hit]:
    col = _collection()
    where: dict = {"user_id": user_id}
    if document_id:
        where = {"$and": [{"user_id": user_id}, {"document_id": document_id}]}
    if col.count() == 0:
        return []
    res = col.query(query_embeddings=[query_embedding], n_results=top_k, where=where)
    hits: list[Hit] = []
    for text, meta, dist in zip(res["documents"][0], res["metadatas"][0], res["distances"][0]):
        hits.append(
            Hit(
                document_id=meta["document_id"],
                filename=meta["filename"],
                page=int(meta["page"]),
                text=text,
                score=max(0.0, 1.0 - float(dist)),
            )
        )
    return hits
