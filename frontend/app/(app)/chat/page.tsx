"use client"

import { useRouter } from "next/navigation"
import Link from "next/link"
import { FileText, Layers, Loader2 } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useCreateChat, useDocuments } from "@/lib/hooks"
import { formatBytes } from "@/lib/format"
import { cn } from "@/lib/utils"

export default function NewChatPage() {
  const router = useRouter()
  const { data: docs, isLoading } = useDocuments()
  const create = useCreateChat((id) => router.push(`/chat/${id}`))
  const ready = docs?.filter((d) => d.status === "ready") ?? []

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 px-4 py-8 sm:px-6 sm:py-12">
      <div className="text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Start a new chat</h1>
        <p className="mt-1 text-sm text-muted-foreground">Choose what you want to ask questions about.</p>
      </div>

      {isLoading && <Skeleton className="h-40 rounded-2xl" />}

      {!isLoading && ready.length === 0 && (
        <div className="rounded-2xl border border-dashed p-8 text-center">
          <p className="text-sm text-muted-foreground">You need at least one processed PDF to start chatting.</p>
          <Link href="/" className={cn(buttonVariants(), "mt-4")}>
            Upload a PDF
          </Link>
        </div>
      )}

      <ul className="space-y-2">
        {ready.length > 1 && (
          <li>
            <button
              disabled={create.isPending}
              onClick={() => create.mutate(null)}
              className="flex w-full items-center gap-3 rounded-xl border bg-card p-3 text-left transition-colors hover:border-primary/60 hover:bg-primary/5 disabled:opacity-60"
            >
              <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Layers className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">All documents</span>
                <span className="block text-xs text-muted-foreground">Search across all {ready.length} PDFs</span>
              </span>
              {create.isPending && create.variables === null && <Loader2 className="size-4 animate-spin" />}
            </button>
          </li>
        )}
        {ready.map((d) => (
          <li key={d.id}>
            <button
              disabled={create.isPending}
              onClick={() => create.mutate(d.id)}
              className="flex w-full items-center gap-3 rounded-xl border bg-card p-3 text-left transition-colors hover:border-primary/60 hover:bg-primary/5 disabled:opacity-60"
            >
              <span className="flex size-10 items-center justify-center rounded-lg bg-red-500/10 text-red-500">
                <FileText className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{d.filename}</span>
                <span className="block text-xs text-muted-foreground">
                  {d.page_count} pages · {formatBytes(d.size_bytes)}
                </span>
              </span>
              {create.isPending && create.variables === d.id && <Loader2 className="size-4 animate-spin" />}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
