import { useMemo } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell as PieCell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useApp } from '../../context/AppContext'
import { chartData, type ChartKind, type ChartPlan } from '../../lib/chart'
import { compactNumber, formatNumber } from '../../lib/format'
import type { Cell, ResultColumn } from '../../lib/types'

export const PALETTE = ['#7c7cff', '#4f8cff', '#a78bfa', '#38bdf8', '#34d399', '#f472b6', '#fbbf24', '#fb7185', '#2dd4bf', '#c084fc', '#60a5fa', '#a3e635']

function TooltipBox({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-line-strong bg-elevated px-3 py-2 text-xs shadow-xl">
      {label && <div className="mb-1 font-medium text-fg">{label}</div>}
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-2 text-muted">
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          <span>{p.name}</span>
          <span className="ml-auto pl-3 font-mono text-fg tabular-nums">{formatNumber(p.value)}</span>
        </div>
      ))}
    </div>
  )
}

export function ResultsChart({ columns, rows, plan, kind, height = 340 }: { columns: ResultColumn[]; rows: Cell[][]; plan: ChartPlan; kind: ChartKind; height?: number }) {
  const { resolvedTheme } = useApp()
  const data = useMemo(() => chartData(columns, rows, plan, kind === 'pie' ? 12 : 60), [columns, rows, plan, kind])
  const keys = plan.valueIndexes.map((i) => columns[i]!.name)
  const axis = resolvedTheme === 'dark' ? '#686b7b' : '#8b8e9c'
  const grid = resolvedTheme === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(15,15,30,0.07)'
  const tick = { fill: axis, fontSize: 11 }

  if (kind === 'pie') {
    const key = keys[0]!
    const total = data.reduce((s, d) => s + (Number(d[key]) || 0), 0) || 1
    return (
      <div className="grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_280px]">
        <ResponsiveContainer width="100%" height={height}>
        <PieChart>
          <Pie data={data} dataKey={key} nameKey="__label" innerRadius="55%" outerRadius="85%" paddingAngle={2} stroke="none" animationDuration={500}>
            {data.map((_, i) => (
              <PieCell key={i} fill={PALETTE[i % PALETTE.length]} />
            ))}
          </Pie>
          <Tooltip content={<TooltipBox />} />
        </PieChart>
        </ResponsiveContainer>
        <div className="space-y-1.5 pr-4">
          <div className="mb-2 text-[11px] font-medium tracking-wide text-subtle uppercase">{key}</div>
          {data.map((d, i) => (
            <div key={i} className="flex items-center gap-2 text-xs">
              <span className="size-2.5 shrink-0 rounded-sm" style={{ background: PALETTE[i % PALETTE.length] }} />
              <span className="truncate text-muted">{d.__label}</span>
              <span className="ml-auto pl-2 font-mono text-fg tabular-nums">{formatNumber(Number(d[key]))}</span>
              <span className="w-11 text-right font-mono text-[11px] text-subtle tabular-nums">{((Number(d[key]) / total) * 100).toFixed(1)}%</span>
            </div>
          ))}
        </div>
      </div>
    )
  }

  const common = (
    <>
      <CartesianGrid stroke={grid} vertical={false} />
      <XAxis dataKey="__label" tick={tick} axisLine={{ stroke: grid }} tickLine={false} interval="preserveStartEnd" minTickGap={12} />
      <YAxis tick={tick} axisLine={false} tickLine={false} width={56} tickFormatter={(v: number) => compactNumber(v)} />
      <Tooltip content={<TooltipBox />} cursor={{ fill: resolvedTheme === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(15,15,30,0.04)' }} />
      {keys.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: axis, paddingTop: 8 }} />}
    </>
  )

  if (kind === 'line') {
    return (
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
          {common}
          {keys.map((k, i) => (
            <Line key={k} type="monotone" dataKey={k} stroke={PALETTE[i]} strokeWidth={2} dot={data.length < 40 ? { r: 2.5, strokeWidth: 0, fill: PALETTE[i] } : false} activeDot={{ r: 4 }} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    )
  }

  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 10, right: 16, left: 0, bottom: 0 }} barCategoryGap="22%">
        <defs>
          {keys.map((k, i) => (
            <linearGradient key={k} id={`bar-${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={PALETTE[i]} stopOpacity={0.95} />
              <stop offset="100%" stopColor={PALETTE[i]} stopOpacity={0.45} />
            </linearGradient>
          ))}
        </defs>
        {common}
        {keys.map((k, i) => (
          <Bar key={k} dataKey={k} fill={`url(#bar-${i})`} radius={[5, 5, 0, 0]} maxBarSize={56} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  )
}
