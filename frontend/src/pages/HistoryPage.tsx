import clsx from 'clsx'
import { AnimatePresence, motion } from 'framer-motion'
import { Bot, ChevronLeft, ChevronRight, Clock, Copy, History, PencilLine, Play, Rows3, Search, SquarePen, Trash2, User } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Badge, Button, Card, EmptyState, PageHeader, Segmented, Skeleton } from '../components/ui'
import { useToast } from '../context/ToastContext'
import { api } from '../lib/api'
import { formatMs, timeAgo } from '../lib/format'
import type { HistoryItem } from '../lib/types'

const PAGE = 15

export default function HistoryPage() {
  const toast = useToast()
  const navigate = useNavigate()
  const [items, setItems] = useState<HistoryItem[] | null>(null)
  const [total, setTotal] = useState(0)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<'all' | 'success' | 'error' | 'blocked'>('all')
  const [page, setPage] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await api.history({ search, status: status === 'all' ? undefined : status, limit: PAGE, offset: page * PAGE })
      setItems(res.items)
      setTotal(res.total)
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [search, status, page])

  useEffect(() => {
    const t = setTimeout(load, search ? 250 : 0)
    return () => clearTimeout(t)
  }, [load, search])

  const remove = async (id: number) => {
    setItems((list) => list?.filter((i) => i.id !== id) ?? null)
    setTotal((t) => t - 1)
    try {
      await api.deleteHistory(id)
    } catch (e) {
      toast('error', 'Could not delete', (e as Error).message)
      load()
    }
  }

  const clearAll = async () => {
    setConfirmClear(false)
    try {
      const r = await api.clearHistory()
      toast('success', 'History cleared', `${r.deleted} entries removed`)
      setPage(0)
      load()
    } catch (e) {
      toast('error', 'Could not clear history', (e as Error).message)
    }
  }

  const pages = Math.max(1, Math.ceil(total / PAGE))

  return (
    <div>
      <PageHeader
        title="Query History"
        description="Every query you ran, with its status, timing and row count. Re-run or open any of them in the editor."
        actions={
          confirmClear ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted">Delete all {total} entries?</span>
              <Button variant="danger" size="sm" onClick={clearAll}>
                Yes, clear
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmClear(false)}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button icon={Trash2} variant="ghost" disabled={!total} onClick={() => setConfirmClear(true)}>
              Clear all
            </Button>
          )
        }
      />

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-3">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-subtle" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(0)
              }}
              placeholder="Search questions or SQL"
              className="focus-ring h-8.5 w-full rounded-lg border border-line bg-panel-2 pr-3 pl-8 text-[13px] placeholder:text-subtle"
            />
          </div>
          <Segmented
            value={status}
            onChange={(v) => {
              setStatus(v)
              setPage(0)
            }}
            options={[
              { value: 'all', label: 'All' },
              { value: 'success', label: 'Success' },
              { value: 'error', label: 'Error' },
              { value: 'blocked', label: 'Blocked' },
            ]}
          />
          <span className="ml-auto text-xs text-subtle">{total.toLocaleString('en-IN')} entries</span>
        </div>

        {error && <div className="p-4 text-xs text-bad">{error}</div>}
        {!items && !error && (
          <div className="space-y-3 p-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-16" />
            ))}
          </div>
        )}
        {items && !items.length && (
          <EmptyState
            icon={History}
            title={search || status !== 'all' ? 'No matching queries' : 'No queries yet'}
            body={search || status !== 'all' ? 'Try a different search or filter.' : 'Queries you execute from the AI generator or SQL editor are saved here.'}
            action={!search && status === 'all' ? <Button variant="primary" onClick={() => navigate('/')}>Ask your first question</Button> : undefined}
          />
        )}

        <AnimatePresence initial={false}>
          {items?.map((h) => (
            <motion.div key={h.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, height: 0 }} className="group border-b border-line last:border-0">
              <div className="flex gap-4 px-4 py-3.5 transition hover:bg-panel-2/40">
                <div className="pt-0.5">
                  <span
                    className={clsx(
                      'grid size-7 place-items-center rounded-lg border',
                      h.source === 'ai' ? 'border-accent/30 bg-accent-soft text-accent' : h.source === 'write' ? 'border-warn/30 bg-warn/10 text-warn' : 'border-line-strong bg-panel-2 text-subtle',
                    )}
                    title={h.source === 'ai' ? 'Generated by AI' : h.source === 'write' ? 'Change made in Write mode' : 'Written by hand'}
                  >
                    {h.source === 'ai' ? <Bot className="size-3.5" /> : h.source === 'write' ? <PencilLine className="size-3.5" /> : <User className="size-3.5" />}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-[13px] font-medium">{h.question || (h.source === 'ai' ? 'AI generated query' : 'Manual query')}</span>
                    <Badge tone={h.status === 'success' ? 'ok' : h.status === 'blocked' ? 'warn' : 'bad'}>{h.status}</Badge>
                  </div>
                  <pre className="mt-1.5 line-clamp-2 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-muted">{h.sql}</pre>
                  {h.error && <div className="mt-1 truncate text-xs text-bad/90">{h.error}</div>}
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-subtle">
                    <span title={new Date(h.created_at).toLocaleString()}>{timeAgo(h.created_at)}</span>
                    {h.row_count !== null && (
                      <span className="inline-flex items-center gap-1">
                        <Rows3 className="size-3" />
                        {h.row_count.toLocaleString('en-IN')} rows
                      </span>
                    )}
                    {h.execution_ms !== null && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" />
                        {formatMs(h.execution_ms)}
                      </span>
                    )}
                    {h.tables.length > 0 && <span className="font-mono">{h.tables.join(', ')}</span>}
                    {h.model && <span>{h.model}</span>}
                  </div>
                </div>
                <div className="flex shrink-0 items-start gap-1 opacity-60 transition group-hover:opacity-100">
                  <Button size="sm" variant="secondary" icon={Play} onClick={() => navigate('/editor', { state: { sql: h.sql, run: true } })} disabled={h.status === 'blocked' || h.source === 'write'}>
                    Re-run
                  </Button>
                  <Button size="sm" variant="ghost" icon={SquarePen} onClick={() => navigate('/editor', { state: { sql: h.sql } })} title="Open in editor" />
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={Copy}
                    title="Copy SQL"
                    onClick={() => navigator.clipboard.writeText(h.sql).then(() => toast('success', 'SQL copied'), () => toast('error', 'Could not copy'))}
                  />
                  <Button size="sm" variant="ghost" icon={Trash2} title="Delete" onClick={() => remove(h.id)} className="hover:text-bad" />
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>

        {total > PAGE && (
          <div className="flex items-center justify-end gap-3 border-t border-line px-4 py-2.5 text-xs text-muted">
            <span>
              Page {page + 1} of {pages}
            </span>
            <Button size="sm" icon={ChevronLeft} disabled={page === 0} onClick={() => setPage(page - 1)} />
            <Button size="sm" icon={ChevronRight} disabled={page >= pages - 1} onClick={() => setPage(page + 1)} />
          </div>
        )}
      </Card>
    </div>
  )
}
