"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { AlertCircle, CheckCircle2, ExternalLink, FileText, Loader2, MessageSquare, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { documentsApi } from "@/lib/api"
import { formatBytes, formatDate } from "@/lib/format"
import { useCreateChat, useDeleteDocument } from "@/lib/hooks"
import type { PdfDocument } from "@/lib/types"

function StatusBadge({ status }: { status: PdfDocument["status"] }) {
  if (status === "ready")
    return (
      <Badge variant="secondary" className="gap-1 text-emerald-600 dark:text-emerald-400">
        <CheckCircle2 /> Ready
      </Badge>
    )
  if (status === "failed")
    return (
      <Badge variant="destructive">
        <AlertCircle /> Failed
      </Badge>
    )
  return (
    <Badge variant="secondary" className="text-amber-600 dark:text-amber-400">
      <Loader2 className="animate-spin" /> Processing
    </Badge>
  )
}

export function DocumentCard({ doc }: { doc: PdfDocument }) {
  const router = useRouter()
  const [confirm, setConfirm] = useState(false)
  const del = useDeleteDocument()
  const createChat = useCreateChat((id) => router.push(`/chat/${id}`))

  return (
    <article className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-xs transition-shadow hover:shadow-md">
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-red-500/10 text-red-500">
          <FileText className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 text-sm font-semibold break-words" title={doc.filename}>
            {doc.filename}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {doc.status === "ready" ? `${doc.page_count} page${doc.page_count === 1 ? "" : "s"} · ` : ""}
            {formatBytes(doc.size_bytes)} · {formatDate(doc.created_at)}
          </p>
        </div>
        <StatusBadge status={doc.status} />
      </div>

      {doc.status === "failed" && doc.error && (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">{doc.error}</p>
      )}
      {doc.status === "processing" && (
        <p className="text-xs text-muted-foreground">Extracting text and building embeddings…</p>
      )}

      <div className="mt-auto flex items-center gap-2">
        <Button
          className="flex-1"
          disabled={doc.status !== "ready" || createChat.isPending}
          onClick={() => createChat.mutate(doc.id)}
        >
          {createChat.isPending ? <Loader2 className="animate-spin" /> : <MessageSquare />} Chat
        </Button>
        {doc.status === "ready" && (
          <a
            href={documentsApi.fileUrl(doc.id)}
            target="_blank"
            rel="noreferrer"
            aria-label="Open PDF"
            className={buttonVariants({ variant: "outline", size: "icon" })}
          >
            <ExternalLink />
          </a>
        )}
        <Button variant="outline" size="icon" aria-label="Delete document" onClick={() => setConfirm(true)}>
          <Trash2 className="text-destructive" />
        </Button>
      </div>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this document?</DialogTitle>
            <DialogDescription>
              “{doc.filename}”, its search index and any chats about it will be removed permanently.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={del.isPending}
              onClick={() => del.mutate(doc.id, { onSettled: () => setConfirm(false) })}
            >
              {del.isPending && <Loader2 className="animate-spin" />} Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </article>
  )
}
