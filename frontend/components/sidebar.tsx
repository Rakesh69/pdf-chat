"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { signOut, useSession } from "next-auth/react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { FileText, LogOut, MessageSquare, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Logo } from "@/components/logo"
import { ThemeToggle } from "@/components/theme-toggle"
import { chatsApi } from "@/lib/api"
import { qk, useChats } from "@/lib/hooks"
import type { Chat } from "@/lib/types"
import { cn } from "@/lib/utils"

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname()
  const router = useRouter()
  const qc = useQueryClient()
  const { data: session } = useSession()
  const { data: chats, isLoading } = useChats()
  const [renaming, setRenaming] = useState<Chat | null>(null)
  const [title, setTitle] = useState("")

  const rename = useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) => chatsApi.rename(id, title),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.chats })
      setRenaming(null)
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const remove = useMutation({
    mutationFn: chatsApi.remove,
    onSuccess: (_, id) => {
      qc.invalidateQueries({ queryKey: qk.chats })
      toast.success("Chat deleted")
      if (pathname === `/chat/${id}`) router.push("/")
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const name = session?.user?.name || session?.user?.email || "Account"

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex items-center justify-between px-4 pt-4 pb-3">
        <Link href="/" onClick={onNavigate}>
          <Logo />
        </Link>
        <ThemeToggle />
      </div>

      <div className="space-y-1 px-3">
        <Link
          href="/chat"
          onClick={onNavigate}
          className={cn(buttonVariants(), "h-9 w-full justify-start gap-2")}
        >
          <Plus className="size-4" /> New chat
        </Link>
        <Link
          href="/"
          onClick={onNavigate}
          aria-current={pathname === "/" ? "page" : undefined}
          className={cn(
            buttonVariants({ variant: pathname === "/" ? "secondary" : "ghost" }),
            "h-9 w-full justify-start gap-2",
          )}
        >
          <FileText className="size-4" /> Documents
        </Link>
      </div>

      <div className="mt-4 px-4 text-xs font-medium tracking-wide text-muted-foreground uppercase">Recent chats</div>
      <nav className="mt-1 min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-2" aria-label="Chat history">
        {isLoading &&
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="mx-1 my-1.5 h-8 rounded-lg" />)}
        {!isLoading && chats?.length === 0 && (
          <p className="px-2 py-3 text-sm text-muted-foreground">No chats yet. Start one from a document.</p>
        )}
        {chats?.map((chat) => {
          const active = pathname === `/chat/${chat.id}`
          return (
            <div
              key={chat.id}
              className={cn(
                "group flex items-center rounded-lg pr-1 transition-colors hover:bg-muted",
                active && "bg-muted",
              )}
            >
              <Link
                href={`/chat/${chat.id}`}
                onClick={onNavigate}
                className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-sm"
              >
                <MessageSquare className="size-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{chat.title}</span>
              </Link>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Chat options"
                      className="shrink-0 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 data-popup-open:opacity-100"
                    />
                  }
                >
                  <MoreHorizontal className="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-40">
                  <DropdownMenuItem
                    onClick={() => {
                      setRenaming(chat)
                      setTitle(chat.title)
                    }}
                  >
                    <Pencil className="size-4" /> Rename
                  </DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onClick={() => remove.mutate(chat.id)}>
                    <Trash2 className="size-4" /> Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )
        })}
      </nav>

      <div className="flex items-center gap-2 border-t p-3">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold text-primary">
          {name.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{name}</p>
          {session?.user?.email && session.user.name && (
            <p className="truncate text-xs text-muted-foreground">{session.user.email}</p>
          )}
        </div>
        <Button variant="ghost" size="icon" aria-label="Sign out" onClick={() => signOut({ callbackUrl: "/login" })}>
          <LogOut className="size-4" />
        </Button>
      </div>

      <Dialog open={!!renaming} onOpenChange={(o) => !o && setRenaming(null)}>
        <DialogContent>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (renaming && title.trim()) rename.mutate({ id: renaming.id, title: title.trim() })
            }}
            className="grid gap-4"
          >
            <DialogHeader>
              <DialogTitle>Rename chat</DialogTitle>
              <DialogDescription>Give this conversation a name you will recognise later.</DialogDescription>
            </DialogHeader>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRenaming(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!title.trim() || rename.isPending}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
