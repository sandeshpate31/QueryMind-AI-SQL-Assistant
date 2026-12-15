import clsx from 'clsx'
import { Bot, Check, Database, Info, Lock, Monitor, Moon, Palette, Plus, RefreshCw, Save, ServerCog, Sun, TriangleAlert, User } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Badge, Button, Card, CardHeader, PageHeader, Skeleton, StatusDot } from '../components/ui'
import { useApp, type Theme } from '../context/AppContext'
import { useToast } from '../context/ToastContext'
import { api } from '../lib/api'
import type { AppSettings, Databases } from '../lib/types'

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid gap-2 border-b border-line px-4 py-3.5 last:border-0 md:grid-cols-[220px_minmax(0,1fr)] md:items-center">
      <div>
        <div className="text-[13px] font-medium">{label}</div>
        {hint && <div className="mt-0.5 text-xs text-subtle">{hint}</div>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

const input = 'focus-ring h-8.5 w-full max-w-sm rounded-lg border border-line bg-panel-2 px-3 text-[13px] text-fg placeholder:text-subtle'

function bytes(n: number | null) {
  if (!n) return ''
  return n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`
}

export default function SettingsPage() {
  const { health, refreshHealth, refreshSchema, theme, setTheme, profileName, setProfileName, write, refreshWrite, openUnlock, lockWrite } = useApp()
  const [pwOld, setPwOld] = useState('')
  const [pwNew, setPwNew] = useState('')
  const [dbs, setDbs] = useState<Databases | null>(null)
  const [newDb, setNewDb] = useState('')
  const [dbBusy, setDbBusy] = useState(false)

  const loadDbs = () => api.databases().then(setDbs, () => setDbs(null))
  useEffect(() => {
    loadDbs()
  }, [])

  const changePassword = async () => {
    if (pwNew.length < 4) return toast('error', 'Use at least 4 characters')
    try {
      await api.writePassword(pwNew, write?.password_set ? pwOld : null)
      setPwOld('')
      setPwNew('')
      await refreshWrite()
      toast('success', write?.password_set ? 'Password changed' : 'Password created', 'Use it to unlock Write mode')
    } catch (e) {
      toast('error', 'Could not save the password', (e as Error).message)
    }
  }

  const switchDb = async (name: string) => {
    setDbBusy(true)
    try {
      await api.switchDatabase(name)
      await Promise.all([loadDbs(), refreshHealth(), refreshSchema(true)])
      toast('success', `Using database ${name}`)
    } catch (e) {
      toast('error', 'Could not switch', (e as Error).message)
    } finally {
      setDbBusy(false)
    }
  }

  const createDb = async () => {
    const name = newDb.trim()
    if (!name) return
    setDbBusy(true)
    try {
      await api.createDatabase(name)
      setNewDb('')
      await Promise.all([loadDbs(), refreshHealth(), refreshSchema(true)])
      toast('success', `Created database ${name}`, 'It is now the active database')
    } catch (e) {
      toast('error', 'Could not create the database', (e as Error).message)
    } finally {
      setDbBusy(false)
    }
  }
  const toast = useToast()
  const [s, setS] = useState<AppSettings | null>(null)
  const [model, setModel] = useState('')
  const [maxRows, setMaxRows] = useState(1000)
  const [timeout, setTimeoutS] = useState(15)
  const [name, setName] = useState(profileName)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)

  useEffect(() => {
    api.settings().then(
      (data) => {
        setS(data)
        setModel(data.ollama_model)
        setMaxRows(data.max_rows)
        setTimeoutS(data.query_timeout_seconds)
      },
      (e) => toast('error', 'Could not load settings', (e as Error).message),
    )
  }, [toast])

  const ai = health?.ollama
  const dirty = s && (model !== s.ollama_model || maxRows !== s.max_rows || timeout !== s.query_timeout_seconds)

  const save = async () => {
    setSaving(true)
    try {
      const next = await api.saveSettings({ ollama_model: model, max_rows: maxRows, query_timeout_seconds: timeout })
      setS(next)
      setMaxRows(next.max_rows)
      setTimeoutS(next.query_timeout_seconds)
      await refreshHealth()
      toast('success', 'Settings saved', `Using ${next.ollama_model}`)
    } catch (e) {
      toast('error', 'Could not save', (e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const test = async () => {
    setTesting(true)
    await refreshHealth()
    setTesting(false)
  }

  const themes: { value: Theme; label: string; icon: typeof Sun }[] = [
    { value: 'dark', label: 'Dark', icon: Moon },
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'system', label: 'System', icon: Monitor },
  ]

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Settings"
        description="Configure the local AI model, query limits and appearance."
        actions={
          <Button variant="primary" icon={Save} onClick={save} loading={saving} disabled={!dirty}>
            Save changes
          </Button>
        }
      />

      <div className="space-y-5">
        <Card>
          <CardHeader
            icon={Bot}
            title="Ollama"
            subtitle="Local AI engine. No cloud AI service is used"
            actions={
              <Button size="sm" icon={RefreshCw} loading={testing} onClick={test}>
                Test connection
              </Button>
            }
          />
          <Row label="Status">
            {!ai ? (
              <Skeleton className="h-5 w-48" />
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-[13px]">
                <StatusDot state={!ai.online ? 'bad' : ai.model_available ? 'ok' : 'warn'} />
                {ai.online ? `Running${ai.version ? ` · v${ai.version}` : ''}` : 'Not reachable'}
                {ai.error && <span className="text-xs text-warn">{ai.error}</span>}
              </div>
            )}
          </Row>
          <Row label="Host" hint="Set OLLAMA_HOST in backend/.env">
            <span className="font-mono text-[13px] text-muted">{s?.ollama_host ?? '…'}</span>
          </Row>
          <Row label="Active model" hint={`Default from .env: ${s?.default_model ?? '…'}`}>
            {ai?.online && ai.models.length ? (
              <div className="grid max-w-xl gap-1.5">
                {ai.models.map((m) => (
                  <button
                    key={m.name}
                    onClick={() => setModel(m.name)}
                    className={clsx(
                      'flex items-center gap-3 rounded-lg border px-3 py-2 text-left transition',
                      model === m.name ? 'border-accent/50 bg-accent-soft' : 'border-line bg-panel-2/50 hover:border-line-strong',
                    )}
                  >
                    <span className={clsx('grid size-4 place-items-center rounded-full border', model === m.name ? 'border-accent bg-accent text-white' : 'border-line-strong')}>
                      {model === m.name && <Check className="size-2.5" />}
                    </span>
                    <span className="font-mono text-[12.5px]">{m.name}</span>
                    <span className="ml-auto flex gap-1.5">
                      {m.parameter_size && <Badge>{m.parameter_size}</Badge>}
                      {m.quantization && <Badge>{m.quantization}</Badge>}
                      {m.size && <Badge>{bytes(m.size)}</Badge>}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <input value={model} onChange={(e) => setModel(e.target.value)} className={input} placeholder="qwen2.5-coder:7b" />
            )}
          </Row>
        </Card>

        <Card>
          <CardHeader icon={ServerCog} title="Query execution" subtitle="Limits applied to every query" />
          <Row label="Maximum rows" hint="Larger results are cut off at this number (10 to 10,000)">
            <input type="number" min={10} max={10000} value={maxRows} onChange={(e) => setMaxRows(Number(e.target.value))} className={clsx(input, 'max-w-[160px]')} />
          </Row>
          <Row label="Timeout (seconds)" hint="Queries running longer are cancelled (1 to 120)">
            <input type="number" min={1} max={120} value={timeout} onChange={(e) => setTimeoutS(Number(e.target.value))} className={clsx(input, 'max-w-[160px]')} />
          </Row>
        </Card>

        <Card>
          <CardHeader icon={TriangleAlert} title="Write mode" subtitle="Create databases and tables, add, change and delete data. Protected by a password" />
          <Row label="Status" hint={write?.executor === 'admin' ? 'Changes run as the PostgreSQL admin user from backend/.env' : 'Questions always run read-only'}>
            {!write ? (
              <Skeleton className="h-6 w-48" />
            ) : !write.configured ? (
              <span className="text-xs text-warn">Add ADMIN_DATABASE_URL to backend/.env and restart the backend to use Write mode.</span>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                {write.unlocked ? (
                  <>
                    <Badge tone="warn" icon={TriangleAlert}>
                      Unlocked{write.expires_at ? ` until ${new Date(write.expires_at * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                    </Badge>
                    <Button size="sm" icon={Lock} onClick={lockWrite}>
                      Lock now
                    </Button>
                  </>
                ) : (
                  <>
                    <Badge tone="ok" icon={Lock}>
                      Locked · read-only
                    </Badge>
                    <Button size="sm" variant="primary" onClick={openUnlock}>
                      {write.password_set ? 'Unlock' : 'Create password and unlock'}
                    </Button>
                  </>
                )}
              </div>
            )}
          </Row>
          {write?.configured && (
            <Row label={write.password_set ? 'Change password' : 'Create password'} hint="At least 4 characters">
              <div className="flex max-w-xl flex-wrap gap-2">
                {write.password_set && (
                  <input type="password" value={pwOld} onChange={(e) => setPwOld(e.target.value)} placeholder="Current password" className={clsx(input, 'max-w-[180px]')} />
                )}
                <input type="password" value={pwNew} onChange={(e) => setPwNew(e.target.value)} placeholder="New password" className={clsx(input, 'max-w-[180px]')} />
                <Button disabled={!pwNew || (write.password_set && !pwOld)} onClick={changePassword}>
                  Save
                </Button>
              </div>
            </Row>
          )}
          <Row label="Safety" hint="Even with Write mode unlocked">
            <span className="text-xs leading-relaxed text-muted">
              Every change is shown first. UPDATE, DELETE, DROP, TRUNCATE, ALTER, GRANT and similar commands need a second confirmation and the table or database name typed in. Write mode locks itself after {write?.unlock_minutes ?? 30} minutes.
            </span>
          </Row>
        </Card>

        <Card>
          <CardHeader icon={Database} title="Databases" subtitle="Switch the database QueryMind talks to, or create a new one" />
          <div className="space-y-1.5 p-3">
            {!dbs && <Skeleton className="h-9" />}
            {dbs?.databases.map((name) => (
              <div key={name} className={clsx('flex items-center gap-3 rounded-lg border px-3 py-2', dbs.active === name ? 'border-accent/40 bg-accent-soft/60' : 'border-line bg-panel-2/40')}>
                <Database className={clsx('size-4', dbs.active === name ? 'text-accent' : 'text-subtle')} />
                <span className="font-mono text-[13px]">{name}</span>
                {name === dbs.default && <Badge>sample</Badge>}
                {dbs.active === name ? (
                  <Badge tone="accent" className="ml-auto">
                    active
                  </Badge>
                ) : (
                  <Button size="sm" className="ml-auto" disabled={dbBusy} onClick={() => switchDb(name)}>
                    Use this
                  </Button>
                )}
              </div>
            ))}
          </div>
          <Row label="New database" hint={write?.unlocked ? 'Letters, numbers and underscores' : 'Unlock Write mode first'}>
            <div className="flex max-w-md gap-2">
              <input
                value={newDb}
                onChange={(e) => setNewDb(e.target.value.replace(/[^A-Za-z0-9_]/g, '_'))}
                placeholder="school_db"
                disabled={!write?.unlocked}
                className={clsx(input, 'font-mono')}
              />
              <Button icon={Plus} loading={dbBusy} disabled={!write?.unlocked || !newDb.trim()} onClick={createDb}>
                Create
              </Button>
            </div>
          </Row>
        </Card>

        <Card>
          <CardHeader icon={Database} title="Database connection" subtitle="Configured on the server in backend/.env (DATABASE_URL)" />
          <Row label="Database">
            <span className="font-mono text-[13px]">{s?.database.name ?? '…'}</span>
          </Row>
          <Row label="Server">
            <span className="font-mono text-[13px] text-muted">
              {s ? `${s.database.host}:${s.database.port}` : '…'} {health?.database.server_version && `· PostgreSQL ${health.database.server_version.split(' ')[0]}`}
            </span>
          </Row>
          <Row label="User" hint="Password is never sent to the browser">
            <span className="font-mono text-[13px] text-muted">{s?.database.user ?? '…'}</span>
          </Row>
        </Card>

        <Card>
          <CardHeader icon={Palette} title="Appearance" />
          <Row label="Theme">
            <div className="flex gap-2">
              {themes.map((t) => (
                <button
                  key={t.value}
                  onClick={() => setTheme(t.value)}
                  className={clsx(
                    'flex h-9 items-center gap-2 rounded-lg border px-3 text-[13px] transition',
                    theme === t.value ? 'border-accent/50 bg-accent-soft text-fg' : 'border-line bg-panel-2/50 text-muted hover:text-fg',
                  )}
                >
                  <t.icon className="size-3.5" />
                  {t.label}
                </button>
              ))}
            </div>
          </Row>
        </Card>

        <Card>
          <CardHeader icon={User} title="Profile" subtitle="Stored only in this browser" />
          <Row label="Display name">
            <div className="flex max-w-sm gap-2">
              <input value={name} onChange={(e) => setName(e.target.value)} className={input} maxLength={40} />
              <Button
                disabled={name.trim() === profileName}
                onClick={() => {
                  setProfileName(name)
                  toast('success', 'Profile updated')
                }}
              >
                Update
              </Button>
            </div>
          </Row>
        </Card>

        <Card>
          <CardHeader icon={Info} title="About" />
          <Row label="QueryMind AI">
            <span className="text-[13px] text-muted">Version 1.0 · React, FastAPI, PostgreSQL and Ollama · MCA mini project</span>
          </Row>
          <Row label="API documentation">
            <a href="/docs" target="_blank" rel="noreferrer" className="text-[13px] text-accent-fg hover:underline">
              Open Swagger UI
            </a>
          </Row>
        </Card>
      </div>
    </div>
  )
}
