import { useCallback, useRef, useState } from 'react'
import { api } from '../lib/api'
import type { ExecuteResponse, FixResponse } from '../lib/types'

export type RunState =
  | { phase: 'idle' }
  | { phase: 'running'; sql: string; startedAt: number }
  | { phase: 'done'; sql: string; response: ExecuteResponse; at: number }
  | { phase: 'failed'; sql: string; message: string }

export type FixState =
  | { phase: 'idle' }
  | { phase: 'loading' }
  | { phase: 'ready'; data: FixResponse; original: string }
  | { phase: 'error'; message: string }

export function useRunner() {
  const [run, setRun] = useState<RunState>({ phase: 'idle' })
  const [fix, setFix] = useState<FixState>({ phase: 'idle' })
  const seq = useRef(0)

  const execute = useCallback(async (sql: string, question: string | null, source: 'ai' | 'manual' | 'history') => {
    const id = ++seq.current
    setFix({ phase: 'idle' })
    setRun({ phase: 'running', sql, startedAt: performance.now() })
    try {
      const response = await api.execute(sql, question, source)
      if (id === seq.current) setRun({ phase: 'done', sql, response, at: Date.now() })
      return response
    } catch (e) {
      if (id === seq.current) setRun({ phase: 'failed', sql, message: (e as Error).message })
      return null
    }
  }, [])

  const requestFix = useCallback(
    async (question: string | null) => {
      if (run.phase !== 'done' || run.response.status !== 'error') return
      setFix({ phase: 'loading' })
      try {
        const data = await api.fix(run.sql, run.response.error.message, question)
        setFix({ phase: 'ready', data, original: run.sql })
      } catch (e) {
        setFix({ phase: 'error', message: (e as Error).message })
      }
    },
    [run],
  )

  const reset = useCallback(() => {
    seq.current++
    setRun({ phase: 'idle' })
    setFix({ phase: 'idle' })
  }, [])

  return { run, fix, execute, requestFix, dismissFix: () => setFix({ phase: 'idle' }), reset }
}
