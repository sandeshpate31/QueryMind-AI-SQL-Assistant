import clsx from 'clsx'
import { Bot, ChevronRight, Database, Lock, LockOpen, Monitor, Moon, Sun } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useApp, type Theme } from '../../context/AppContext'
import { initials } from '../../lib/format'
import { StatusDot } from '../ui'
import { DatabaseMenu } from './DatabaseMenu'
import { TOOLS } from './Sidebar'

function Pill({ to, state, icon: Icon, label, value, title }: {
  to: string
  state: 'ok' | 'warn' | 'bad' | 'idle'
  icon: typeof Database
  label: string
  value: string
  title?: string
}) {
  return (
    <Link
      to={to}
      title={title}
      className="focus-ring hidden h-8 items-center gap-2 rounded-lg border border-line bg-panel-2/70 px-2.5 text-xs transition hover:border-line-strong md:flex"
    >
      <StatusDot state={state} />
      <Icon className="size-3.5 text-subtle" />
      <span className="text-subtle">{label}</span>
      <span className="max-w-[160px] truncate font-medium text-fg">{value}</span>
    </Link>
  )
}

const THEMES: { value: Theme; icon: typeof Sun; label: string }[] = [
  { value: 'light', icon: Sun, label: 'Light' },
  { value: 'dark', icon: Moon, label: 'Dark' },
  { value: 'system', icon: Monitor, label: 'System' },
]

export function Topbar() {
  const { health, healthError, theme, setTheme, profileName, t, uiLang, setUiLang, write, openUnlock, lockWrite } = useApp()
  const { pathname } = useLocation()
  const tool = TOOLS.find((n) => pathname.startsWith(n.to))
  const pageLabel = pathname.startsWith('/help') ? t.help : tool ? t[tool.key] : t.chat

  const ai = health?.ollama
  const aiState = healthError ? 'bad' : !ai ? 'idle' : !ai.online ? 'bad' : ai.model_available ? 'ok' : 'warn'

  return (
    <header className="glass sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-line px-5">
      <div className="flex min-w-0 items-center gap-1.5 text-[13px]">
        <span className="truncate text-subtle">{health?.workspace ?? 'Workspace'}</span>
        <ChevronRight className="size-3.5 text-subtle/60" />
        <span className="truncate font-medium text-fg">{pageLabel}</span>
      </div>

      <div className="ml-auto flex items-center gap-2">
        <DatabaseMenu />
        <Pill
          to="/settings"
          state={aiState}
          icon={Bot}
          label="Ollama"
          value={healthError ? 'Unknown' : ai ? (ai.online ? ai.model : 'Offline') : 'Checking…'}
          title={ai?.error ?? (ai?.online ? `${t.tipAi}\nOllama ${ai.version ?? ''} at ${ai.host}` : t.tipAi)}
        />

        {write?.configured &&
          (write.unlocked ? (
            <button
              onClick={lockWrite}
              title={write.expires_at ? t.tipWriteOn + '\n' + t.unlockedUntil.replace('{time}', new Date(write.expires_at * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })) : ''}
              className="focus-ring flex h-8 items-center gap-1.5 rounded-lg border border-warn/40 bg-warn/10 px-2.5 text-xs font-medium text-warn transition hover:bg-warn/15"
            >
              <LockOpen className="size-3.5" />
              {t.writeMode}
              <span className="text-warn/70">· {t.lockNow}</span>
            </button>
          ) : (
            <button
              onClick={openUnlock}
              title={t.tipReadOnly}
              className="focus-ring flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel-2/70 px-2.5 text-xs text-muted transition hover:text-fg"
            >
              <Lock className="size-3.5" />
              <span className="hidden xl:inline">{t.writeMode}</span>
            </button>
          ))}

        <div className="mx-1 hidden h-5 w-px bg-line-strong md:block" />

        <div className="flex rounded-lg border border-line bg-panel-2/70 p-0.5" title={uiLang === 'en' ? 'Language of the app screens' : 'ऐप स्क्रीन की भाषा'}>
          {(['en', 'hi'] as const).map((l) => (
            <button
              key={l}
              onClick={() => setUiLang(l)}
              className={clsx(
                'focus-ring h-7 rounded-md px-2 text-xs font-medium transition',
                uiLang === l ? 'bg-elevated text-fg shadow-sm ring-1 ring-line-strong' : 'text-subtle hover:text-fg',
              )}
            >
              {l === 'en' ? 'EN' : 'हिं'}
            </button>
          ))}
        </div>

        <div className="flex rounded-lg border border-line bg-panel-2/70 p-0.5">
          {THEMES.map((t) => (
            <button
              key={t.value}
              onClick={() => setTheme(t.value)}
              title={`${t.label} theme`}
              className={clsx(
                'focus-ring grid size-7 place-items-center rounded-md transition',
                theme === t.value ? 'bg-elevated text-fg shadow-sm ring-1 ring-line-strong' : 'text-subtle hover:text-fg',
              )}
            >
              <t.icon className="size-3.5" />
            </button>
          ))}
        </div>

        <Link
          to="/settings"
          title={profileName}
          className="focus-ring grid size-8 place-items-center rounded-full bg-gradient-to-br from-indigo-500 to-blue-500 text-[11px] font-semibold text-white ring-2 ring-line"
        >
          {initials(profileName)}
        </Link>
      </div>
    </header>
  )
}
