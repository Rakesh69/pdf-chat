"use client"

import { useRouter } from "next/navigation"
import { Layers, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { DocumentCard } from "@/components/documents/document-card"
import { UploadDropzone } from "@/components/documents/upload-dropzone"
import { useCreateChat, useDocuments } from "@/lib/hooks"

export default function DocumentsPage() {
  const router = useRouter()
  const { data: docs, isLoading, error } = useDocuments()
  const chatAll = useCreateChat((id) => router.push(`/chat/${id}`))
  const readyCount = docs?.filter((d) => d.status === "ready").length ?? 0

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Your documents</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Upload PDFs, then ask questions. Every answer links back to the page it came from.
          </p>
        </div>
        <Button
          variant="outline"
          disabled={readyCount < 2 || chatAll.isPending}
          onClick={() => chatAll.mutate(null)}
          className="h-9 self-start sm:self-auto"
        >
          {chatAll.isPending ? <Loader2 className="animate-spin" /> : <Layers />} Chat with all documents
        </Button>
      </div>

      <UploadDropzone />

      <section aria-label="Uploaded documents">
        {error && (
          <p className="rounded-xl bg-destructive/10 p-4 text-sm text-destructive">
            Could not load documents: {error.message}
          </p>
        )}
        {isLoading && (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-36 rounded-2xl" />
            ))}
          </div>
        )}
        {docs && docs.length === 0 && (
          <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
            No documents yet. Upload your first PDF above to get started.
          </div>
        )}
        {docs && docs.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {docs.map((d) => (
              <DocumentCard key={d.id} doc={d} />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
