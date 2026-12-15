import json
import logging
from collections.abc import Iterator
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db import SessionLocal, get_db
from app.deps import get_current_user
from app.models import Chat, Document, Message, User
from app.schemas import AskIn, ChatCreate, ChatDetail, ChatOut, ChatUpdate, MessageOut
from app.services import rag

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/chats", tags=["chats"])


def _owned(db: Session, user: User, chat_id: str) -> Chat:
    chat = db.get(Chat, chat_id)
    if not chat or chat.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Chat not found.")
    return chat


def _chat_out(chat: Chat) -> ChatOut:
    out = ChatOut.model_validate(chat)
    out.document_name = chat.document.filename if chat.document else None
    return out


@router.post("", response_model=ChatOut, status_code=status.HTTP_201_CREATED)
def create_chat(body: ChatCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if body.document_id:
        doc = db.get(Document, body.document_id)
        if not doc or doc.user_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found.")
        if doc.status != "ready":
            raise HTTPException(status.HTTP_409_CONFLICT, "This document is not ready yet.")
    chat = Chat(user_id=user.id, document_id=body.document_id, title=body.title or "New chat")
    db.add(chat)
    db.commit()
    return _chat_out(chat)


@router.get("", response_model=list[ChatOut])
def list_chats(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    chats = db.scalars(select(Chat).where(Chat.user_id == user.id).order_by(Chat.updated_at.desc())).all()
    return [_chat_out(c) for c in chats]


@router.get("/{chat_id}", response_model=ChatDetail)
def get_chat(chat_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    chat = _owned(db, user, chat_id)
    detail = ChatDetail.model_validate(chat)
    detail.document_name = chat.document.filename if chat.document else None
    return detail


@router.get("/{chat_id}/messages", response_model=list[MessageOut])
def list_messages(chat_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return _owned(db, user, chat_id).messages


@router.patch("/{chat_id}", response_model=ChatOut)
def rename_chat(chat_id: str, body: ChatUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    chat = _owned(db, user, chat_id)
    chat.title = body.title.strip()
    db.commit()
    return _chat_out(chat)


@router.delete("/{chat_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_chat(chat_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    db.delete(_owned(db, user, chat_id))
    db.commit()


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


@router.post("/{chat_id}/messages")
def ask(chat_id: str, body: AskIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Ask a question. Responds as a Server-Sent Events stream: sources -> token* -> done (or error)."""
    settings = get_settings()
    chat = _owned(db, user, chat_id)
    question = body.question.strip()

    prior = db.scalars(
        select(Message).where(Message.chat_id == chat.id).order_by(Message.created_at.desc()).limit(settings.history_messages)
    ).all()
    history = [{"role": m.role, "content": m.content} for m in reversed(prior)]

    user_msg = Message(chat_id=chat.id, role="user", content=question)
    db.add(user_msg)
    if not prior:
        chat.title = (question[:60] + "…") if len(question) > 60 else question
    db.commit()
    user_message_out = MessageOut.model_validate(user_msg).model_dump(mode="json")
    user_id, document_id, chat_pk = user.id, chat.document_id, chat.id

    def events() -> Iterator[str]:
        yield _sse("user_message", user_message_out)
        answer = ""
        try:
            standalone = rag.condense_question(question, history)
            sources = rag.retrieve(user_id, standalone, document_id)
            yield _sse("sources", {"sources": [s.to_dict() for s in sources]})

            if not sources:
                answer = (
                    "I couldn't find anything relevant to that in the document"
                    + ("s." if not document_id else ".")
                    + " Try rephrasing, or check that your PDF has finished processing."
                )
                yield _sse("token", {"text": answer})
            else:
                for piece in rag.stream_answer(rag.build_messages(question, history, sources)):
                    answer += piece
                    yield _sse("token", {"text": piece})

            final_sources = [s.to_dict() for s in rag.cited_sources(answer, sources)] if sources else []
            with SessionLocal() as s:
                msg = Message(chat_id=chat_pk, role="assistant", content=answer, sources=final_sources)
                s.add(msg)
                c = s.get(Chat, chat_pk)
                if c:
                    c.updated_at = datetime.now(timezone.utc)
                s.commit()
                yield _sse("done", {"message_id": msg.id, "sources": final_sources, "title": c.title if c else None})
        except GeneratorExit:  # client pressed "stop": keep what was generated so far
            if answer:
                with SessionLocal() as s:
                    s.add(Message(chat_id=chat_pk, role="assistant", content=answer + " …", sources=[]))
                    s.commit()
            raise
        except Exception as exc:  # noqa: BLE001
            log.exception("Chat completion failed")
            yield _sse("error", {"message": f"The AI provider returned an error: {exc}"[:400]})

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no", "Connection": "keep-alive"},
    )
