import clsx from 'clsx'
import { Braces, ChevronRight, Copy, Eraser, KeyRound, Link2, Play, Search, TableProperties } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { format as formatSql } from 'sql-formatter'
import { ResultsPanel } from '../components/results/ResultsPanel'
import { SqlEditor } from '../components/SqlEditor'
import { Button, Card, CardHeader, Skeleton } from '../components/ui'
import { ValidationNotice } from '../components/ValidationNotice'
import { useApp } from '../context/AppContext'
import { useToast } from '../context/ToastContext'
import { useRunner } from '../hooks/useRunner'
import { api } from '../lib/api'
import type { Validation } from '../lib/types'

const DEMO = `SELECT c.first_name || ' ' || c.last_name AS customer_name,
       c.city,
       COUNT(o.order_id) AS orders,
       ROUND(SUM(o.total_amount)::numeric, 2) AS total_spent
FROM customers c
JOIN orders o ON o.customer_id = c.customer_id
WHERE o.status = 'delivered'
GROUP BY c.customer_id, c.first_name, c.last_name, c.city
ORDER BY total_spent DESC
LIMIT 10`

const memory: Record<string, string> = {}

function starter(schema: { database: string; tables: { name: string }[] } | null) {
  if (!schema) return ''
  const names = schema.tables.map((t) => t.name)
  if (names.includes('customers') && names.includes('orders')) return DEMO
  return names.length ? `SELECT *\nFROM ${names[0]}\nLIMIT 50` : '-- This database has no tables yet'
}

