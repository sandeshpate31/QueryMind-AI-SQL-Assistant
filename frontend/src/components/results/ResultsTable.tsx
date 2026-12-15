import clsx from 'clsx'
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { formatCell } from '../../lib/format'
import type { Cell, ResultColumn } from '../../lib/types'

type Sort = { index: number; dir: 'asc' | 'desc' } | null

function compare(a: Cell, b: Cell): number {
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' })
}

export function ResultsTable({ columns, rows, compact, maxHeight = 460 }: { columns: ResultColumn[]; rows: Cell[][]; compact?: boolean; maxHeight?: number }) {
  const [sort, setSort] = useState<Sort>(null)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(compact ? 10 : 25)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    let out = rows.map((r, i) => ({ r, i }))
    if (q) out = out.filter(({ r }) => r.some((v) => v !== null && String(typeof v === 'object' ? JSON.stringify(v) : v).toLowerCase().includes(q)))
    if (sort) {
      out = [...out].sort((x, y) => {
        const c = compare(x.r[sort.index] ?? null, y.r[sort.index] ?? null)
        return sort.dir === 'asc' ? c : -c
      })
    }
    return out
  }, [rows, search, sort])

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const current = Math.min(page, pages - 1)
  const visible = filtered.slice(current * pageSize, current * pageSize + pageSize)

  const toggleSort = (index: number) => {
    setPage(0)
    setSort((s) => (!s || s.index !== index ? { index, dir: 'asc' } : s.dir === 'asc' ? { index, dir: 'desc' } : null))
  }

  const showSearch = !compact || rows.length > 10
  const showFooter = !compact || rows.length > pageSize

  return (
    <div className="flex flex-col">
      <div className={clsx('flex flex-wrap items-center gap-2 px-4 py-2.5', !showSearch && 'hidden')}>
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-subtle" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(0)
            }}
            placeholder="Search in results…"
            className="focus-ring h-8 w-full rounded-lg border border-line bg-panel-2 pr-7 pl-8 text-xs text-fg placeholder:text-subtle focus:border-accent/50"
          />
          {search && (
            <button onClick={() => setSearch('')} className="absolute top-1/2 right-2 -translate-y-1/2 text-subtle hover:text-fg" aria-label="Clear search">
              <X className="size-3.5" />
            </button>
          )}
        </div>
        {search && (
          <span className="text-xs text-subtle">
            {filtered.length} of {rows.length} rows match
          </span>
        )}
        {sort && (
          <button onClick={() => setSort(null)} className="text-xs text-accent-fg hover:underline">
            Clear sort
          </button>
        )}
      </div>

      <div className={clsx('scroll-thin overflow-auto border-line', showSearch && 'border-t', showFooter && 'border-b')} style={{ maxHeight }}>
        <table className="w-full border-collapse text-left text-[12.5px]">
          <thead className="sticky top-0 z-10">
            <tr className="bg-panel-2">
              <th className="w-12 border-b border-line px-3 py-2 text-right font-mono text-[10.5px] font-normal text-subtle">#</th>
              {columns.map((c, i) => {
                const active = sort?.index === i
                const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown
                return (
                  <th key={c.name + i} className="border-b border-line p-0 font-medium">
                    <button
                      onClick={() => toggleSort(i)}
                      className={clsx(
                        'group flex w-full items-center gap-1.5 px-3 py-2 text-[11.5px] whitespace-nowrap transition-colors hover:text-fg',
                        c.type === 'number' && 'justify-end',
                        active ? 'text-fg' : 'text-muted',
                      )}
                    >
                      <span>{c.name}</span>
                      <span className="font-mono text-[9.5px] font-normal text-subtle/80 uppercase">{c.type === 'datetime' ? 'ts' : c.type.slice(0, 4)}</span>
                      <Icon className={clsx('size-3 transition-opacity', active ? 'text-accent opacity-100' : 'opacity-0 group-hover:opacity-60')} />
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map(({ r, i }) => (
              <tr key={i} className="border-b border-line/70 transition-colors last:border-0 hover:bg-accent-soft/40">
                <td className="px-3 py-[7px] text-right font-mono text-[10.5px] text-subtle">{i + 1}</td>
                {columns.map((c, ci) => {
                  const v = r[ci] ?? null
                  const text = formatCell(v, c.type)
                  return (
                    <td
                      key={ci}
                      title={v === null ? 'NULL' : String(typeof v === 'object' ? JSON.stringify(v) : v)}
                      className={clsx(
                        'max-w-[340px] truncate px-3 py-[7px] whitespace-nowrap',
                        c.type === 'number' && 'text-right font-mono text-[12px] tabular-nums',
                        v === null && 'text-subtle italic',
                        c.type === 'boolean' && (v ? 'text-ok' : 'text-subtle'),
                      )}
                    >
                      {text}
                    </td>
                  )
                })}
              </tr>
            ))}
            {!visible.length && (
              <tr>
                <td colSpan={columns.length + 1} className="px-3 py-10 text-center text-xs text-subtle">
                  {rows.length ? 'No rows match your search' : 'The query ran successfully but returned no rows'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className={clsx('flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs text-muted', !showFooter && 'hidden')}>
        <div className="flex items-center gap-2">
          <span>Rows per page</span>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value))
              setPage(0)
            }}
            className="focus-ring h-7 rounded-md border border-line bg-panel-2 px-1.5 text-xs text-fg"
          >
            {[10, 25, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-3">
          <span className="tabular-nums">
            {filtered.length ? current * pageSize + 1 : 0}–{Math.min(filtered.length, (current + 1) * pageSize)} of {filtered.length.toLocaleString('en-IN')}
          </span>
          <div className="flex gap-1">
            <button
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
              className="focus-ring grid size-7 place-items-center rounded-md border border-line bg-panel-2 text-fg transition hover:bg-elevated disabled:opacity-35"
              aria-label="Previous page"
            >
              <ChevronLeft className="size-3.5" />
            </button>
            <button
              disabled={current >= pages - 1}
              onClick={() => setPage(current + 1)}
              className="focus-ring grid size-7 place-items-center rounded-md border border-line bg-panel-2 text-fg transition hover:bg-elevated disabled:opacity-35"
              aria-label="Next page"
            >
              <ChevronRight className="size-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
