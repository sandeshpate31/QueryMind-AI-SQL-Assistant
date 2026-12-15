import { CircleCheck, ShieldAlert, TriangleAlert } from 'lucide-react'
import type { Validation } from '../lib/types'

export function ValidationNotice({ validation, checking }: { validation: Validation | null; checking?: boolean }) {
  if (!validation) return null
  if (!validation.valid) {
    return (
      <div className="flex items-start gap-2 border-t border-line bg-bad/5 px-4 py-2.5 text-xs">
        <ShieldAlert className="mt-px size-3.5 shrink-0 text-bad" />
        <div className="space-y-0.5">
          {validation.errors.map((e) => (
            <div key={e} className="text-bad">
              {e}
            </div>
          ))}
        </div>
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-start gap-x-4 gap-y-1 border-t border-line px-4 py-2.5 text-xs">
      <span className="inline-flex items-center gap-1.5 text-ok">
        <CircleCheck className="size-3.5" />
        {checking ? 'Checking…' : 'Read-only SELECT · passed safety check'}
      </span>
      {validation.tables.length > 0 && <span className="text-subtle">Tables: {validation.tables.join(', ')}</span>}
      {validation.warnings.map((w) => (
        <span key={w} className="inline-flex items-start gap-1.5 text-warn">
          <TriangleAlert className="mt-px size-3.5 shrink-0" />
          {w}
        </span>
      ))}
    </div>
  )
}