export default function SqlEditorPage() {
  const { schema, schemaLoading } = useApp()
  const toast = useToast()
  const location = useLocation()
  const navigate = useNavigate()
  const dbName = schema?.database ?? ''
  const [sql, setSql] = useState(() => memory[dbName] ?? starter(schema))
  const [editorDb, setEditorDb] = useState(dbName)
  const insertRef = useRef<((text: string) => void) | null>(null)
  const insert = (text: string) => (insertRef.current ? insertRef.current(text) : setSql((s) => `${s}${s && !/\s$/.test(s) ? ' ' : ''}${text}`))

  if (schema && editorDb !== dbName) {
    setEditorDb(dbName)
    setSql(memory[dbName] ?? starter(schema))
  }
  const [validation, setValidation] = useState<Validation | null>(null)
  const [checking, setChecking] = useState(false)
  const [filter, setFilter] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const { run, fix, execute, requestFix, dismissFix } = useRunner()

  useEffect(() => {
    if (dbName) memory[dbName] = sql
  }, [sql, dbName])

  const handledNav = useRef<string | null>(null)
  useEffect(() => {
    const st = location.state as { sql?: string; run?: boolean } | null
    if (st?.sql && handledNav.current !== location.key) {
      handledNav.current = location.key
      setSql(st.sql)
      navigate(location.pathname, { replace: true, state: null })
      if (st.run) execute(st.sql, null, 'history')
    }
  }, [location.state])

  useEffect(() => {
    if (!sql.trim()) {
      setValidation(null)
      return
    }
    const ctrl = new AbortController()
    const t = setTimeout(async () => {
      setChecking(true)
      try {
        setValidation(await api.validate(sql, ctrl.signal))
      } catch {
        return
      } finally {
        setChecking(false)
      }
    }, 400)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
  }, [sql])

  const tables = useMemo(
    () => (schema?.tables ?? []).filter((t) => !filter || t.name.includes(filter.toLowerCase()) || t.columns.some((c) => c.name.includes(filter.toLowerCase()))),
    [schema, filter],
  )

  const run_ = (s = sql) => s.trim() && execute(s.trim(), null, 'manual')
  const errorInfo = run.phase === 'done' && run.response.status === 'error' ? run.response.error : null

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight">SQL Editor</h1>
        <p className="mt-1 text-[13px] text-muted">Write PostgreSQL by hand with autocomplete for your tables and columns. Every query is checked before it runs.</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[250px_minmax(0,1fr)]">
        <Card className="flex max-h-[520px] flex-col overflow-hidden">
          <div className="border-b border-line p-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-subtle" />
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter tables or columns"
                className="focus-ring h-8 w-full rounded-lg border border-line bg-panel-2 pr-2 pl-8 text-xs placeholder:text-subtle"
              />
            </div>
          </div>
          <div className="scroll-thin flex-1 overflow-y-auto p-1.5">
            {schemaLoading && !schema && Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="m-1 h-7" />)}
            {tables.map((t) => (
              <div key={t.name}>
                <button
                  onClick={() => setOpen(open === t.name ? null : t.name)}
                  onDoubleClick={() => insert(t.name)}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12.5px] transition hover:bg-panel-2"
                  title="Click to expand, double click to insert"
                >
                  <ChevronRight className={clsx('size-3 text-subtle transition', open === t.name && 'rotate-90')} />
                  <TableProperties className="size-3.5 text-accent" />
                  <span className="truncate font-mono">{t.name}</span>
                  <span className="ml-auto text-[10.5px] text-subtle tabular-nums">{t.row_count.toLocaleString('en-IN')}</span>
                </button>
                {open === t.name && (
                  <div className="mb-1 ml-5 border-l border-line pl-2">
                    {t.columns.map((c) => (
                      <button
                        key={c.name}
                        onClick={() => insert(c.name)}
                        className="flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left font-mono text-[11.5px] text-muted transition hover:bg-panel-2 hover:text-fg"
                        title={`Insert ${c.name}`}
                      >
                        {c.is_primary_key ? <KeyRound className="size-3 text-warn" /> : c.references ? <Link2 className="size-3 text-electric" /> : <span className="size-3" />}
                        <span className="truncate">{c.name}</span>
                        <span className="ml-auto text-[10px] text-subtle">{c.type}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>

        <Card className="min-w-0 overflow-hidden">
          <CardHeader
            icon={Braces}
            title="query.sql"
            subtitle="Ctrl + Space for suggestions · Ctrl + Enter to run"
            actions={
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={Braces}
                  disabled={!sql.trim()}
                  onClick={() => {
                    try {
                      setSql(formatSql(sql, { language: 'postgresql', keywordCase: 'upper', tabWidth: 2 }))
                    } catch {
                      toast('error', 'Could not format this SQL')
                    }
                  }}
                >
                  Format
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={Copy}
                  disabled={!sql.trim()}
                  onClick={() => navigator.clipboard.writeText(sql).then(() => toast('success', 'SQL copied to clipboard'), () => toast('error', 'Could not copy'))}
                >
                  Copy
                </Button>
                <Button size="sm" variant="ghost" icon={Eraser} disabled={!sql} onClick={() => setSql('')}>
                  Clear
                </Button>
                <Button size="sm" variant="primary" icon={Play} onClick={() => run_()} loading={run.phase === 'running'} disabled={!sql.trim() || validation?.valid === false} kbd="Ctrl ↵">
                  Execute
                </Button>
              </>
            }
          />
          <SqlEditor value={sql} onChange={setSql} onRun={() => run_()} onReady={(fn) => (insertRef.current = fn)} height={390} errorPosition={errorInfo?.position} errorMessage={errorInfo?.message} placeholder="-- Write a SELECT query" />
          <ValidationNotice validation={validation} checking={checking} />
        </Card>
      </div>

      <ResultsPanel
        run={run}
        fix={fix}
        onFix={() => requestFix(null)}
        onDismissFix={dismissFix}
        onApplyFix={(fixed, now) => {
          setSql(fixed)
          dismissFix()
          if (now) run_(fixed)
        }}
        exportName="sql_editor_results"
        emptyHint="Press Execute or Ctrl + Enter to run the query."
      />
    </div>
  )
}
