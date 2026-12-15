"""The RAG pipeline: condense question -> retrieve -> prompt -> stream answer with page citations."""
import re
from collections.abc import Iterator
from dataclasses import dataclass

from app.core.config import get_settings
from app.services import vectorstore
from app.services.embeddings import get_embedder
from app.services.llm import ChatMessage, get_llm

SYSTEM_PROMPT = """You are a careful assistant that answers questions about the user's PDF documents.

Rules:
- Answer ONLY using the numbered context passages below. Do not use outside knowledge.
- Cite the passages you used with their numbers in square brackets, e.g. [1] or [2][3].
- If the context does not contain the answer, say you couldn't find it in the document(s). Never guess.
- Be concise and use Markdown (lists, bold) when it helps readability.

Context:
{context}"""

CONDENSE_PROMPT = (
    "Rewrite the follow-up question as a standalone question using the conversation history. "
    "Return ONLY the rewritten question, with no explanation. If it is already standalone, return it unchanged."
)


@dataclass
class RetrievedSource:
    index: int
    document_id: str
    filename: str
    page: int
    snippet: str
    score: float

    def to_dict(self) -> dict:
        return self.__dict__.copy()


def condense_question(question: str, history: list[ChatMessage]) -> str:
    if not history:
        return question
    transcript = "\n".join(f"{m['role']}: {m['content'][:600]}" for m in history)
    try:
        rewritten = get_llm().complete(
            [
                {"role": "system", "content": CONDENSE_PROMPT},
                {"role": "user", "content": f"History:\n{transcript}\n\nFollow-up question: {question}"},
            ]
        ).strip()
        return rewritten or question
    except Exception:  # noqa: BLE001 - retrieval still works with the raw question
        return question


def retrieve(user_id: str, query: str, document_id: str | None) -> list[RetrievedSource]:
    settings = get_settings()
    vector = get_embedder().embed_query(query)
    hits = vectorstore.search(user_id, vector, settings.top_k, document_id)
    hits = [h for h in hits if h.score >= settings.min_relevance_score]
    return [
        RetrievedSource(
            index=i,
            document_id=h.document_id,
            filename=h.filename,
            page=h.page,
            snippet=h.text,
            score=round(h.score, 4),
        )
        for i, h in enumerate(hits, start=1)
    ]


def build_messages(question: str, history: list[ChatMessage], sources: list[RetrievedSource]) -> list[ChatMessage]:
    context = "\n\n".join(f"[{s.index}] ({s.filename}, page {s.page})\n{s.snippet}" for s in sources)
    return [
        {"role": "system", "content": SYSTEM_PROMPT.format(context=context)},
        *history,
        {"role": "user", "content": question},
    ]


def stream_answer(messages: list[ChatMessage]) -> Iterator[str]:
    yield from get_llm().stream(messages)


def cited_sources(answer: str, sources: list[RetrievedSource]) -> list[RetrievedSource]:
    """Keep only passages the model actually cited; fall back to all if it cited none."""
    cited = {int(n) for n in re.findall(r"\[(\d+)\]", answer)}
    used = [s for s in sources if s.index in cited]
    return used or sources
