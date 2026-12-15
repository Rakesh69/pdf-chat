import os
import re
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db import get_db
from app.deps import get_current_user
from app.models import Chat, Document, User
from app.schemas import DocumentOut
from app.services import vectorstore
from app.services.ingestion import ingest_document

router = APIRouter(prefix="/api/documents", tags=["documents"])


def _owned(db: Session, user: User, document_id: str) -> Document:
    doc = db.get(Document, document_id)
    if not doc or doc.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Document not found.")
    return doc


@router.post("/upload", response_model=DocumentOut, status_code=status.HTTP_202_ACCEPTED)
async def upload(
    background: BackgroundTasks,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    settings = get_settings()
    filename = os.path.basename(file.filename or "document.pdf")
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Only PDF files are supported.")

    os.makedirs(settings.upload_dir, exist_ok=True)
    stored = os.path.join(settings.upload_dir, f"{uuid.uuid4()}.pdf")
    size = 0
    try:
        with open(stored, "wb") as out:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > settings.max_upload_bytes:
                    raise HTTPException(
                        status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        f"File is larger than {settings.max_upload_mb} MB.",
                    )
                if size == len(chunk) and not chunk.startswith(b"%PDF"):
                    raise HTTPException(status.HTTP_400_BAD_REQUEST, "This file is not a valid PDF.")
                out.write(chunk)
    except HTTPException:
        if os.path.exists(stored):
            os.remove(stored)
        raise
    if size == 0:
        os.remove(stored)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The uploaded file is empty.")

    doc = Document(
        user_id=user.id,
        filename=re.sub(r"[^\w.\- ()]", "_", filename)[:255],
        stored_path=stored,
        size_bytes=size,
    )
    db.add(doc)
    db.commit()
    background.add_task(ingest_document, doc.id)
    return doc


@router.get("", response_model=list[DocumentOut])
def list_documents(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return db.scalars(
        select(Document).where(Document.user_id == user.id).order_by(Document.created_at.desc())
    ).all()


@router.get("/{document_id}", response_model=DocumentOut)
def get_document(document_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return _owned(db, user, document_id)


@router.get("/{document_id}/file")
def get_file(document_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    doc = _owned(db, user, document_id)
    if not os.path.exists(doc.stored_path):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "File no longer exists.")
    return FileResponse(
        doc.stored_path,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{doc.filename}"'},
    )


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(document_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    doc = _owned(db, user, document_id)
    vectorstore.delete_document(doc.id)
    if os.path.exists(doc.stored_path):
        os.remove(doc.stored_path)
    # chats scoped to this document are meaningless without it (SQLite doesn't enforce FK cascades)
    for chat in db.scalars(select(Chat).where(Chat.document_id == doc.id)).all():
        db.delete(chat)
    db.delete(doc)
    db.commit()
