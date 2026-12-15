"use client"

import { useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { chatsApi, documentsApi } from "./api"

export const qk = {
  documents: ["documents"] as const,
  chats: ["chats"] as const,
  chat: (id: string) => ["chat", id] as const,
}

export function useDocuments() {
  return useQuery({
    queryKey: qk.documents,
    queryFn: documentsApi.list,
    // poll while any document is still being processed
    refetchInterval: (q) => (q.state.data?.some((d) => d.status === "processing") ? 2000 : false),
  })
}

export function useChats() {
  return useQuery({ queryKey: qk.chats, queryFn: chatsApi.list })
}

export function useDeleteDocument() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: documentsApi.remove,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.documents })
      qc.invalidateQueries({ queryKey: qk.chats })
      toast.success("Document deleted")
    },
    onError: (e: Error) => toast.error(e.message),
  })
}

export function useCreateChat(onCreated: (id: string) => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (documentId: string | null) => chatsApi.create(documentId),
    onSuccess: (chat) => {
      qc.invalidateQueries({ queryKey: qk.chats })
      onCreated(chat.id)
    },
    onError: (e: Error) => toast.error(e.message),
  })
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false)
  useEffect(() => {
    const mql = window.matchMedia(query)
    const update = () => setMatches(mql.matches)
    update()
    mql.addEventListener("change", update)
    return () => mql.removeEventListener("change", update)
  }, [query])
  return matches
}
