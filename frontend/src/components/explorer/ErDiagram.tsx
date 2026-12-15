import clsx from 'clsx'
import { motion } from 'framer-motion'
import { KeyRound, Link2 } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Schema } from '../../lib/types'
import { typeHint } from '../Tips'

type Line = { d: string; key: string; active: boolean; tip: string; from: string; to: string }

function levels(schema: Schema): string[][] {
  const deps = new Map<string, Set<string>>()
  schema.tables.forEach((t) => deps.set(t.name, new Set(t.foreign_keys.map((f) => f.table).filter((n) => n !== t.name))))
  const level = new Map<string, number>()
  const visit = (name: string, stack: Set<string>): number => {
    if (level.has(name)) return level.get(name)!
    if (stack.has(name)) return 0
    stack.add(name)
    const parents = [...(deps.get(name) ?? [])].filter((p) => deps.has(p))
    const l = parents.length ? Math.max(...parents.map((p) => visit(p, stack))) + 1 : 0
    stack.delete(name)
    level.set(name, l)
    return l
  }
  schema.tables.forEach((t) => visit(t.name, new Set()))
  const cols: string[][] = []
  schema.tables.forEach((t) => {
    const l = level.get(t.name) ?? 0
    ;(cols[l] ??= []).push(t.name)
  })
  return cols.filter(Boolean)
}

type Col = Schema['tables'][number]['columns'][number]

function colTip(table: string, c: Col): string {
  const kind = typeHint(c.type)
  if (c.is_primary_key) return `${c.name} is the primary key of ${table}: a unique id for every row.\nType: ${kind}`
  if (c.references) return `${c.name} is a foreign key: it holds an id from ${c.references.table}.${c.references.column}, which links the two tables.\nType: ${kind}`
  return `${c.name}\nType: ${kind}${c.nullable === false ? '\nRequired, cannot be empty' : ''}`
}

export function ErDiagram({ schema, selected, onSelect }: { schema: Schema; selected: string | null; onSelect: (name: string) => void }) {
  const wrap = useRef<HTMLDivElement>(null)
  const refs = useRef(new Map<string, HTMLDivElement>())
  const [lines, setLines] = useState<Line[]>([])
  const [hover, setHover] = useState<number | null>(null)
  const lit = hover !== null ? lines[hover] : null
  const columns = useMemo(() => levels(schema), [schema])
  const byName = useMemo(() => new Map(schema.tables.map((t) => [t.name, t])), [schema])

  useLayoutEffect(() => {
    const compute = () => {
      const box = wrap.current?.getBoundingClientRect()
      if (!box || !wrap.current) return
      const sx = wrap.current.scrollLeft
      const out: Line[] = []
      schema.relationships.forEach((r, i) => {
        const a = refs.current.get(r.from_table)
        const b = refs.current.get(r.to_table)
        if (!a || !b || a === b) return
        const ra = a.getBoundingClientRect()
        const rb = b.getBoundingClientRect()
        const rowA = a.querySelector(`[data-col="${r.from_column}"]`)?.getBoundingClientRect()
        const rowB = b.querySelector(`[data-col="${r.to_column}"]`)?.getBoundingClientRect()
        const ay = (rowA ? rowA.top + rowA.height / 2 : ra.top + 20) - box.top
        const by = (rowB ? rowB.top + rowB.height / 2 : rb.top + 20) - box.top
        const leftToRight = rb.left > ra.left
        const ax = (leftToRight ? ra.right : ra.left) - box.left + sx
        const bx = (leftToRight ? rb.left : rb.right) - box.left + sx
        const bend = Math.max(40, Math.abs(bx - ax) / 2)
        const d = `M ${ax} ${ay} C ${ax + (leftToRight ? bend : -bend)} ${ay}, ${bx - (leftToRight ? bend : -bend)} ${by}, ${bx} ${by}`
        out.push({
          d,
          key: `${i}`,
          active: selected === r.from_table || selected === r.to_table,
          from: `${r.from_table}.${r.from_column}`,
          to: `${r.to_table}.${r.to_column}`,
          tip: `${r.from_table}.${r.from_column} → ${r.to_table}.${r.to_column}\nEach row in ${r.from_table} points to one row in ${r.to_table}. One ${r.to_table} row can have many ${r.from_table} rows.`,
        })
      })
      setLines(out)
    }
    compute()
    const ro = new ResizeObserver(compute)
    if (wrap.current) ro.observe(wrap.current)
    return () => ro.disconnect()
  }, [schema, columns, selected])

  return (
    <div ref={wrap} className="grid-dots relative overflow-x-auto rounded-xl p-6">
      <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
        {lines.map((l, i) => {
          const on = l.active || hover === i
          return (
            <path
              key={l.key}
              d={l.d}
              fill="none"
              stroke={on ? 'var(--qm-accent)' : 'var(--qm-line-strong)'}
              strokeWidth={hover === i ? 2.6 : on ? 1.8 : 1.3}
              strokeDasharray={on ? undefined : '4 4'}
            />
          )
        })}
      </svg>
      <div className="relative flex min-w-max items-start gap-16">
        {columns.map((col, ci) => (
          <div key={ci} className="flex flex-col gap-6">
            {col.map((name) => {
              const t = byName.get(name)!
              const active = selected === name
              return (
                <motion.div
                  key={name}
                  ref={(el) => {
                    if (el) refs.current.set(name, el)
                    else refs.current.delete(name)
                  }}
                  layout
                  onClick={() => onSelect(name)}
                  data-tip={`${name}: ${t.columns.length} columns, ${t.row_count.toLocaleString('en-IN')} rows.${t.comment ? `\n${t.comment}` : ''}\nClick to see its columns and sample rows.`}
                  className={clsx(
                    'w-[220px] cursor-pointer overflow-hidden rounded-xl border bg-panel shadow-lg shadow-black/10 transition',
                    active ? 'border-accent/60 ring-4 ring-accent/10' : 'border-line-strong hover:border-accent/40',
                  )}
                >
                  <div className={clsx('flex items-center gap-2 border-b px-3 py-2', active ? 'border-accent/30 bg-accent-soft' : 'border-line bg-panel-2')}>
                    <span className="font-mono text-[12.5px] font-semibold">{name}</span>
                    <span className="ml-auto text-[10.5px] text-subtle tabular-nums" data-tip={`${t.row_count.toLocaleString('en-IN')} rows stored in ${name}`}>
                      {t.row_count.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="py-1">
                    {t.columns.map((c) => (
                      <div
                        key={c.name}
                        data-col={c.name}
                        data-tip={colTip(name, c)}
                        className={clsx(
                          'flex items-center gap-1.5 px-3 py-[3px] font-mono text-[11px] transition-colors',
                          lit && (lit.from === `${name}.${c.name}` || lit.to === `${name}.${c.name}`) && 'bg-accent-soft',
                        )}
                      >
                        {c.is_primary_key ? <KeyRound className="size-3 text-warn" /> : c.references ? <Link2 className="size-3 text-electric" /> : <span className="size-3" />}
                        <span className={c.is_primary_key || c.references ? 'text-fg' : 'text-muted'}>{c.name}</span>
                        <span className="ml-auto truncate pl-2 text-[10px] text-subtle">{c.type}</span>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )
            })}
          </div>
        ))}
      </div>
      <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
        {lines.map((l, i) => (
          <path
            key={l.key}
            d={l.d}
            fill="none"
            stroke="transparent"
            strokeWidth={12}
            style={{ pointerEvents: 'stroke', cursor: 'help' }}
            data-tip={l.tip}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          />
        ))}
      </svg>
    </div>
  )
}
