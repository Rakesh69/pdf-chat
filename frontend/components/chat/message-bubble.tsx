"use client"

import { useMemo, useState } from "react"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import { AlertCircle, Check, Copy, FileText, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { Message, Source } from "@/lib/types"
import { cn } from "@/lib/utils"

interface Props {
  message: Message
  showFilename: boolean
  onOpenSource: (source: Source) => void
}

export function MessageBubble({ message, showFilename, onOpenSource }: Props) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[88%] rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap text-primary-foreground shadow-xs sm:max-w-[75%]">
          {message.content}
        </div>
      </div>
    )
  }
  return <AssistantMessage message={message} showFilename={showFilename} onOpenSource={onOpenSource} />
}

function AssistantMessage({ message, showFilename, onOpenSource }: Props) {
  const [copied, setCopied] = useState(false)
  const sources = useMemo(() => message.sources ?? [], [message.sources])

  // turn "[2]" into a link we render as a clickable citation chip
  const markdown = useMemo(
    () =>
      message.content.replace(/\[(\d+)\]/g, (match, n) =>
        sources.some((s) => s.index === Number(n)) ? `[${n}](#cite-${n})` : match,
      ),
    [message.content, sources],
  )

  // one chip per (document, page)
  const pageChips = useMemo(() => {
    const seen = new Map<string, Source>()
    for (const s of sources) {
      const key = `${s.document_id}:${s.page}`
      if (!seen.has(key)) seen.set(key, s)
    }
    return [...seen.values()]
  }, [sources])

  async function copy() {
    await navigator.clipboard.writeText(message.content)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="group flex gap-3">
      <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Sparkles className="size-4" />
      </div>
      <div className="min-w-0 flex-1 space-y-3">
        {message.error ? (
          <p className="flex items-start gap-2 rounded-xl bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" /> {message.content}
          </p>
        ) : (
          <div
            className={cn(
              "prose prose-sm max-w-none dark:prose-invert prose-p:my-2 prose-pre:overflow-x-auto prose-li:my-0.5 prose-headings:mt-4 prose-headings:mb-2",
              message.streaming && "stream-cursor",
            )}
          >
            {message.content ? (
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  a({ href, children }) {
                    if (href?.startsWith("#cite-")) {
                      const n = Number(href.slice(6))
                      const source = sources.find((s) => s.index === n)
                      return (
                        <button
                          type="button"
                          onClick={() => source && onOpenSource(source)}
                          title={source ? `${source.filename} · page ${source.page}` : undefined}
                          className="mx-0.5 inline-flex size-[1.15rem] -translate-y-px items-center justify-center rounded-full bg-primary/15 align-middle text-[11px] font-semibold text-primary no-underline transition-colors hover:bg-primary hover:text-primary-foreground"
                        >
                          {children}
                        </button>
                      )
                    }
                    return (
                      <a href={href} target="_blank" rel="noreferrer">
                        {children}
                      </a>
                    )
                  },
                  table: ({ children }) => (
                    <div className="overflow-x-auto">
                      <table>{children}</table>
                    </div>
                  ),
                }}
              >
                {markdown}
              </ReactMarkdown>
            ) : (
              message.streaming && <ThinkingDots />
            )}
          </div>
        )}

        {pageChips.length > 0 && !message.streaming && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Sources</p>
            <div className="flex flex-wrap gap-1.5">
              {pageChips.map((s) => (
                <button
                  key={`${s.document_id}:${s.page}`}
                  onClick={() => onOpenSource(s)}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-xs transition-colors hover:border-primary/60 hover:bg-primary/5"
                >
                  <FileText className="size-3 shrink-0 text-red-500" />
                  <span className="truncate">
                    {showFilename ? `${s.filename} · ` : ""}Page {s.page}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {!message.streaming && !message.error && message.content && (
          <Button
            variant="ghost"
            size="xs"
            onClick={copy}
            className="text-muted-foreground opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100"
          >
            {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
          </Button>
        )}
      </div>
    </div>
  )
}

function ThinkingDots() {
  return (
    <span className="inline-flex items-center gap-1 py-2" aria-label="Thinking">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="size-1.5 animate-bounce rounded-full bg-muted-foreground/60"
          style={{ animationDelay: `${i * 150}ms` }}
        />
      ))}
    </span>
  )
}
