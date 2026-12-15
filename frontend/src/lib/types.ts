export type DatabaseStatus = {
  connected: boolean
  name: string
  host: string
  port: number
  user: string
  dialect: string
  server_version: string | null
  read_only: boolean | null
  latency_ms: number | null
  error: string | null
}

export type OllamaModel = {
  name: string
  size: number | null
  parameter_size: string | null
  quantization: string | null
  family: string | null
  modified_at: string | null
}

export type OllamaStatus = {
  online: boolean
  host: string
  version: string | null
  model: string
  model_available: boolean
  models: OllamaModel[]
  error: string | null
}

export type Health = {
  status: 'ok' | 'degraded'
  workspace: string
  write_mode: boolean
  database: DatabaseStatus
  ollama: OllamaStatus
}

export type ColumnInfo = {
  name: string
  type: string
  nullable: boolean
  default: string | null
  is_primary_key: boolean
  references: { table: string; column: string } | null
  sample_values: string[] | null
}

export type TableInfo = {
  name: string
  kind: 'table' | 'view'
  comment: string | null
  row_count: number
  columns: ColumnInfo[]
  primary_key: string[]
  foreign_keys: { column: string; table: string; ref_column: string }[]
  referenced_by: { table: string; column: string }[]
}

export type Relationship = {
  from_table: string
  from_column: string
  to_table: string
  to_column: string
}

export type Schema = {
  database: string
  tables: TableInfo[]
  relationships: Relationship[]
  loaded_at: number
}

export type Validation = {
  valid: boolean
  statement_type: string | null
  tables: string[]
  errors: string[]
  warnings: string[]
  has_limit: boolean
}

export type ResultColumn = { name: string; type: 'number' | 'text' | 'date' | 'datetime' | 'time' | 'boolean' }

export type Cell = string | number | boolean | null | Cell[] | { [k: string]: Cell }

export type QueryError = {
  message: string
  kind: string
  detail?: string | null
  position?: number | null
  all?: string[]
}

export type ResultSet = {
  columns: ResultColumn[]
  rows: Cell[][]
  row_count: number
  truncated: boolean
  max_rows: number
  execution_ms: number
}

export type ExecuteResponse =
  | (ResultSet & {
      status: 'success'
      validation: Validation
      history_id: number | null
    })
  | {
      status: 'error' | 'blocked'
      error: QueryError
      validation: Validation
      history_id: number | null
    }

export type GenerateEvent =
  | { type: 'meta'; model: string; context_tables: string[] }
  | { type: 'token'; content: string }
  | {
      type: 'result'
      kind: 'sql' | 'message'
      sql: string | null
      message: string | null
      validation: Validation | null
      duration_ms: number
    }
  | { type: 'error'; kind: string; message: string }

export type Explanation = {
  summary: string
  steps: { clause: string; explanation: string }[]
  tips: string[]
  source: 'ai' | 'rules'
  duration_ms: number | null
  error: string | null
}

export type FixResponse = {
  ok: boolean
  sql: string
  validation: Validation
  changed: boolean
  duration_ms: number
}

export type HistoryItem = {
  id: number
  question: string | null
  sql: string
  status: 'success' | 'error' | 'blocked'
  source: 'ai' | 'manual' | 'history' | 'write'
  model: string | null
  row_count: number | null
  execution_ms: number | null
  error: string | null
  tables: string[]
  created_at: string
}

export type Analytics = {
  total_queries: number
  successful_queries: number
  failed_queries: number
  blocked_queries: number
  success_rate: number | null
  avg_execution_ms: number | null
  by_source: Record<string, number>
  daily: { date: string; success: number; error: number; blocked: number }[]
  top_tables: { table: string; count: number }[]
  ai: Record<string, { count: number; failed: number; avg_ms: number | null }>
  slowest_queries: { sql: string; execution_ms: number }[]
}

export type AppSettings = {
  ollama_model: string
  max_rows: number
  query_timeout_seconds: number
  ollama_host: string
  default_model: string
  read_only: boolean
  write_mode: boolean
  writer_configured: boolean
  workspace_name: string
  database: { name: string; host: string; port: number; user: string; dialect: string }
}

export type WriteStatement = {
  sql: string
  kind: string
  target: string | null
  danger: 'none' | 'low' | 'medium' | 'high'
  label: string
  affected_rows: number | null
}

export type WritePlan = {
  sql: string
  valid: boolean
  errors: string[]
  statements: WriteStatement[]
  confirm_text: string | null
  create_database: string | null
  drop_database: string | null
  drop_databases?: string[]
  read_only: boolean
  database: string
  double_check: boolean
}

export type WriteStatus = {
  configured: boolean
  executor: 'admin' | 'writer' | null
  password_set: boolean
  unlocked: boolean
  expires_at: number | null
  unlock_minutes: number
}

export type WriteResult = {
  status: 'success'
  database: string
  switched_to: string | null
  results: { kind: string; target: string | null; rowcount: number | null }[]
  execution_ms: number
  view?: WriteView | null
}

export type WriteView = {
  title: string
  kind: 'table' | 'list'
  sql: string
  fixed: boolean
  tables: string[]
  columns: ResultColumn[]
  rows: Cell[][]
  row_count: number
  truncated: boolean
  execution_ms: number
  total_rows: number
}

export type Databases = {
  active: string
  default: string
  databases: string[]
  details: { name: string; size: number | null; accessible: boolean }[]
  write_mode: boolean
  writer_configured: boolean
}
