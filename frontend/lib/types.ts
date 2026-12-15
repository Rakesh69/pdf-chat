export type DocumentStatus = "processing" | "ready" | "failed"

export interface PdfDocument {
  id: string
  filename: string
  size_bytes: number
  page_count: number
  chunk_count: number
  status: DocumentStatus
  error: string | null
  created_at: string
}

export interface Source {
  index: number
  document_id: string
  filename: string
  page: number
  snippet: string
  score?: number | null
}

export interface Message {
  id: string
  role: "user" | "assistant"
  content: string
  sources: Source[] | null
  created_at: string
  /** client-only flags */
  streaming?: boolean
  error?: boolean
}

export interface Chat {
  id: string
  title: string
  document_id: string | null
  document_name: string | null
  created_at: string
  updated_at: string
}

export interface ChatDetail extends Chat {
  messages: Message[]
}
