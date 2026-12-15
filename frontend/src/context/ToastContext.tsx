import { AnimatePresence, motion } from 'framer-motion'
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'

type Tone = 'success' | 'error' | 'info'
type Toast = { id: number; tone: Tone; title: string; body?: string }

const ToastContext = createContext<(tone: Tone, title: string, body?: string) => void>(() => {})

let counter = 0

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  const push = useCallback(
    (tone: Tone, title: string, body?: string) => {
      const id = ++counter
      setToasts((t) => [...t.slice(-3), { id, tone, title, body }])
      setTimeout(() => dismiss(id), tone === 'error' ? 6000 : 3200)
    },
    [dismiss],
  )

  const icon = { success: CircleCheck, error: CircleAlert, info: Info }
  const color = { success: 'text-ok', error: 'text-bad', info: 'text-accent' }

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed right-5 bottom-5 z-[100] flex w-[360px] flex-col gap-2">
        <AnimatePresence initial={false}>
          {toasts.map((t) => {
            const Icon = icon[t.tone]
            return (
              <motion.div
                key={t.id}
                layout
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, x: 24, transition: { duration: 0.15 } }}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="pointer-events-auto flex items-start gap-3 rounded-xl border border-line-strong bg-elevated p-3.5 shadow-2xl shadow-black/30"
              >
                <Icon className={`mt-0.5 size-4 shrink-0 ${color[t.tone]}`} />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium text-fg">{t.title}</div>
                  {t.body && <div className="mt-0.5 text-xs leading-relaxed text-muted">{t.body}</div>}
                </div>
                <button onClick={() => dismiss(t.id)} className="text-subtle transition hover:text-fg" aria-label="Dismiss">
                  <X className="size-3.5" />
                </button>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  return useContext(ToastContext)
}
