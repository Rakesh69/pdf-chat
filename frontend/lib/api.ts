import type { Chat, ChatDetail, PdfDocument } from "./types"

const BASE = "/api/backend"

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message)
  }
}

async function errorMessage(res: Response): Promise<string> {
  try {
    const body = await res.json()
    if (typeof body.detail === "string") return body.detail
    if (Array.isArray(body.detail)) return body.detail.map((d: { msg: string }) => d.msg).join(", ")
  } catch {
    /* not json */
  }
  return `Request failed (${res.status})`
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { ...(init?.body ? { "content-type": "application/json" } : {}), ...init?.headers },
  })
  if (!res.ok) throw new ApiError(await errorMessage(res), res.status)
  if (res.status === 204) return undefined as T
  return res.json()
}

export const documentsApi = {
  list: () => api<PdfDocument[]>("/documents"),
  remove: (id: string) => api<void>(`/documents/${id}`, { method: "DELETE" }),
  fileUrl: (id: string, page?: number) => `${BASE}/documents/${id}/file${page ? `#page=${page}` : ""}`,
  /** Uses XHR so we can report upload progress. */
  upload(file: File, onProgress?: (pct: number) => void): Promise<PdfDocument> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open("POST", `${BASE}/documents/upload`)
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100))
      xhr.onerror = () => reject(new ApiError("Network error while uploading.", 0))
      xhr.onload = () => {
        let body: { detail?: unknown } = {}
        try {
          body = JSON.parse(xhr.responseText)
        } catch {
          /* ignore */
        }
        if (xhr.status >= 200 && xhr.status < 300) return resolve(body as PdfDocument)
        reject(new ApiError(typeof body.detail === "string" ? body.detail : "Upload failed.", xhr.status))
      }
      const form = new FormData()
      form.append("file", file)
      xhr.send(form)
    })
  },
}

export const chatsApi = {
  list: () => api<Chat[]>("/chats"),
  get: (id: string) => api<ChatDetail>(`/chats/${id}`),
  create: (document_id: string | null) =>
    api<Chat>("/chats", { method: "POST", body: JSON.stringify({ document_id }) }),
  rename: (id: string, title: string) =>
    api<Chat>(`/chats/${id}`, { method: "PATCH", body: JSON.stringify({ title }) }),
  remove: (id: string) => api<void>(`/chats/${id}`, { method: "DELETE" }),
}
