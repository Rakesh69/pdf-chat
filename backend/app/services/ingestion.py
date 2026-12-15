"""Background job: PDF -> pages -> chunks -> embeddings -> Chroma."""
import logging

from app.core.config import get_settings
from app.db import SessionLocal
from app.models import Document
from app.services import vectorstore
from app.services.chunking import chunk_pages
from app.services.embeddings import get_embedder
from app.services.pdf import PDFError, extract_pages

log = logging.getLogger(__name__)


def ingest_document(document_id: str) -> None:
    settings = get_settings()
    db = SessionLocal()
    doc = db.get(Document, document_id)
    if doc is None:
        db.close()
        return
    try:
        pages = extract_pages(doc.stored_path)
        chunks = chunk_pages(pages, settings.chunk_size, settings.chunk_overlap)
        if not chunks:
            raise PDFError("No usable text found in this PDF.")
        embeddings = get_embedder().embed_documents([c.text for c in chunks])
        vectorstore.add_chunks(doc.user_id, doc.id, doc.filename, chunks, embeddings)
        doc.page_count = len(pages)
        doc.chunk_count = len(chunks)
        doc.status = "ready"
        doc.error = None
    except PDFError as exc:
        doc.status, doc.error = "failed", str(exc)
    except Exception as exc:  # noqa: BLE001 - surface any provider failure to the UI
        log.exception("Ingestion failed for %s", document_id)
        vectorstore.delete_document(doc.id)
        doc.status, doc.error = "failed", f"Processing failed: {exc}"[:500]
    finally:
        db.commit()
        db.close()
