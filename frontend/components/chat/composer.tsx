"use client"

import { useRef, useState } from "react"
import { ArrowUp, Square } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"

interface Props {
  streaming: boolean
  onSend: (text: string) => void
  onStop: () => void
}

export function Composer({ streaming, onSend, onStop }: Props) {
  const [value, setValue] = useState("")
  const ref = useRef<HTMLTextAreaElement>(null)

  function submit() {
    const text = value.trim()
    if (!text || streaming) return
    onSend(text)
    setValue("")
    ref.current?.focus()
  }

  return (
    <div className="border-t bg-background px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4">
      <div className="mx-auto flex w-full max-w-3xl items-end gap-2 rounded-2xl border bg-card p-2 shadow-xs focus-within:ring-3 focus-within:ring-ring/30">
        <Textarea
          ref={ref}
          value={value}
          rows={1}
          maxLength={4000}
          placeholder="Ask a question about your document…"
          aria-label="Your question"
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              submit()
            }
          }}
          className="max-h-40 min-h-9 resize-none border-0 bg-transparent px-2 py-2 text-base shadow-none focus-visible:ring-0 sm:text-sm dark:bg-transparent"
        />
        {streaming ? (
          <Button size="icon" variant="secondary" aria-label="Stop generating" onClick={onStop} className="size-9 rounded-xl">
            <Square className="fill-current" />
          </Button>
        ) : (
          <Button
            size="icon"
            aria-label="Send message"
            disabled={!value.trim()}
            onClick={submit}
            className="size-9 rounded-xl"
          >
            <ArrowUp />
          </Button>
        )}
      </div>
      <p className="mx-auto mt-2 hidden max-w-3xl text-center text-[11px] text-muted-foreground sm:block">
        Enter to send · Shift+Enter for a new line · AI can make mistakes — check the cited pages.
      </p>
    </div>
  )
}
