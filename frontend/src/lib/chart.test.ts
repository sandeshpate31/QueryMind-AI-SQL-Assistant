import { describe, expect, it } from 'vitest'
import { chartData, planChart } from './chart'
import type { ResultColumn } from './types'

const cols = (spec: [string, ResultColumn['type']][]): ResultColumn[] => spec.map(([name, type]) => ({ name, type }))

describe('planChart', () => {
  it('uses a text column as label and number columns as values', () => {
    const plan = planChart(cols([['city', 'text'], ['orders', 'number'], ['revenue', 'number']]), [
      ['Pune', 10, 500.5],
      ['Delhi', 7, 300],
    ])
    expect(plan).toMatchObject({ labelIndex: 0, valueIndexes: [1, 2], suggested: 'bar' })
    expect(plan?.allowed).toContain('pie')
  })

  it('suggests a line chart for dates', () => {
    const plan = planChart(cols([['month', 'date'], ['revenue', 'number']]), [
      ['2025-01-01', 1],
      ['2025-02-01', 2],
    ])
    expect(plan?.suggested).toBe('line')
  })

  it('skips id columns as values', () => {
    const plan = planChart(cols([['customer_id', 'number'], ['name', 'text'], ['spent', 'number']]), [[1, 'A', 9]])
    expect(plan?.valueIndexes).toEqual([2])
  })

  it('returns null when there is nothing to plot', () => {
    expect(planChart(cols([['name', 'text'], ['email', 'text']]), [['a', 'b']])).toBeNull()
    expect(planChart(cols([['n', 'number']]), [[1]])).toBeNull()
  })

  it('does not allow pie for negative values', () => {
    const plan = planChart(cols([['k', 'text'], ['v', 'number']]), [
      ['a', -1],
      ['b', 2],
    ])
    expect(plan?.allowed).not.toContain('pie')
  })

  it('builds labelled points', () => {
    const c = cols([['status', 'text'], ['n', 'number']])
    const rows = [['delivered', 5], [null, 2]]
    const plan = planChart(c, rows)!
    expect(chartData(c, rows, plan)).toEqual([
      { __label: 'delivered', n: 5 },
      { __label: 'NULL', n: 2 },
    ])
  })
})
