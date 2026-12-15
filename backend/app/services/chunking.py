"""Chunk page text while keeping page numbers for citations."""
from dataclasses import dataclass

from langchain_text_splitters import RecursiveCharacterTextSplitter

from app.services.pdf import PageText


@dataclass
class Chunk:
    text: str
    page: int
    index: int


def chunk_pages(pages: list[PageText], chunk_size: int, chunk_overlap: int) -> list[Chunk]:
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
        separators=["\n\n", "\n", ". ", " ", ""],
    )
    chunks: list[Chunk] = []
    for page in pages:
        if not page.text:
            continue
        for piece in splitter.split_text(page.text):
            piece = piece.strip()
            if len(piece) < 20:  # skip page numbers / noise
                continue
            chunks.append(Chunk(text=piece, page=page.page, index=len(chunks)))
    return chunks
