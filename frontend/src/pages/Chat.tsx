import { AnimatePresence, motion } from 'framer-motion'
import { ArrowUp, Check, CircleAlert, Copy, KeyRound, Languages, Play, RotateCcw, ShieldCheck, Square, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ConfirmCard } from '../components/chat/ConfirmCard'
import { DataCard } from '../components/chat/DataCard'
import { Logo } from '../components/layout/Logo'
import { Markdown } from '../components/chat/Markdown'
import { useApp } from '../context/AppContext'
import { uid, useChats, type ChatMessage } from '../context/ChatContext'
import { api, streamChat } from '../lib/api'

const LANGS = ['auto', 'en', 'hi', 'hinglish'] as const

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function noteFor(m: ChatMessage): string | null {
  if (m.result) {
    const r = m.result
    return `${r.sql ? `ran SQL: ${r.sql.slice(0, 300)} -> ` : ''}showed ${plural(r.row_count, 'row')}${r.truncated ? ' (cut off)' : ''}`
  }
  if (m.confirm) {
    const labels = m.confirm.statements.map((s) => s.label).join('; ').slice(0, 300)
    const state = m.write?.state
    if (state === 'done') {
      const n = m.write?.result?.results.reduce((a, r) => a + (r.rowcount ?? 0), 0) ?? 0
      const view = m.write?.result?.view
      const shown = view ? `, then showed ${view.title} with ${plural(view.total_rows, 'row')}` : ''
      return `ran change: ${labels}${n ? ` (${plural(n, 'row')} changed)` : ''}${shown}`
    }
    if (state === 'cancelled') return `prepared a change but the user cancelled it, nothing ran: ${labels}`
    if (state === 'failed') return `the change failed: ${m.write?.error ?? ''}`
    return `prepared a change, waiting for the user to confirm: ${labels}`
  }
  if (m.kind === 'ask') return `asked the user: ${m.content.slice(0, 200)}`
  if (m.needUnlock) return 'could not change anything because Write mode was locked'
  return null
}

const kindOf = (m: ChatMessage) => m.kind ?? (m.confirm ? 'change' : m.result ? 'data' : m.needUnlock ? 'need_unlock' : 'reply')
type Lang = (typeof LANGS)[number]

function Stage({ stage }: { stage: string }) {
  const { t } = useApp()
  const label = (t as unknown as Record<string, string>)[stage] ?? t.thinking
  return (
    <div className="flex items-center gap-2 text-[13px] text-muted">
      <span className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />
        <span className="relative inline-flex size-2 rounded-full bg-accent" />
      </span>
      <AnimatePresence mode="wait">
        <motion.span key={stage} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -3 }} transition={{ duration: 0.15 }}>
          {label}…
        </motion.span>
      </AnimatePresence>
    </div>
  )
}

function CopyText({ text }: { text: string }) {
  const { t } = useApp()
  const [done, setDone] = useState(false)
  return (
    <button
      data-tip={t.tipCopy}
      onClick={() =>
        navigator.clipboard.writeText(text).then(() => {
          setDone(true)
          setTimeout(() => setDone(false), 1200)
        })
      }
      className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-[11px] text-subtle opacity-0 transition group-hover:opacity-100 hover:text-fg"
    >
      {done ? <Check className="size-3" /> : <Copy className="size-3" />}
      {done ? t.copied : t.copy}
    </button>
  )
}

