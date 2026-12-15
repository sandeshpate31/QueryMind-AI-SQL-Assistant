import clsx from 'clsx'
import { CircleCheck, Database, LoaderCircle, ShieldAlert, TriangleAlert, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../../context/AppContext'
import type { ChatMessage } from '../../context/ChatContext'
import type { WritePlan } from '../../lib/types'

const fill = (text: string, values: Record<string, string | number>) =>
  Object.entries(values).reduce((t, [k, v]) => t.replace(`{${k}}`, String(v)), text)

export function ConfirmCard({ plan, write, onConfirm, onCancel, onRetry }: {
  plan: WritePlan
  write: ChatMessage['write']
  onConfirm: (typed: string | null) => void
  onCancel: () => void
  onRetry: () => void
}) {
  const { t } = useApp()
  const [typed, setTyped] = useState('')
  const [step, setStep] = useState<'review' | 'final'>('review')
  const finalRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (step === 'final') setTimeout(() => finalRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 30)
  }, [step])
  const state = write?.state ?? 'pending'
  const high = plan.statements.some((s) => s.danger === 'high')
  const ready = !plan.confirm_text || typed.trim().toLowerCase() === plan.confirm_text.toLowerCase()
  const zero = plan.statements.some((s) => (s.kind === 'UPDATE' || s.kind === 'DELETE') && s.affected_rows === 0)

  return (
    <div className={clsx('mt-3 overflow-hidden rounded-xl border', state === 'done' ? 'border-ok/30' : state === 'cancelled' ? 'border-line' : high ? 'border-bad/40' : 'border-warn/40')}>
      <div className={clsx('flex items-center gap-2 px-4 py-2.5', state === 'done' ? 'bg-ok/8' : state === 'cancelled' ? 'bg-panel-2/50' : high ? 'bg-bad/8' : 'bg-warn/8')}>
        {state === 'done' ? (
          <CircleCheck className="size-4 text-ok" />
        ) : high ? (
          <ShieldAlert className="size-4 text-bad" />
        ) : (
          <TriangleAlert className="size-4 text-warn" />
        )}
        <span className="text-[13px] font-medium">{state === 'done' ? t.doneWrite : t.reviewTitle}</span>
        <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-subtle">
          <Database className="size-3" />
          {t.inDatabase} <span className="font-mono">{plan.database}</span>
        </span>
      </div>

      <div className="divide-y divide-line bg-panel">
        {plan.statements.map((s, i) => {
          const res = write?.result?.results[i]
          return (
            <div key={i} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  data-tip={t.tipDanger[s.danger as 'low' | 'medium' | 'high'] ?? undefined}
                  className={clsx(
                    'rounded border px-1.5 py-px font-mono text-[10.5px]',
                    s.danger === 'high' ? 'border-bad/30 bg-bad/10 text-bad' : s.danger === 'medium' ? 'border-warn/30 bg-warn/10 text-warn' : 'border-accent/25 bg-accent-soft text-accent-fg',
                  )}
                >
                  {s.kind}
                </span>
                <span className="text-[13px] text-fg/90">{s.label}</span>
                {s.affected_rows !== null && state === 'pending' && (
                  <span className="text-xs font-medium text-warn">{s.affected_rows === 1 ? t.willAffectOne : fill(t.willAffect, { n: s.affected_rows.toLocaleString('en-IN') })}</span>
                )}
                {res && res.rowcount !== null && <span className="text-xs text-ok">{res.rowcount === 1 ? t.rowChanged : fill(t.rowsChanged, { n: res.rowcount.toLocaleString('en-IN') })}</span>}
              </div>
              <pre className="scroll-thin mt-2 max-h-48 overflow-auto rounded-lg bg-[#0b0b10] px-3 py-2 font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-[#e4e4ec]">{s.sql}</pre>
            </div>
          )
        })}
      </div>

      {state === 'pending' && step === 'review' && zero && (
        <div className="flex items-start gap-2 border-t border-bad/30 bg-bad/8 px-4 py-2.5 text-[13px] font-medium text-bad">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {t.zeroRows}
        </div>
      )}
      {state === 'pending' && step === 'review' && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line bg-panel-2/40 px-4 py-3">
          <button
            onClick={() => (plan.double_check ? setStep('final') : onConfirm(null))}
            className={clsx(
              'h-8 rounded-lg px-3.5 text-[13px] font-medium transition',
              zero ? 'border border-line-strong text-muted hover:text-fg' : high ? 'bg-bad text-white hover:brightness-110' : 'bg-accent text-white hover:brightness-110',
            )}
          >
            {zero ? t.runAnyway : t.confirm}
          </button>
          <button onClick={onCancel} className="inline-flex h-8 items-center gap-1 rounded-lg px-3 text-[13px] text-muted hover:bg-panel-2 hover:text-fg">
            <X className="size-3.5" />
            {t.cancel}
          </button>
        </div>
      )}
      {state === 'pending' && step === 'final' && (
        <div ref={finalRef} className="scroll-mb-24 border-t border-bad/30 bg-bad/5 px-4 py-3.5">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-bad">
            <ShieldAlert className="size-4" />
            {t.finalCheck}
          </div>
          <ul className="mt-1.5 space-y-0.5 text-[12.5px] text-fg/90">
            {plan.statements
              .filter((s) => s.danger === 'medium' || s.danger === 'high')
              .map((s, i) => (
                <li key={i}>
                  • {s.label}
                  {s.affected_rows !== null && <span className="font-medium text-bad"> ({s.affected_rows === 1 ? t.willAffectOne : fill(t.willAffect, { n: s.affected_rows.toLocaleString('en-IN') })})</span>}
                </li>
              ))}
          </ul>
          <div className="mt-1.5 text-xs text-muted">{t.finalCheckBody}</div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {plan.confirm_text && (
              <input
                autoFocus
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault()
                    if (ready) onConfirm(typed.trim())
                  }
                }}
                placeholder={fill(t.typeToConfirm, { name: plan.confirm_text })}
                className="focus-ring h-8 w-64 rounded-lg border border-bad/40 bg-panel px-3 font-mono text-xs placeholder:font-sans placeholder:text-subtle"
              />
            )}
            <button
              autoFocus={!plan.confirm_text}
              onClick={() => onConfirm(plan.confirm_text ? typed.trim() : null)}
              disabled={!ready}
              className="h-8 rounded-lg bg-bad px-3.5 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:opacity-40"
            >
              {t.yesRun}
            </button>
            <button onClick={() => setStep('review')} className="h-8 rounded-lg px-3 text-[13px] text-muted hover:bg-panel-2 hover:text-fg">
              {t.goBack}
            </button>
          </div>
        </div>
      )}
      {state === 'running' && (
        <div className="flex items-center gap-2 border-t border-line px-4 py-3 text-[13px] text-muted">
          <LoaderCircle className="size-4 animate-spin" />
          {t.running_write}
        </div>
      )}
      {state === 'failed' && (
        <div className="flex flex-wrap items-center gap-3 border-t border-bad/20 bg-bad/5 px-4 py-3 text-[13px] text-bad">
          <span className="flex-1">{write?.error}</span>
          <button onClick={() => { setStep('review'); onRetry() }} className="h-7 rounded-md border border-line-strong px-2.5 text-xs text-fg hover:bg-panel-2">
            {t.retry}
          </button>
        </div>
      )}
      {state === 'cancelled' && <div className="border-t border-line px-4 py-2.5 text-[12.5px] text-subtle">{t.cancelled}</div>}
      {state === 'done' && write?.result?.switched_to && (
        <div className="border-t border-ok/20 bg-ok/5 px-4 py-2.5 text-[12.5px] text-ok">{fill(t.switched, { name: write.result.switched_to })}</div>
      )}
    </div>
  )
}
