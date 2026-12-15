import type { Cell, ResultColumn } from './types'

function cell(v: Cell): string {
  if (v === null || v === undefined) return ''
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
  return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(columns: ResultColumn[], rows: Cell[][]): string {
  const head = columns.map((c) => cell(c.name)).join(',')
  return [head, ...rows.map((r) => r.map(cell).join(','))].join('\r\n')
}

export function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'query_results'
  )
}

export function downloadCsv(columns: ResultColumn[], rows: Cell[][], name: string): void {
  const blob = new Blob(['﻿' + toCsv(columns, rows)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${slug(name)}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
