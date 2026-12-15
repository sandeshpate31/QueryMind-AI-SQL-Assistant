import { Activity, Bot, CircleCheck, Gauge, ShieldAlert, TableProperties, Timer, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, CardHeader, EmptyState, PageHeader, Segmented, Skeleton } from '../components/ui'
import { useApp } from '../context/AppContext'
import { api } from '../lib/api'
import { formatMs } from '../lib/format'
import type { Analytics as Data } from '../lib/types'

function Tip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color?: string; payload?: { fill?: string } }[]; label?: string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-line-strong bg-elevated px-3 py-2 text-xs shadow-xl">
      {label && <div className="mb-1 font-medium">{label}</div>}
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-2 text-muted">
          <span className="size-2 rounded-full" style={{ background: p.color ?? p.payload?.fill }} />
          {p.name}
          <span className="ml-auto pl-3 font-mono text-fg">{p.value}</span>
        </div>
      ))}
    </div>
  )
}

function Kpi({ icon: Icon, label, value, sub, tone }: { icon: typeof Activity; label: string; value: string; sub?: string; tone?: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-xs text-muted">
        <Icon className={`size-3.5 ${tone ?? 'text-subtle'}`} />
        {label}
      </div>
      <div className="mt-2 text-[26px] font-semibold tracking-tight tabular-nums">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-subtle">{sub}</div>}
    </Card>
  )
}

