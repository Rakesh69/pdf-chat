"""PDF text extraction (page-aware)."""
from dataclasses import dataclass

import pymupdf


class PDFError(Exception):
    pass


@dataclass
class PageText:
    page: int  # 1-indexed
    text: str


def extract_pages(path: str) -> list[PageText]:
    try:
        doc = pymupdf.open(path)
    except Exception as exc:  # corrupted / not a PDF
        raise PDFError("Could not open the file as a PDF.") from exc

    with doc:
        if doc.needs_pass:
            raise PDFError("Password-protected PDFs are not supported.")
        pages = [PageText(page=i + 1, text=(page.get_text("text") or "").strip()) for i, page in enumerate(doc)]

    if not any(p.text for p in pages):
        raise PDFError("No extractable text found. Scanned PDFs need OCR (see Project 10).")
    return pages


def page_count(path: str) -> int:
    with pymupdf.open(path) as doc:
        return doc.page_count
