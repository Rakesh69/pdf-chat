"use client"

import { useCallback, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { AlertCircle, CheckCircle2, Loader2, UploadCloud } from "lucide-react"
import { documentsApi } from "@/lib/api"
import { qk } from "@/lib/hooks"
import { cn } from "@/lib/utils"

const MAX_MB = 25

interface Upload {
  id: string
  name: string
  progress: number
  state: "uploading" | "done" | "error"
  error?: string
}

export function UploadDropzone() {
  const qc = useQueryClient()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [uploads, setUploads] = useState<Upload[]>([])

  const patch = (id: string, p: Partial<Upload>) =>
    setUploads((list) => list.map((u) => (u.id === id ? { ...u, ...p } : u)))

  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      for (const file of Array.from(files)) {
        const id = crypto.randomUUID()
        const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")
        if (!isPdf) {
          toast.error(`${file.name} is not a PDF`)
          continue
        }
        if (file.size > MAX_MB * 1024 * 1024) {
          toast.error(`${file.name} is larger than ${MAX_MB} MB`)
          continue
        }
        setUploads((l) => [...l, { id, name: file.name, progress: 0, state: "uploading" }])
        try {
          await documentsApi.upload(file, (progress) => patch(id, { progress }))
          patch(id, { progress: 100, state: "done" })
          qc.invalidateQueries({ queryKey: qk.documents })
          setTimeout(() => setUploads((l) => l.filter((u) => u.id !== id)), 2500)
        } catch (e) {
          patch(id, { state: "error", error: e instanceof Error ? e.message : "Upload failed" })
        }
      }
    },
    [qc],
  )

  return (
    <div className="space-y-3">
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload PDF files"
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          handleFiles(e.dataTransfer.files)
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors sm:py-10",
          "hover:border-primary/60 hover:bg-primary/5 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
          dragging ? "border-primary bg-primary/10" : "border-border",
        )}
      >
        <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <UploadCloud className="size-6" />
        </div>
        <p className="text-sm font-medium sm:text-base">
          <span className="text-primary">Click to upload</span> or drag and drop PDFs
        </p>
        <p className="text-xs text-muted-foreground">PDF only · up to {MAX_MB} MB each · text-based PDFs</p>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) handleFiles(e.target.files)
            e.target.value = ""
          }}
        />
      </div>

      {uploads.length > 0 && (
        <ul className="space-y-2" aria-live="polite">
          {uploads.map((u) => (
            <li key={u.id} className="flex items-center gap-3 rounded-xl border bg-card px-3 py-2.5 text-sm">
              {u.state === "uploading" && <Loader2 className="size-4 shrink-0 animate-spin text-primary" />}
              {u.state === "done" && <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />}
              {u.state === "error" && <AlertCircle className="size-4 shrink-0 text-destructive" />}
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{u.name}</p>
                {u.state === "error" ? (
                  <p className="text-xs text-destructive">{u.error}</p>
                ) : (
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${u.progress}%` }} />
                  </div>
                )}
              </div>
              {u.state === "error" && (
                <button
                  className="text-xs text-muted-foreground underline"
                  onClick={() => setUploads((l) => l.filter((x) => x.id !== u.id))}
                >
                  Dismiss
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
