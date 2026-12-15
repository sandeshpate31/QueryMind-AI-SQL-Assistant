import clsx from 'clsx'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BarChart3,
  ChartLine,
  ChartPie,
  CircleCheck,
  Clock,
  Download,
  LoaderCircle,
  Rows3,
  ShieldAlert,
  Table2,
  TriangleAlert,
  WandSparkles,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useToast } from '../../context/ToastContext'
import { planChart, type ChartKind } from '../../lib/chart'
import { downloadCsv } from '../../lib/csv'
import { formatMs } from '../../lib/format'
import type { FixState, RunState } from '../../hooks/useRunner'
import { Badge, Button, Card, EmptyState, Segmented, Skeleton } from '../ui'
import { ResultsChart } from './ResultsChart'
import { ResultsTable } from './ResultsTable'

type Props = {
  run: RunState
  fix: FixState
  onFix?: () => void
  onApplyFix?: (sql: string, runNow: boolean) => void
  onDismissFix?: () => void
  exportName: string
  emptyHint?: string
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(performance.now())
  useEffect(() => {
    const id = setInterval(() => setNow(performance.now()), 100)
    return () => clearInterval(id)
  }, [])
  return <span className="font-mono tabular-nums">{((now - since) / 1000).toFixed(1)}s</span>
}

