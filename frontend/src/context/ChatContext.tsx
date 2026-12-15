import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Cell, ResultColumn, WritePlan, WriteResult } from '../lib/types'

export type ChatResult = {
  sql: string
  fixed: boolean
  tables: string[]
  columns: ResultColumn[]
  rows: Cell[][]
  row_count: number
  truncated: boolean
  execution_ms: number
}

export type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  result?: ChatResult | null
  sql?: string | null
  stage?: string | null
  error?: { kind: string; message: string } | null
  pending?: boolean
  durationMs?: number
  language?: string
  confirm?: WritePlan | null
  needUnlock?: boolean
  intent?: string
  kind?: string
  write?: { state: 'pending' | 'running' | 'done' | 'cancelled' | 'failed'; result?: WriteResult; error?: string } | null
}

export type Conversation = {
  id: string
  title: string
  messages: ChatMessage[]
  updatedAt: number
}

type Ctx = {
  conversations: Conversation[]
  activeId: string | null
  active: Conversation | null
  newChat: () => void
  select: (id: string) => void
  remove: (id: string) => void
  upsert: (id: string, update: (c: Conversation) => Conversation) => void
  create: (first: ChatMessage[]) => string
}

const KEY = 'qm-chats-v1'
const ChatContext = createContext<Ctx | null>(null)

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36)

function load(): Conversation[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]') as Conversation[]
    return raw.map((c) => ({
      ...c,
      messages: c.messages.map((m) => ({ ...m, pending: false, stage: null, write: m.write?.state === 'running' ? { state: 'pending' } : m.write })),
    }))
  } catch {
    return []
  }
}

function save(list: Conversation[]) {
  const trimmed = list.slice(0, 25).map((c) => ({
    ...c,
    messages: c.messages.map((m) => (m.result ? { ...m, result: { ...m.result, rows: m.result.rows.slice(0, 100) } } : m)),
  }))
  try {
    localStorage.setItem(KEY, JSON.stringify(trimmed))
  } catch {
    try {
      localStorage.setItem(KEY, JSON.stringify(trimmed.slice(0, 5)))
    } catch {
      return
    }
  }
}

export function ChatProvider({ children }: { children: ReactNode }) {
  const [conversations, setConversations] = useState<Conversation[]>(load)
  const [activeId, setActiveId] = useState<string | null>(null)

  useEffect(() => {
    const t = setTimeout(() => save(conversations), 400)
    return () => clearTimeout(t)
  }, [conversations])

  const upsert = useCallback((id: string, update: (c: Conversation) => Conversation) => {
    setConversations((list) => {
      const i = list.findIndex((c) => c.id === id)
      if (i < 0) return list
      const next = { ...update(list[i]!), updatedAt: Date.now() }
      return [next, ...list.slice(0, i), ...list.slice(i + 1)]
    })
  }, [])

  const create = useCallback((first: ChatMessage[]) => {
    const id = uid()
    const title = (first.find((m) => m.role === 'user')?.content ?? 'New chat').slice(0, 60)
    setConversations((list) => [{ id, title, messages: first, updatedAt: Date.now() }, ...list])
    setActiveId(id)
    return id
  }, [])

  const remove = useCallback((id: string) => {
    setConversations((list) => list.filter((c) => c.id !== id))
    setActiveId((a) => (a === id ? null : a))
  }, [])

  const value = useMemo(
    () => ({
      conversations,
      activeId,
      active: conversations.find((c) => c.id === activeId) ?? null,
      newChat: () => setActiveId(null),
      select: setActiveId,
      remove,
      upsert,
      create,
    }),
    [conversations, activeId, remove, upsert, create],
  )

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>
}

export function useChats() {
  const ctx = useContext(ChatContext)
  if (!ctx) throw new Error('useChats must be used inside ChatProvider')
  return ctx
}
