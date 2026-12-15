import { describe, expect, it } from 'vitest'
import { slug, toCsv } from './csv'

describe('toCsv', () => {
  it('quotes commas, quotes and new lines', () => {
    const csv = toCsv(
      [
        { name: 'name', type: 'text' },
        { name: 'note', type: 'text' },
      ],
      [['Ira, B', 'said "hi"\nthen left']],
    )
    expect(csv).toBe('name,note\r\n"Ira, B","said ""hi""\nthen left"')
  })

  it('writes nulls as empty cells and guards formula injection', () => {
    const csv = toCsv([{ name: 'a', type: 'text' }, { name: 'b', type: 'number' }], [['=SUM(A1)', null]])
    expect(csv.split('\r\n')[1]).toBe('"=SUM(A1)",')
  })

  it('makes safe file names', () => {
    expect(slug('Top 10 customers by spend!')).toBe('top_10_customers_by_spend')
    expect(slug('???')).toBe('query_results')
  })
})
