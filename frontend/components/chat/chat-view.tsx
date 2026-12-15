"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { FileText, Layers, MessageSquareText } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { Composer } from "@/components/chat/composer"
import { MessageBubble } from "@/components/chat/message-bubble"
import { PdfViewer } from "@/components/chat/pdf-viewer"
import { chatsApi } from "@/lib/api"
import { qk, useMediaQuery } from "@/lib/hooks"
import { readSSE } from "@/lib/sse"
import type { ChatDetail, Message, Source } from "@/lib/types"

export function ChatView({ chatId }: { chatId: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: qk.chat(chatId),
    queryFn: () => chatsApi.get(chatId),
    gcTime: 0, // always load fresh history when (re)opening a chat
  })

  if (isLoading) {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-4 p-6">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-24 w-3/4 rounded-2xl" />
      </div>
    )
  }
  if (error || !data) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
        <p className="font-medium">Chat not found</p>
        <p className="text-sm text-muted-foreground">{error?.message ?? "It may have been deleted."}</p>
      </div>
    )
  }
  return <ChatSession key={data.id} chat={data} />
}

const SUGGESTIONS_SINGLE = ["Summarize this document", "What are the key takeaways?", "List the important dates, names and numbers"]
const SUGGESTIONS_ALL = ["Summarize each document in two sentences", "What topics do these documents have in common?"]

function ChatSession({ chat }: { chat: ChatDetail }) {
  const qc = useQueryClient()
  const [messages, setMessages] = useState<Message[]>(chat.messages)
  const [title, setTitle] = useState(chat.title)
  const [streaming, setStreaming] = useState(false)
  const [activeSource, setActiveSource] = useState<Source | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)
  const isDesktop = useMediaQuery("(min-width: 1024px)")

  useEffect(() => () => abortRef.current?.abort(), [])

  // auto-scroll while streaming unless the user scrolled up to read
  useEffect(() => {
    const el = scrollRef.current
    if (el && stickToBottom.current) el.scrollTo({ top: el.scrollHeight })
  }, [messages])

  const onScroll = () => {
    const el = scrollRef.current
    if (el) stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120
  }

  const send = useCallback(
    async (text: string) => {
      const now = new Date().toISOString()
      const stamp = Date.now()
      const asstId = `local-a-${stamp}`
      stickToBottom.current = true
      setMessages((m) => [
        ...m,
        { id: `local-u-${stamp}`, role: "user", content: text, sources: null, created_at: now },
        { id: asstId, role: "assistant", content: "", sources: [], created_at: now, streaming: true },
      ])
      setStreaming(true)

      const ctrl = new AbortController()
      abortRef.current = ctrl
      const update = (fn: (m: Message) => Message) =>
        setMessages((ms) => ms.map((m) => (m.id === asstId ? fn(m) : m)))

      try {
        const res = await fetch(`/api/backend/chats/${chat.id}/messages`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ question: text }),
          signal: ctrl.signal,
        })
        if (!res.ok || !res.body) {
          let detail = `Request failed (${res.status})`
          try {
            detail = (await res.json()).detail ?? detail
          } catch {
            /* not json */
          }
          throw new Error(detail)
        }
        for await (const ev of readSSE(res.body)) {
          const d = ev.data as Record<string, unknown>
          if (ev.event === "sources") {
            update((m) => ({ ...m, sources: d.sources as Source[] }))
          } else if (ev.event === "token") {
            update((m) => ({ ...m, content: m.content + (d.text as string) }))
          } else if (ev.event === "done") {
            update((m) => ({ ...m, sources: d.sources as Source[], streaming: false }))
            if (typeof d.title === "string") setTitle(d.title)
            qc.invalidateQueries({ queryKey: qk.chats })
          } else if (ev.event === "error") {
            update((m) => ({ ...m, content: m.content || (d.message as string), error: !m.content, streaming: false }))
          }
        }
      } catch (e) {
        if ((e as Error).name !== "AbortError") {
          const message = e instanceof Error ? e.message : "Something went wrong."
          toast.error(message)
          update((m) => ({ ...m, content: m.content || message, error: !m.content }))
        }
      } finally {
        update((m) => ({ ...m, streaming: false }))
        setStreaming(false)
        abortRef.current = null
        qc.invalidateQueries({ queryKey: qk.chats })
      }
    },
    [chat.id, qc],
  )

  const showFilename = chat.document_id === null
  const suggestions = chat.document_id ? SUGGESTIONS_SINGLE : SUGGESTIONS_ALL

  const viewer = activeSource && <PdfViewer source={activeSource} onClose={() => setActiveSource(null)} />

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center gap-2 border-b px-4 py-2.5">
          <h1 className="min-w-0 flex-1 truncate text-sm font-semibold sm:text-base">{title}</h1>
          <Badge variant="secondary" className="max-w-[45%] shrink-0 gap-1">
            {chat.document_id ? <FileText /> : <Layers />}
            <span className="truncate">{chat.document_name ?? "All documents"}</span>
          </Badge>
        </header>

        <div ref={scrollRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6">
            {messages.length === 0 && (
              <div className="flex flex-col items-center gap-4 py-10 text-center sm:py-16">
                <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <MessageSquareText className="size-7" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold">Ask anything about {chat.document_name ?? "your documents"}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">Answers include page references you can click.</p>
                </div>
                <div className="flex w-full max-w-md flex-col gap-2">
                  {suggestions.map((s) => (
                    <button
                      key={s}
                      onClick={() => send(s)}
                      className="rounded-xl border bg-card px-4 py-2.5 text-left text-sm transition-colors hover:border-primary/60 hover:bg-primary/5"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m) => (
              <MessageBubble key={m.id} message={m} showFilename={showFilename} onOpenSource={setActiveSource} />
            ))}
          </div>
        </div>

        <Composer streaming={streaming} onSend={send} onStop={() => abortRef.current?.abort()} />
      </div>

      {/* Desktop: inline PDF panel. Mobile/tablet: bottom sheet. */}
      {isDesktop && activeSource && (
        <aside className="hidden w-[42%] max-w-2xl min-w-96 shrink-0 border-l lg:block">{viewer}</aside>
      )}
      {!isDesktop && (
        <Sheet open={!!activeSource} onOpenChange={(o) => !o && setActiveSource(null)}>
          <SheetContent side="bottom" showCloseButton={false} className="gap-0 rounded-t-2xl p-0 data-[side=bottom]:h-[88dvh]">
            <SheetTitle className="sr-only">Source document</SheetTitle>
            <SheetDescription className="sr-only">The cited PDF page</SheetDescription>
            {viewer}
          </SheetContent>
        </Sheet>
      )}
    </div>
  )
}
