"use client"

import { useState } from "react"
import { ChevronDown, ExternalLink, FileText, X } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { documentsApi } from "@/lib/api"
import type { Source } from "@/lib/types"
import { cn } from "@/lib/utils"

/** Shows the cited passage and the original PDF opened on the cited page. */
export function PdfViewer({ source, onClose }: { source: Source; onClose: () => void }) {
  const [showSnippet, setShowSnippet] = useState(true)
  const url = documentsApi.fileUrl(source.document_id, source.page)

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className="flex items-center gap-2 border-b px-3 py-2.5">
        <FileText className="size-4 shrink-0 text-red-500" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{source.filename}</p>
          <p className="text-xs text-muted-foreground">Page {source.page}</p>
        </div>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          aria-label="Open in new tab"
          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
        >
          <ExternalLink />
        </a>
        <Button variant="ghost" size="icon-sm" aria-label="Close viewer" onClick={onClose}>
          <X />
        </Button>
      </div>

      <div className="border-b bg-primary/5">
        <button
          onClick={() => setShowSnippet((s) => !s)}
          className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-primary"
        >
          Cited passage
          <ChevronDown className={cn("size-4 transition-transform", showSnippet && "rotate-180")} />
        </button>
        {showSnippet && (
          <p className="max-h-32 overflow-y-auto px-3 pb-3 text-xs leading-relaxed whitespace-pre-wrap text-foreground/80">
            {source.snippet}
          </p>
        )}
      </div>

      {/* key forces the embedded viewer to jump when the cited page changes */}
      <iframe
        key={`${source.document_id}-${source.page}`}
        src={url}
        title={`${source.filename} page ${source.page}`}
        className="min-h-0 w-full flex-1 bg-muted"
      />
    </div>
  )
}
