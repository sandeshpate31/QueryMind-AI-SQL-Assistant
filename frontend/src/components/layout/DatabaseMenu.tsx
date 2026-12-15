import clsx from 'clsx'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronDown, Database, LoaderCircle, Plus, Settings } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useToast } from '../../context/ToastContext'
import { api } from '../../lib/api'
import type { Databases } from '../../lib/types'
import { StatusDot } from '../ui'

export function DatabaseMenu() {
  const { health, healthError, afterDatabaseChange, t, write, openUnlock } = useApp()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [dbs, setDbs] = useState<Databases | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (!open) return
    api.databases().then(setDbs, () => setDbs(null))
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])

  const db = health?.database
  const state = healthError ? 'bad' : !db ? 'idle' : db.connected ? 'ok' : 'bad'

  const pick = async (name: string) => {
    setBusy(name)
    try {
      const r = await api.switchDatabase(name)
      await afterDatabaseChange()
      setOpen(false)
      toast('success', t.switchedTo.replace('{db}', name), `${r.tables} tables`)
    } catch (e) {
      toast('error', 'Could not switch', (e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        title={db?.error ?? (db ? `${t.tipDb}\nPostgreSQL ${db.server_version ?? ''} · ${db.host}:${db.port}` : t.tipDb)}
        className="focus-ring flex h-8 items-center gap-2 rounded-lg border border-line bg-panel-2/70 px-2.5 text-xs transition hover:border-line-strong"
      >
        <StatusDot state={state} />
        <Database className="size-3.5 text-subtle" />
        <span className="hidden text-subtle sm:inline">{t.databaseMenu}</span>
        <span className="max-w-[160px] truncate font-medium text-fg">{healthError ? 'Backend offline' : db ? db.name : '…'}</span>
        <ChevronDown className={clsx('size-3.5 text-subtle transition', open && 'rotate-180')} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.12 }}
            className="absolute right-0 z-50 mt-1.5 w-72 overflow-hidden rounded-xl border border-line-strong bg-elevated shadow-2xl"
          >
            <div className="scroll-thin max-h-72 overflow-y-auto p-1.5">
              {!dbs && (
                <div className="flex items-center gap-2 px-3 py-3 text-xs text-subtle">
                  <LoaderCircle className="size-3.5 animate-spin" /> Loading databases…
                </div>
              )}
              {dbs?.details.map((d) => (
                <button
                  key={d.name}
                  onClick={() => d.name !== dbs.active && pick(d.name)}
                  disabled={!!busy}
                  className={clsx(
                    'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] transition',
                    d.name === dbs.active ? 'bg-accent-soft text-fg' : 'text-muted hover:bg-panel-2 hover:text-fg',
                  )}
                >
                  <Database className={clsx('size-3.5', d.name === dbs.active ? 'text-accent' : 'text-subtle')} />
                  <span className="truncate font-mono">{d.name}</span>
                  {d.size !== null && <span className="ml-auto text-[10.5px] text-subtle tabular-nums">{(d.size / 1048576).toFixed(1)} MB</span>}
                  {busy === d.name ? <LoaderCircle className="size-3.5 animate-spin" /> : d.name === dbs.active ? <Check className="size-3.5 text-accent" /> : null}
                </button>
              ))}
            </div>
            <div className="flex border-t border-line">
              <button
                onClick={() => {
                  setOpen(false)
                  navigate('/settings')
                  if (!write?.unlocked) openUnlock()
                }}
                className="flex flex-1 items-center gap-2 px-3 py-2.5 text-xs text-muted hover:bg-panel-2 hover:text-fg"
              >
                <Plus className="size-3.5" />
                New database
              </button>
              <Link to="/settings" onClick={() => setOpen(false)} className="flex items-center gap-2 border-l border-line px-3 py-2.5 text-xs text-muted hover:bg-panel-2 hover:text-fg">
                <Settings className="size-3.5" />
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
