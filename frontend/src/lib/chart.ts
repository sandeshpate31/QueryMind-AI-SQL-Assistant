import type { Cell, ResultColumn } from './types'

export type ChartKind = 'bar' | 'line' | 'pie'

export type ChartPlan = {
  labelIndex: number
  valueIndexes: number[]
  suggested: ChartKind
  allowed: ChartKind[]
}

const ID_COLUMN = /(^id$|_id$)/i

export function planChart(columns: ResultColumn[], rows: Cell[][]): ChartPlan | null {
  if (rows.length < 1 || columns.length < 2) return null
  const numeric = columns
    .map((c, i) => ({ c, i }))
    .filter(({ c, i }) => c.type === 'number' && !ID_COLUMN.test(c.name) && rows.some((r) => typeof r[i] === 'number'))
    .map(({ i }) => i)
  if (!numeric.length) return null

  let labelIndex = columns.findIndex((c) => c.type === 'date' || c.type === 'datetime')
  const timeSeries = labelIndex >= 0
  if (!timeSeries) labelIndex = columns.findIndex((c) => c.type === 'text' || c.type === 'boolean')
  if (labelIndex < 0) {
    const idCol = columns.findIndex((c) => ID_COLUMN.test(c.name))
    if (idCol < 0) return null
    labelIndex = idCol
  }

  const valueIndexes = numeric.filter((i) => i !== labelIndex).slice(0, 4)
  if (!valueIndexes.length) return null

  const allowed: ChartKind[] = ['bar', 'line']
  const pieOk = valueIndexes.length >= 1 && rows.length >= 2 && rows.length <= 12 && rows.every((r) => {
    const v = r[valueIndexes[0]!]
    return typeof v === 'number' && v >= 0
  })
  if (pieOk) allowed.push('pie')

  const suggested: ChartKind = timeSeries ? 'line' : 'bar'
  return { labelIndex, valueIndexes, suggested, allowed }
}

export function chartData(columns: ResultColumn[], rows: Cell[][], plan: ChartPlan, limit = 60) {
  return rows.slice(0, limit).map((r) => {
    const raw = r[plan.labelIndex]
    const type = columns[plan.labelIndex]!.type
    let label = raw === null ? 'NULL' : String(raw)
    if ((type === 'date' || type === 'datetime') && typeof raw === 'string') {
      const d = new Date(type === 'date' ? raw + 'T00:00:00' : raw)
      if (!Number.isNaN(d.getTime())) {
        label = d.toLocaleDateString('en-IN', { day: d.getDate() === 1 ? undefined : 'numeric', month: 'short', year: '2-digit' })
      }
    }
    const point: Record<string, string | number> = { __label: label }
    plan.valueIndexes.forEach((i) => {
      const v = r[i]
      point[columns[i]!.name] = typeof v === 'number' ? v : 0
    })
    return point
  })
}
