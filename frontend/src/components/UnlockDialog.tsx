import { AnimatePresence, motion } from 'framer-motion'
import { KeyRound, LoaderCircle, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../context/AppContext'
import { useToast } from '../context/ToastContext'
import { api } from '../lib/api'

export function UnlockDialog() {
  const { unlockOpen, closeUnlock, write, unlockWrite, refreshWrite, t } = useApp()
  const toast = useToast()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef<HTMLInputElement>(null)
  const creating = write ? !write.password_set : false

  useEffect(() => {
    if (unlockOpen) {
      setPw('')
      setPw2('')
      setError(null)
      refreshWrite()
      setTimeout(() => ref.current?.focus(), 50)
    }
  }, [unlockOpen, refreshWrite])

  const submit = async () => {
    setError(null)
    if (creating) {
      if (pw.length < 4) return setError('Use at least 4 characters')
      if (pw !== pw2) return setError(t.pwMismatch)
    }
    setBusy(true)
    try {
      if (creating) await api.writePassword(pw, null)
      await unlockWrite(pw)
      toast('success', 'Write mode unlocked', `It locks again after ${write?.unlock_minutes ?? 30} minutes`)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AnimatePresence>
      {unlockOpen && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[90] grid place-items-center bg-black/50 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && closeUnlock()}>
          <motion.form
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
            className="w-full max-w-sm rounded-2xl border border-line-strong bg-elevated p-5 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="grid size-10 shrink-0 place-items-center rounded-xl border border-warn/30 bg-warn/10 text-warn">
                <KeyRound className="size-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-semibold">{creating ? t.createPwTitle : t.unlockTitle}</div>
                <div className="mt-1 text-xs leading-relaxed text-muted">
                  {creating ? t.createPwBody : t.unlockBody.replace('{m}', String(write?.unlock_minutes ?? 30))}
                </div>
              </div>
              <button type="button" onClick={closeUnlock} className="text-subtle hover:text-fg" aria-label="Close">
                <X className="size-4" />
              </button>
            </div>
            {write && !write.configured ? (
              <div className="mt-4 rounded-lg border border-warn/30 bg-warn/5 p-3 text-xs text-warn">
                Add ADMIN_DATABASE_URL to backend/.env and restart the backend to use Write mode.
              </div>
            ) : (
              <div className="mt-4 space-y-2">
                <input
                  ref={ref}
                  type="password"
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                  placeholder={t.password}
                  autoComplete={creating ? 'new-password' : 'current-password'}
                  className="focus-ring h-10 w-full rounded-lg border border-line-strong bg-panel px-3 text-sm"
                />
                {creating && (
                  <input
                    type="password"
                    value={pw2}
                    onChange={(e) => setPw2(e.target.value)}
                    placeholder={t.repeatPassword}
                    autoComplete="new-password"
                    className="focus-ring h-10 w-full rounded-lg border border-line-strong bg-panel px-3 text-sm"
                  />
                )}
                {error && <div className="text-xs text-bad">{error}</div>}
                <button
                  type="submit"
                  disabled={busy || !pw}
                  className="mt-1 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-warn text-sm font-semibold text-black transition hover:brightness-110 disabled:opacity-50"
                >
                  {busy && <LoaderCircle className="size-4 animate-spin" />}
                  {busy ? t.unlocking : creating ? t.createPwTitle : t.unlock}
                </button>
              </div>
            )}
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