export default function Chat() {
  const { t, health, profileName, afterDatabaseChange, write, openUnlock, refreshWrite } = useApp()
  const { active, create, upsert, newChat } = useChats()
  const location = useLocation()
  const navigate = useNavigate()
  const handledNav = useRef<string | null>(null)
  const [input, setInput] = useState('')
  const [lang, setLang] = useState<Lang>(() => {
    try {
      return (localStorage.getItem('qm-answer-lang') as Lang) || 'auto'
    } catch {
      return 'auto'
    }
  })
  const [busy, setBusy] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const messages = active?.messages ?? []

  useEffect(() => {
    try {
      localStorage.setItem('qm-answer-lang', lang)
    } catch {
      return
    }
  }, [lang])

  useEffect(() => {
    const el = scrollRef.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [messages])

  useEffect(() => {
    inputRef.current?.focus()
    stick.current = true
  }, [active?.id])

  const grow = () => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 180) + 'px'
  }

  const send = useCallback(
    async (text: string, opts?: { retryOf?: ChatMessage[]; fresh?: boolean }) => {
      const retryOf = opts?.retryOf
      const message = text.trim()
      if (!message || busy) return
      setInput('')
      requestAnimationFrame(grow)
      stick.current = true

      const prior = opts?.fresh ? [] : retryOf ?? messages
      const userMsg: ChatMessage = { id: uid(), role: 'user', content: message }
      const botId = uid()
      const botMsg: ChatMessage = { id: botId, role: 'assistant', content: '', pending: true, stage: 'thinking' }

      let convId = opts?.fresh ? undefined : active?.id
      if (!convId) convId = create([userMsg, botMsg])
      else if (retryOf) upsert(convId, (c) => ({ ...c, messages: [...retryOf, userMsg, botMsg] }))
      else upsert(convId, (c) => ({ ...c, messages: [...c.messages, userMsg, botMsg] }))
      const id = convId!
      const patch = (fn: (m: ChatMessage) => ChatMessage) =>
        upsert(id, (c) => ({ ...c, messages: c.messages.map((m) => (m.id === botId ? fn(m) : m)) }))

      const history = prior
        .filter((m) => !m.pending && !m.error)
        .slice(-30)
        .map((m) =>
          m.role === 'user'
            ? { role: m.role, content: m.content.slice(0, 4000) }
            : {
                role: m.role,
                content: m.content.slice(0, 4000),
                sql: m.result?.sql || (m.write?.state === 'done' ? m.confirm?.sql : null) || null,
                note: noteFor(m),
                kind: kindOf(m),
              },
        )

      const ctrl = new AbortController()
      abortRef.current = ctrl
      setBusy(true)
      try {
        await streamChat(
          message,
          history,
          lang,
          (e) => {
            if (e.type === 'meta') patch((m) => ({ ...m, language: e.language, intent: e.intent }))
            else if (e.type === 'set_language') setLang(e.language as Lang)
            else if (e.type === 'database') afterDatabaseChange()
            else if (e.type === 'need_unlock') patch((m) => ({ ...m, needUnlock: true }))
            else if (e.type === 'status') patch((m) => ({ ...m, stage: e.stage }))
            else if (e.type === 'text') patch((m) => ({ ...m, content: m.content + e.content, stage: null }))
            else if (e.type === 'result') {
              const { type: _type, ...result } = e
              void _type
              patch((m) => ({ ...m, result }))
            } else if (e.type === 'confirm') {
              const { type: _t, ...plan } = e
              void _t
              patch((m) => ({ ...m, confirm: plan, write: { state: 'pending' } }))
            } else if (e.type === 'done') patch((m) => ({ ...m, pending: false, stage: null, durationMs: e.duration_ms, sql: e.sql ?? m.sql, kind: e.kind ?? m.kind }))
            else if (e.type === 'error') patch((m) => ({ ...m, pending: false, stage: null, error: { kind: e.kind, message: e.message } }))
          },
          ctrl.signal,
        )
      } catch (err) {
        if ((err as Error).name === 'AbortError') patch((m) => ({ ...m, pending: false, stage: null }))
        else patch((m) => ({ ...m, pending: false, stage: null, error: { kind: 'network', message: (err as Error).message } }))
      } finally {
        patch((m) => (m.pending ? { ...m, pending: false, stage: null } : m))
        setBusy(false)
        inputRef.current?.focus()
      }
    },
    [busy, messages, active?.id, create, upsert, lang],
  )

  useEffect(() => {
    const ask = (location.state as { ask?: string } | null)?.ask
    if (ask && handledNav.current !== location.key && !busy) {
      handledNav.current = location.key
      navigate('/', { replace: true, state: null })
      newChat()
      send(ask, { fresh: true })
    }
  }, [location.key])

  const runWrite = async (msgId: string, typed: string | null, question: string) => {
    const id = active?.id
    const msg = messages.find((m) => m.id === msgId)
    if (!id || !msg?.confirm) return
    const set = (write: ChatMessage['write']) =>
      upsert(id, (c) => ({ ...c, messages: c.messages.map((m) => (m.id === msgId ? { ...m, write } : m)) }))
    set({ state: 'running' })
    try {
      const result = await api.writeExecute(msg.confirm.sql, typed, question)
      set({ state: 'done', result })
      await afterDatabaseChange()
    } catch (e) {
      const err = e as Error & { status?: number }
      set({ state: 'failed', error: err.message })
      if (err.status === 403) {
        await refreshWrite()
        openUnlock()
      }
    }
  }

  const retryWrite = (msgId: string) => {
    const id = active?.id
    if (id) upsert(id, (c) => ({ ...c, messages: c.messages.map((m) => (m.id === msgId ? { ...m, write: { state: 'pending' } } : m)) }))
  }

  const cancelWrite = (msgId: string) => {
    const id = active?.id
    if (id) upsert(id, (c) => ({ ...c, messages: c.messages.map((m) => (m.id === msgId ? { ...m, write: { state: 'cancelled' } } : m)) }))
  }

  const retry = (index: number) => {
    const userMsg = messages[index - 1]
    if (!userMsg || userMsg.role !== 'user') return
    send(userMsg.content, { retryOf: messages.slice(0, index - 1) })
  }

  const aiDown = health && (!health.ollama.online || !health.ollama.model_available)
  const firstName = profileName.split(' ')[0]

  return (
    <div className="flex h-full flex-col">
      <div
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
        }}
        className="scroll-thin flex-1 overflow-y-auto"
      >
        <div className="mx-auto w-full max-w-[860px] px-5 pt-8 pb-6">
          {!messages.length && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col items-center pt-[8vh] text-center">
              <Logo className="size-14" />
              <h1 className="mt-6 text-[30px] font-semibold tracking-tight">
                {firstName && firstName !== 'Guest' ? `${firstName}, ` : ''}
                <span className="gradient-text">{t.hello}</span>
              </h1>
              <p className="mt-2 max-w-lg text-[14px] leading-relaxed text-muted">{t.helloSub}</p>
              <div className="mt-9 grid w-full max-w-2xl gap-2.5 sm:grid-cols-2">
                {t.ideas.map((idea, i) => (
                  <motion.button
                    key={idea}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.05 * i + 0.1 }}
                    onClick={() => send(idea)}
                    className="rounded-xl border border-line bg-panel px-4 py-3.5 text-left text-[13.5px] text-muted transition hover:border-accent/40 hover:text-fg"
                  >
                    {idea}
                  </motion.button>
                ))}
              </div>
            </motion.div>
          )}

          <div className="space-y-7">
            {messages.map((m, i) =>
              m.role === 'user' ? (
                <motion.div key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex justify-end">
                  <div className="max-w-[78%] rounded-2xl rounded-br-md bg-accent/90 px-4 py-2.5 text-[14.5px] leading-relaxed whitespace-pre-wrap text-white shadow-[0_8px_24px_-12px_var(--qm-accent)]">
                    {m.content}
                  </div>
                </motion.div>
              ) : (
                <motion.div key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="group flex gap-3">
                  <Logo className="mt-0.5 size-7 shrink-0" />
                  <div className="min-w-0 flex-1">
                    {m.stage && <Stage stage={m.stage} />}
                    {m.content && !(m.confirm && m.write?.state === 'done') && <Markdown text={m.content} />}
                    {m.content && m.confirm && m.write?.state === 'done' && m.content.includes('\n\n') && (
                      <Markdown text={m.content.split('\n\n').slice(0, -1).join('\n\n')} />
                    )}
                    {m.needUnlock && !write?.unlocked && (
                      <button
                        onClick={openUnlock}
                        className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg border border-warn/40 bg-warn/10 px-3.5 text-[13px] font-medium text-warn transition hover:bg-warn/15"
                      >
                        <KeyRound className="size-4" />
                        {t.unlock}
                      </button>
                    )}
                    {m.needUnlock && write?.unlocked && i === messages.length - 1 && messages[i - 1]?.role === 'user' && (
                      <button
                        onClick={() => send(messages[i - 1].content)}
                        disabled={busy}
                        className="mt-3 inline-flex h-9 items-center gap-2 rounded-lg bg-accent px-3.5 text-[13px] font-medium text-white transition hover:brightness-110 disabled:opacity-50"
                      >
                        <Play className="size-4" />
                        {t.runNow}
                      </button>
                    )}
                    {m.confirm && (
                      <ConfirmCard
                        plan={m.confirm}
                        write={m.write}
                        onConfirm={(typed) => runWrite(m.id, typed, messages[i - 1]?.content ?? '')}
                        onCancel={() => cancelWrite(m.id)}
                        onRetry={() => retryWrite(m.id)}
                      />
                    )}
                    {m.write?.state === 'done' && m.write.result?.view && (
                      <div className="mt-4">
                        <Markdown
                          text={
                            m.write.result.view.kind === 'list'
                              ? t.nowList
                              : (m.write.result.view.total_rows === 1 ? t.nowHasOne : t.nowHas)
                                  .replace('{table}', m.write.result.view.title)
                                  .replace('{n}', m.write.result.view.total_rows.toLocaleString('en-IN'))
                          }
                        />
                        <DataCard result={m.write.result.view} question={messages[i - 1]?.content ?? ''} wantsChart={false} />
                      </div>
                    )}
                    {m.result && <DataCard result={m.result} question={messages[i - 1]?.content ?? ''} wantsChart={/chart|graph|चार्ट|ग्राफ/i.test(messages[i - 1]?.content ?? '')} />}
                    {m.error && (
                      <div className="mt-1 flex items-start gap-2.5 rounded-xl border border-bad/25 bg-bad/5 px-3.5 py-3 text-[13px]">
                        <CircleAlert className="mt-0.5 size-4 shrink-0 text-bad" />
                        <div>
                          {m.error.kind === 'offline' && <div className="font-medium">{t.offlineTitle}</div>}
                          <div className="text-muted">{m.error.message}</div>
                        </div>
                      </div>
                    )}
                    {!m.pending && (
                      <div className="mt-1.5 -ml-1.5 flex items-center gap-1">
                        {m.content && <CopyText text={m.content} />}
                        <button
                          data-tip={t.tipRetry}
                          onClick={() => retry(i)}
                          disabled={busy}
                          className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-[11px] text-subtle opacity-0 transition group-hover:opacity-100 hover:text-fg disabled:opacity-0"
                        >
                          <RotateCcw className="size-3" />
                          {t.retry}
                        </button>
                      </div>
                    )}
                  </div>
                </motion.div>
              ),
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[860px] px-5 pb-4">
        {aiDown && (
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-warn/25 bg-warn/5 px-3 py-2 text-xs text-warn">
            <CircleAlert className="size-3.5" />
            {health!.ollama.error ?? t.offlineTitle}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            send(input)
          }}
          className="rounded-2xl border border-line-strong bg-panel shadow-[0_10px_40px_-18px_rgba(0,0,0,0.6)] transition focus-within:border-accent/50"
        >
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => {
              setInput(e.target.value)
              grow()
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                send(input)
              }
            }}
            rows={1}
            maxLength={1000}
            placeholder={t.placeholder}
            className="block max-h-[180px] w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-[15px] leading-relaxed placeholder:text-subtle focus:outline-none"
          />
          <div className="flex items-center gap-2 px-2.5 pb-2.5">
            <label className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs text-muted hover:bg-panel-2" data-tip={t.tipLanguage}>
              <Languages className="size-3.5" />
              <select value={lang} onChange={(e) => setLang(e.target.value as Lang)} className="cursor-pointer bg-transparent text-xs text-muted focus:outline-none">
                <option value="auto">{t.auto}</option>
                <option value="en">{t.english}</option>
                <option value="hi">{t.hindi}</option>
                <option value="hinglish">{t.hinglish}</option>
              </select>
            </label>
            {write?.unlocked ? (
              <span className="hidden items-center gap-1 rounded-md border border-warn/30 bg-warn/10 px-1.5 py-0.5 text-[11px] text-warn sm:inline-flex" data-tip={t.tipWriteOn}>
                <TriangleAlert className="size-3" />
                {t.writeMode}
              </span>
            ) : (
              <button type="button" onClick={openUnlock} className="hidden items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-subtle hover:text-fg sm:inline-flex" data-tip={t.tipReadOnly}>
                <ShieldCheck className="size-3 text-ok" />
                read-only
              </button>
            )}
            {busy ? (
              <button type="button" onClick={() => abortRef.current?.abort()} className="ml-auto grid size-9 place-items-center rounded-xl bg-fg text-bg transition hover:opacity-85" title={t.stop}>
                <Square className="size-3.5 fill-current" />
              </button>
            ) : (
              <button type="submit" disabled={!input.trim()} className="ml-auto grid size-9 place-items-center rounded-xl bg-accent text-white transition hover:brightness-110 disabled:opacity-35" title={t.send}>
                <ArrowUp className="size-4.5" />
              </button>
            )}
          </div>
        </form>
        <div className="mt-2 text-center text-[11px] text-subtle">{write?.unlocked ? t.disclaimerWrite : t.disclaimer}</div>
      </div>
    </div>
  )
}