export default function Analytics() {
  const { resolvedTheme } = useApp()
  const [days, setDays] = useState<'7' | '14' | '30'>('14')
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.analytics(Number(days)).then(setData, (e) => setError((e as Error).message))
  }, [days])

  const axis = resolvedTheme === 'dark' ? '#686b7b' : '#8b8e9c'
  const grid = resolvedTheme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(15,15,30,0.07)'
  const tick = { fill: axis, fontSize: 11 }

  const statusData = data
    ? [
        { name: 'Success', value: data.successful_queries, fill: '#34d399' },
        { name: 'Error', value: data.failed_queries, fill: '#f87171' },
        { name: 'Blocked', value: data.blocked_queries, fill: '#fbbf24' },
      ].filter((d) => d.value > 0)
    : []

  return (
    <div>
      <PageHeader
        title="Analytics"
        description="How the team is using QueryMind: query volume, success rate, speed and the most used tables."
        actions={
          <Segmented
            value={days}
            onChange={(v) => {
              setData(null)
              setDays(v)
            }}
            options={[
              { value: '7', label: '7 days' },
              { value: '14', label: '14 days' },
              { value: '30', label: '30 days' },
            ]}
          />
        }
      />
      {error && <Card className="p-4 text-sm text-bad">{error}</Card>}
      {!data && !error && (
        <div className="grid gap-4 md:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className={i > 3 ? 'h-64 md:col-span-2' : 'h-28'} />
          ))}
        </div>
      )}
      {data && data.total_queries === 0 && (
        <Card>
          <EmptyState icon={Activity} title="No data yet" body="Run a few queries from the AI generator or the SQL editor and the charts will fill up." />
        </Card>
      )}
      {data && data.total_queries > 0 && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi icon={Activity} label="Total queries" value={data.total_queries.toLocaleString('en-IN')} sub={`${data.by_source.ai ?? 0} from AI · ${(data.by_source.manual ?? 0) + (data.by_source.history ?? 0)} manual`} />
            <Kpi icon={CircleCheck} tone="text-ok" label="Success rate" value={data.success_rate !== null ? `${data.success_rate}%` : '—'} sub={`${data.successful_queries} successful · ${data.failed_queries} errors`} />
            <Kpi icon={Timer} label="Avg execution time" value={formatMs(data.avg_execution_ms)} sub="PostgreSQL time for successful queries" />
            <Kpi icon={Bot} tone="text-accent" label="Avg AI generation" value={formatMs(data.ai.generate?.avg_ms)} sub={`${data.ai.generate?.count ?? 0} generations · ${data.ai.explain?.count ?? 0} explanations`} />
          </div>

          <div className="grid gap-5 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader icon={Activity} title="Queries per day" subtitle={`Last ${days} days`} />
              <div className="p-3">
                <ResponsiveContainer width="100%" height={260}>
                  <AreaChart data={data.daily.map((d) => ({ ...d, label: new Date(d.date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) }))} margin={{ top: 10, right: 10, left: -18, bottom: 0 }}>
                    <defs>
                      {[
                        ['success', '#34d399'],
                        ['error', '#f87171'],
                        ['blocked', '#fbbf24'],
                      ].map(([k, c]) => (
                        <linearGradient key={k} id={`a-${k}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={c} stopOpacity={0.35} />
                          <stop offset="100%" stopColor={c} stopOpacity={0} />
                        </linearGradient>
                      ))}
                    </defs>
                    <CartesianGrid stroke={grid} vertical={false} />
                    <XAxis dataKey="label" tick={tick} axisLine={false} tickLine={false} minTickGap={16} />
                    <YAxis tick={tick} axisLine={false} tickLine={false} allowDecimals={false} />
                    <Tooltip content={<Tip />} />
                    <Area type="monotone" dataKey="success" name="Success" stackId="1" stroke="#34d399" fill="url(#a-success)" strokeWidth={2} />
                    <Area type="monotone" dataKey="error" name="Error" stackId="1" stroke="#f87171" fill="url(#a-error)" strokeWidth={2} />
                    <Area type="monotone" dataKey="blocked" name="Blocked" stackId="1" stroke="#fbbf24" fill="url(#a-blocked)" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card>
              <CardHeader icon={Gauge} title="Outcome" subtitle="All time" />
              <div className="relative p-3">
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={62} outerRadius={86} paddingAngle={3} stroke="none">
                      {statusData.map((d) => (
                        <Cell key={d.name} fill={d.fill} />
                      ))}
                    </Pie>
                    <Tooltip content={<Tip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-x-0 top-[88px] text-center">
                  <div className="text-2xl font-semibold tabular-nums">{data.total_queries}</div>
                  <div className="text-[11px] text-subtle">queries</div>
                </div>
                <div className="mt-2 flex justify-center gap-4 text-xs text-muted">
                  {statusData.map((d) => (
                    <span key={d.name} className="inline-flex items-center gap-1.5">
                      <span className="size-2 rounded-full" style={{ background: d.fill }} />
                      {d.name} {d.value}
                    </span>
                  ))}
                </div>
              </div>
            </Card>
          </div>

          <div className="grid gap-5 xl:grid-cols-3">
            <Card>
              <CardHeader icon={TableProperties} title="Most queried tables" />
              <div className="p-3">
                {data.top_tables.length ? (
                  <ResponsiveContainer width="100%" height={Math.max(160, data.top_tables.length * 34)}>
                    <BarChart data={data.top_tables} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
                      <XAxis type="number" hide allowDecimals={false} />
                      <YAxis type="category" dataKey="table" tick={{ ...tick, fontFamily: 'JetBrains Mono' }} axisLine={false} tickLine={false} width={90} />
                      <Tooltip content={<Tip />} cursor={{ fill: grid }} />
                      <Bar dataKey="count" name="Queries" fill="#7c7cff" radius={[0, 5, 5, 0]} maxBarSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="p-4 text-xs text-subtle">No tables yet</div>
                )}
              </div>
            </Card>

            <Card>
              <CardHeader icon={Bot} title="AI performance" subtitle="Local Ollama model" />
              <div className="divide-y divide-line">
                {(['generate', 'explain', 'fix'] as const).map((k) => {
                  const a = data.ai[k]
                  return (
                    <div key={k} className="flex items-center gap-3 px-4 py-3 text-[13px]">
                      <span className="w-20 capitalize">{k === 'fix' ? 'Fix errors' : k}</span>
                      <span className="text-xs text-subtle">{a?.count ?? 0} call{a?.count === 1 ? '' : 's'}</span>
                      {a?.failed ? (
                        <span className="inline-flex items-center gap-1 text-xs text-bad">
                          <TriangleAlert className="size-3" />
                          {a.failed} failed
                        </span>
                      ) : null}
                      <span className="ml-auto font-mono text-xs tabular-nums">{formatMs(a?.avg_ms)}</span>
                    </div>
                  )
                })}
              </div>
            </Card>

            <Card>
              <CardHeader icon={ShieldAlert} title="Slowest successful queries" />
              <div className="divide-y divide-line">
                {data.slowest_queries.map((q, i) => (
                  <div key={i} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="truncate font-mono text-[11.5px] text-muted">{q.sql.replace(/\s+/g, ' ')}</span>
                    <span className="ml-auto shrink-0 font-mono text-xs tabular-nums">{formatMs(q.execution_ms)}</span>
                  </div>
                ))}
                {!data.slowest_queries.length && <div className="p-4 text-xs text-subtle">Nothing yet</div>}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}