export function ResultsPanel({ run, fix, onFix, onApplyFix, onDismissFix, exportName, emptyHint }: Props) {
  const toast = useToast()
  const [view, setView] = useState<'table' | 'chart'>('table')
  const [kind, setKind] = useState<ChartKind>('bar')

  const ok = run.phase === 'done' && run.response.status === 'success' ? run.response : null
  const plan = useMemo(() => (ok ? planChart(ok.columns, ok.rows) : null), [ok])

  useEffect(() => {
    if (plan) setKind(plan.suggested)
    if (!plan) setView('table')
  }, [plan])

  return (
    <Card className="overflow-hidden">
      <div className="flex min-h-12 flex-wrap items-center gap-3 border-b border-line px-4 py-2">
        <Rows3 className="size-4 text-subtle" />
        <div className="text-[13px] font-semibold tracking-tight">Query results</div>
        {ok && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="ok" icon={CircleCheck}>
              Success
            </Badge>
            <Badge icon={Rows3}>
              {ok.row_count.toLocaleString('en-IN')} row{ok.row_count === 1 ? '' : 's'}
            </Badge>
            <Badge icon={Clock}>{formatMs(ok.execution_ms)}</Badge>
            {ok.truncated && <Badge tone="warn">Limited to first {ok.max_rows.toLocaleString('en-IN')} rows</Badge>}
          </div>
        )}
        {run.phase === 'running' && (
          <Badge tone="accent" icon={LoaderCircle} className="[&>svg]:animate-spin">
            Running · <Elapsed since={run.startedAt} />
          </Badge>
        )}
        {ok && (
          <div className="ml-auto flex items-center gap-2">
            <Segmented
              size="sm"
              value={view}
              onChange={setView}
              options={[
                { value: 'table', label: 'Table', icon: Table2 },
                { value: 'chart', label: 'Chart', icon: BarChart3, disabled: !plan, title: plan ? undefined : 'Needs a label column and a number column' },
              ]}
            />
            {view === 'chart' && plan && (
              <Segmented
                size="sm"
                value={kind}
                onChange={setKind}
                options={[
                  { value: 'bar', label: 'Bar', icon: BarChart3 },
                  { value: 'line', label: 'Line', icon: ChartLine },
                  { value: 'pie', label: 'Pie', icon: ChartPie, disabled: !plan.allowed.includes('pie'), title: plan.allowed.includes('pie') ? undefined : 'Pie works for 2 to 12 positive values' },
                ]}
              />
            )}
            <Button
              size="sm"
              icon={Download}
              onClick={() => {
                downloadCsv(ok.columns, ok.rows, exportName)
                toast('success', 'CSV downloaded', `${ok.row_count} rows exported`)
              }}
            >
              CSV
            </Button>
          </div>
        )}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={run.phase + (ok ? view : '')} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
          {run.phase === 'idle' && <EmptyState icon={Table2} title="No results yet" body={emptyHint ?? 'Run a query to see the results here.'} />}

          {run.phase === 'running' && (
            <div className="space-y-2 p-4">
              <Skeleton className="h-8 w-full" />
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-6" />
              ))}
            </div>
          )}

          {run.phase === 'failed' && <ErrorBlock title="Could not run the query" message={run.message} />}

          {run.phase === 'done' && run.response.status === 'blocked' && (
            <ErrorBlock
              tone="warn"
              icon={ShieldAlert}
              title="Blocked by the SQL safety check"
              message={run.response.error.message}
              extra={(run.response.error.all?.length ?? 0) > 1 ? run.response.error.all!.slice(1) : undefined}
              footer="QueryMind only runs read-only SELECT queries. Nothing was sent to the database."
            />
          )}

          {run.phase === 'done' && run.response.status === 'error' && (
            <div>
              <ErrorBlock
                title={run.response.error.kind === 'timeout' ? 'Query timed out' : 'PostgreSQL returned an error'}
                message={run.response.error.message}
                detail={run.response.error.detail}
                action={
                  onFix && fix.phase !== 'ready' ? (
                    <Button variant="primary" icon={WandSparkles} loading={fix.phase === 'loading'} onClick={onFix}>
                      {fix.phase === 'loading' ? 'Asking the model…' : 'Fix with AI'}
                    </Button>
                  ) : undefined
                }
              />
              {fix.phase === 'error' && <div className="mx-4 mb-4 rounded-lg border border-bad/25 bg-bad/5 px-3 py-2 text-xs text-bad">{fix.message}</div>}
              {fix.phase === 'ready' && (
                <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mx-4 mb-4 overflow-hidden rounded-xl border border-accent/30 bg-accent-soft/40">
                  <div className="flex items-center gap-2 border-b border-accent/20 px-3.5 py-2.5">
                    <WandSparkles className="size-4 text-accent" />
                    <div className="text-[13px] font-medium">Suggested correction</div>
                    <span className="text-xs text-subtle">Review it before running · {formatMs(fix.data.duration_ms)}</span>
                    <button onClick={onDismissFix} className="ml-auto text-subtle hover:text-fg" aria-label="Dismiss">
                      <X className="size-4" />
                    </button>
                  </div>
                  <pre className="scroll-thin max-h-64 overflow-auto px-3.5 py-3 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap text-fg">{fix.data.sql}</pre>
                  {!fix.data.validation.valid && (
                    <div className="border-t border-accent/20 px-3.5 py-2 text-xs text-warn">{fix.data.validation.errors[0]}</div>
                  )}
                  {!fix.data.changed && (
                    <div className="border-t border-accent/20 px-3.5 py-2 text-xs text-muted">The model returned the same query. Try editing it yourself or rephrasing the question.</div>
                  )}
                  <div className="flex gap-2 border-t border-accent/20 px-3.5 py-2.5">
                    <Button variant="primary" size="sm" disabled={!fix.data.validation.valid} onClick={() => onApplyFix?.(fix.data.sql, true)}>
                      Apply and run
                    </Button>
                    <Button size="sm" onClick={() => onApplyFix?.(fix.data.sql, false)}>
                      Apply to editor
                    </Button>
                    <Button size="sm" variant="ghost" onClick={onDismissFix}>
                      Dismiss
                    </Button>
                  </div>
                </motion.div>
              )}
            </div>
          )}

          {ok && view === 'table' && <ResultsTable columns={ok.columns} rows={ok.rows} />}
          {ok && view === 'chart' && plan && (
            <div className="px-3 pt-4 pb-3">
              <ResultsChart columns={ok.columns} rows={ok.rows} plan={plan} kind={kind} />
              {ok.rows.length > (kind === 'pie' ? 12 : 60) && (
                <div className="pt-2 text-center text-xs text-subtle">Chart shows the first {kind === 'pie' ? 12 : 60} rows</div>
              )}
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </Card>
  )
}

function ErrorBlock({
  title,
  message,
  detail,
  extra,
  footer,
  action,
  tone = 'bad',
  icon: Icon = TriangleAlert,
}: {
  title: string
  message: string
  detail?: string | null
  extra?: string[]
  footer?: string
  action?: React.ReactNode
  tone?: 'bad' | 'warn'
  icon?: typeof TriangleAlert
}) {
  return (
    <div className="flex items-start gap-3.5 p-4">
      <div className={clsx('grid size-9 shrink-0 place-items-center rounded-lg border', tone === 'bad' ? 'border-bad/25 bg-bad/10 text-bad' : 'border-warn/25 bg-warn/10 text-warn')}>
        <Icon className="size-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-semibold">{title}</div>
        <div className="mt-1 font-mono text-[12.5px] break-words text-muted">{message}</div>
        {detail && <div className="mt-1 text-xs text-subtle">Hint: {detail}</div>}
        {extra?.map((e) => (
          <div key={e} className="mt-1 font-mono text-[12px] text-muted">
            {e}
          </div>
        ))}
        {footer && <div className="mt-2 text-xs text-subtle">{footer}</div>}
      </div>
      {action}
    </div>
  )
}
