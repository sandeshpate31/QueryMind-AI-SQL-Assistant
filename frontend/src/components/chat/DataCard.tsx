import clsx from 'clsx'
import { AnimatePresence, motion } from 'framer-motion'
import { BarChart3, BookOpen, ChartLine, ChartPie, Check, Clock, Copy, Download, SquarePen, Table2, WandSparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import type { ChatResult } from '../../context/ChatContext'
import { api } from '../../lib/api'
import { planChart, type ChartKind } from '../../lib/chart'
import { downloadCsv } from '../../lib/csv'
import { formatCell, formatMs } from '../../lib/format'
import type { Explanation } from '../../lib/types'
import { ResultsChart } from '../results/ResultsChart'
import { ResultsTable } from '../results/ResultsTable'
import { Badge, Segmented, Spinner } from '../ui'

export function DataCard({ result, question, wantsChart }: { result: ChatResult; question: string; wantsChart: boolean }) {
  const { t } = useApp()
  const navigate = useNavigate()
  const plan = useMemo(() => planChart(result.columns, result.rows), [result])
  const [view, setView] = useState<'table' | 'chart'>(plan && (wantsChart || result.columns[0]?.type === 'date') ? 'chart' : 'table')
  const [kind, setKind] = useState<ChartKind>(plan?.suggested ?? 'bar')
  const [showSql, setShowSql] = useState(false)
  const [copied, setCopied] = useState(false)
  const [explain, setExplain] = useState<{ loading: boolean; data?: Explanation; error?: string } | null>(null)

  const single = result.rows.length === 1 && result.columns.length === 1
  const singleValue = single ? formatCell(result.rows[0]![0] ?? null, result.columns[0]!.type) : null

  const runExplain = async () => {
    if (explain?.data) {
      setExplain(null)
      return
    }
    setExplain({ loading: true })
    try {
      setExplain({ loading: false, data: await api.explain(result.sql, question) })
    } catch (e) {
      setExplain({ loading: false, error: (e as Error).message })
    }
  }

  const copySql = () =>
    navigator.clipboard.writeText(result.sql).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1400)
    })

  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-line bg-panel">
      {single ? (
        <div className="px-5 py-4">
          <div className="text-[11px] tracking-wide text-subtle uppercase">{result.columns[0]!.name.replace(/_/g, ' ')}</div>
          <div className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{singleValue}</div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
            <Segmented
              size="sm"
              value={view}
              onChange={setView}
              options={[
                { value: 'table', label: t.table, icon: Table2, title: t.tipTable },
                { value: 'chart', label: t.chart, icon: BarChart3, disabled: !plan, title: plan ? t.tipChart : t.tipChartOff },
              ]}
            />
            {view === 'chart' && plan && (
              <Segmented
                size="sm"
                value={kind}
                onChange={setKind}
                options={[
                  { value: 'bar', label: '', icon: BarChart3, title: 'Bar' },
                  { value: 'line', label: '', icon: ChartLine, title: 'Line' },
                  { value: 'pie', label: '', icon: ChartPie, title: 'Pie', disabled: !plan.allowed.includes('pie') },
                ]}
              />
            )}
            <div className="ml-auto flex items-center gap-1.5 text-[11px] text-subtle">
              <span className="tabular-nums" data-tip={t.tipRows}>
                {result.row_count.toLocaleString('en-IN')} {result.row_count === 1 ? t.row : t.rows}
              </span>
              <span>·</span>
              <span className="inline-flex items-center gap-1 tabular-nums" data-tip={t.tipTime}>
                <Clock className="size-3" />
                {formatMs(result.execution_ms)}
              </span>
            </div>
          </div>
          {view === 'table' ? (
            <ResultsTable columns={result.columns} rows={result.rows} compact maxHeight={330} />
          ) : (
            plan && (
              <div className="px-2 pt-3 pb-2">
                <ResultsChart columns={result.columns} rows={result.rows} plan={plan} kind={kind} height={280} />
              </div>
            )
          )}
          {result.truncated && (
            <div className="border-t border-line px-4 py-2 text-[11px] text-subtle">
              {t.limited} {result.rows.length} {t.of} {result.row_count.toLocaleString('en-IN')}+
            </div>
          )}
        </>
      )}

      <div className="flex flex-wrap items-center gap-1 border-t border-line bg-panel-2/40 px-2 py-1.5">
        {result.sql && (
          <>
            <ActionButton icon={showSql ? Check : CodeIcon} onClick={() => setShowSql((s) => !s)} active={showSql} tip={t.tipShowSql}>
              {showSql ? t.hideSql : t.showSql}
            </ActionButton>
            <ActionButton icon={BookOpen} onClick={runExplain} active={!!explain?.data} tip={t.tipExplain}>
              {explain?.loading ? t.explaining : t.explain}
            </ActionButton>
          </>
        )}
        {!single && (
          <ActionButton icon={Download} onClick={() => downloadCsv(result.columns, result.rows, question)} tip={t.tipCsv}>
            {t.csv}
          </ActionButton>
        )}
        {result.sql && (
          <ActionButton icon={SquarePen} onClick={() => navigate('/editor', { state: { sql: result.sql } })} tip={t.tipEditor}>
            {t.openEditor}
          </ActionButton>
        )}
        {result.fixed && (
          <span className="ml-auto" data-tip={t.tipFixed}>
            <Badge tone="warn" icon={WandSparkles}>
              {t.fixed}
            </Badge>
          </span>
        )}
      </div>

      <AnimatePresence initial={false}>
        {showSql && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden border-t border-line">
            <div className="relative bg-[#0b0b10]">
              <pre className="scroll-thin max-h-72 overflow-auto px-4 py-3 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap text-[#e4e4ec]">{result.sql}</pre>
              <button onClick={copySql} className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-white/70 hover:text-white">
                {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
                {copied ? t.copied : t.copy}
              </button>
            </div>
          </motion.div>
        )}
        {explain && (explain.loading || explain.data || explain.error) && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden border-t border-line">
            <div className="px-4 py-3">
              {explain.loading && <Spinner />}
              {explain.error && <div className="text-xs text-bad">{explain.error}</div>}
              {explain.data && (
                <>
                  <p className="text-[13px] leading-relaxed">{explain.data.summary}</p>
                  <ol className="mt-2.5 space-y-1.5">
                    {explain.data.steps.map((s, i) => (
                      <li key={i} className="flex gap-2 text-[12.5px]">
                        <span className="inline-flex h-5 shrink-0 items-center rounded border border-accent/25 bg-accent-soft px-1.5 font-mono text-[10px] text-accent-fg">{s.clause}</span>
                        <span className="text-muted">{s.explanation}</span>
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function CodeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m16 18 6-6-6-6M8 6l-6 6 6 6" />
    </svg>
  )
}

function ActionButton({ icon: Icon, children, onClick, active, tip }: { icon: typeof Copy | typeof CodeIcon; children: React.ReactNode; onClick: () => void; active?: boolean; tip?: string }) {
  return (
    <button
      onClick={onClick}
      data-tip={tip}
      className={clsx(
        'inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] transition',
        active ? 'bg-accent-soft text-accent-fg' : 'text-muted hover:bg-panel-2 hover:text-fg',
      )}
    >
      <Icon className="size-3.5" />
      {children}
    </button>
  )
}
