import type { ChatResult } from '../context/ChatContext'
import type {
  Analytics,
  AppSettings,
  ExecuteResponse,
  Explanation,
  FixResponse,
  GenerateEvent,
  Health,
  HistoryItem,
  ResultSet,
  Databases,
  WritePlan,
  WriteStatus,
  WriteResult,
  Schema,
  TableInfo,
  Validation,
} from './types'

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

let writeToken: string | null = null
try {
  writeToken = sessionStorage.getItem('qm-write-token')
} catch {
  writeToken = null
}

export function setWriteToken(token: string | null) {
  writeToken = token
  try {
    if (token) sessionStorage.setItem('qm-write-token', token)
    else sessionStorage.removeItem('qm-write-token')
  } catch {
    return
  }
}

export function getWriteToken() {
  return writeToken
}

function headers(json: boolean, extra?: HeadersInit): Record<string, string> {
  const h: Record<string, string> = { ...(extra as Record<string, string>) }
  if (json) h['Content-Type'] = 'application/json'
  if (writeToken) h['X-Write-Token'] = writeToken
  return h
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, { ...init, headers: headers(!!init?.body, init?.headers) })
  } catch {
    throw new ApiError('Cannot reach the QueryMind backend. Is the FastAPI server running on port 8000?', 0)
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new ApiError(typeof data.detail === 'string' ? data.detail : `Request failed (${res.status})`, res.status)
  }
  return data as T
}

const post = <T>(path: string, body: unknown, signal?: AbortSignal) =>
  request<T>(path, { method: 'POST', body: JSON.stringify(body), signal })

export const api = {
  health: () => request<Health>('/health'),
  schema: (refresh = false) => request<Schema>(`/schema${refresh ? '?refresh=true' : ''}`),
  table: (name: string) => request<TableInfo>(`/schema/tables/${encodeURIComponent(name)}`),
  preview: (name: string, limit = 20) =>
    request<ResultSet>(`/schema/tables/${encodeURIComponent(name)}/preview?limit=${limit}`),
  validate: (sql: string, signal?: AbortSignal) => post<Validation>('/query/validate', { sql }, signal),
  execute: (sql: string, question: string | null, source: 'ai' | 'manual' | 'history') =>
    post<ExecuteResponse>('/query/execute', { sql, question, source }),
  explain: (sql: string, question: string | null, signal?: AbortSignal) =>
    post<Explanation>('/ai/explain', { sql, question }, signal),
  fix: (sql: string, error: string, question: string | null) => post<FixResponse>('/ai/fix', { sql, error, question }),
  history: (params: { search?: string; status?: string; limit?: number; offset?: number }) => {
    const q = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => v !== undefined && v !== '' && q.set(k, String(v)))
    return request<{ total: number; items: HistoryItem[] }>(`/history?${q}`)
  },
  deleteHistory: (id: number) => request<{ deleted: number }>(`/history/${id}`, { method: 'DELETE' }),
  clearHistory: () => request<{ deleted: number }>('/history', { method: 'DELETE' }),
  analytics: (days = 14) => request<Analytics>(`/analytics/summary?days=${days}`),
  settings: () => request<AppSettings>('/settings'),
  writeExecute: (sql: string, confirmText: string | null, question: string | null) =>
    post<WriteResult>('/write/execute', { sql, confirm_text: confirmText, question }),
  databases: () => request<Databases>('/databases'),
  switchDatabase: (name: string) => request<{ active: string; tables: number }>('/databases/active', { method: 'PUT', body: JSON.stringify({ name }) }),
  writeStatus: () => request<WriteStatus>('/write/status'),
  writeUnlock: (password: string) => post<WriteStatus & { token: string }>('/write/unlock', { password }),
  writeLock: () => post<WriteStatus>('/write/lock', {}),
  writePassword: (password: string, current: string | null) => post<{ password_set: boolean }>('/write/password', { password, current }),
  createDatabase: (name: string) => post<WriteResult>('/databases', { name }),
  saveSettings: (values: Partial<Pick<AppSettings, 'ollama_model' | 'max_rows' | 'query_timeout_seconds' | 'write_mode'>>) =>
    request<AppSettings>('/settings', { method: 'PUT', body: JSON.stringify(values) }),
}

export async function streamGenerate(
  question: string,
  onEvent: (e: GenerateEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  let res: Response
  try {
    res = await fetch('/api/ai/generate/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question }),
      signal,
    })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new ApiError('Cannot reach the QueryMind backend. Is the FastAPI server running on port 8000?', 0)
  }
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}))
    throw new ApiError(typeof data.detail === 'string' ? data.detail : `Request failed (${res.status})`, res.status)
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let nl = buffer.indexOf('\n')
    while (nl >= 0) {
      const line = buffer.slice(0, nl).trim()
      buffer = buffer.slice(nl + 1)
      if (line) onEvent(JSON.parse(line) as GenerateEvent)
      nl = buffer.indexOf('\n')
    }
  }
  if (buffer.trim()) onEvent(JSON.parse(buffer.trim()) as GenerateEvent)
}

export type ChatEvent =
  | { type: 'meta'; model: string; language: string; context_tables: string[]; intent?: string; database?: string }
  | { type: 'status'; stage: string }
  | { type: 'text'; content: string }
  | { type: 'sql_token'; content: string }
  | ({ type: 'result' } & ChatResult)
  | ({ type: 'confirm' } & WritePlan)
  | { type: 'done'; kind: 'reply' | 'data' | 'confirm' | 'ask' | 'need_unlock'; duration_ms: number; blocked?: boolean; sql?: string; error?: string }
  | { type: 'error'; kind: string; message: string; sql?: string }
  | { type: 'set_language'; language: string }
  | { type: 'database'; database: string }
  | { type: 'need_unlock' }

export async function streamChat(
  message: string,
  history: { role: 'user' | 'assistant'; content: string; sql?: string | null }[],
  language: string,
  onEvent: (e: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  let res: Response
  try {
    res = await fetch('/api/chat/stream', {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify({ message, history, language }),
      signal,
    })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new ApiError('Cannot reach the QueryMind backend. Is the FastAPI server running on port 8000?', 0)
  }
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}))
    throw new ApiError(typeof data.detail === 'string' ? data.detail : `Request failed (${res.status})`, res.status)
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let nl = buffer.indexOf('\n')
    while (nl >= 0) {
      const line = buffer.slice(0, nl).trim()
      buffer = buffer.slice(nl + 1)
      if (line) onEvent(JSON.parse(line) as ChatEvent)
      nl = buffer.indexOf('\n')
    }
  }
  if (buffer.trim()) onEvent(JSON.parse(buffer.trim()) as ChatEvent)
}
