import clsx from 'clsx'
import { BarChart3, ChevronDown, CircleHelp, CodeXml, Database, History, MessageSquare, Plus, Settings, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useApp } from '../../context/AppContext'
import { useChats } from '../../context/ChatContext'
import { initials } from '../../lib/format'
import { Logo } from './Logo'

export const TOOLS = [
  { to: '/editor', key: 'editor', icon: CodeXml, short: 'E', tip: 'Write and run your own SQL with suggestions (Alt+E)' },
  { to: '/explorer', key: 'explorer', icon: Database, short: 'X', tip: 'See every table, its columns and how tables link (Alt+X)' },
  { to: '/history', key: 'history', icon: History, short: 'H', tip: 'Every query that ran, with time and status (Alt+H)' },
  { to: '/analytics', key: 'analytics', icon: BarChart3, short: 'A', tip: 'Charts about query usage and AI speed (Alt+A)' },
  { to: '/settings', key: 'settings', icon: Settings, short: 'S', tip: 'AI model, limits, Write mode password and databases (Alt+S)' },
] as const

export function Sidebar() {
  const { profileName, health, t } = useApp()
  const { conversations, activeId, newChat, select, remove } = useChats()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [toolsOpen, setToolsOpen] = useState(() => pathname !== '/')

  const goChat = (id: string | null) => {
    if (id) select(id)
    else newChat()
    navigate('/')
  }

  return (
    <aside className="hidden w-[260px] shrink-0 flex-col border-r border-line bg-panel/60 lg:flex">
      <div className="flex h-14 items-center gap-2.5 px-4">
        <Logo className="size-7" />
        <div className="text-[15px] font-semibold tracking-tight">
          QueryMind <span className="gradient-text">AI</span>
        </div>
      </div>

      <div className="px-3 pt-1">
        <button
          onClick={() => goChat(null)}
          className="flex h-9 w-full items-center gap-2 rounded-lg border border-line-strong bg-panel-2 px-3 text-[13px] font-medium transition hover:border-accent/40"
        >
          <Plus className="size-4 text-accent" />
          {t.newChat}
        </button>
      </div>

      <div className="mt-4 px-5 pb-1.5 text-[10.5px] font-medium tracking-wider text-subtle uppercase">{t.recent}</div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2">
        {!conversations.length && <div className="px-3 py-2 text-xs text-subtle">{t.noChats}</div>}
        {conversations.map((c) => (
          <div
            key={c.id}
            className={clsx(
              'group flex items-center rounded-lg transition',
              pathname === '/' && activeId === c.id ? 'bg-panel-2 text-fg' : 'text-muted hover:bg-panel-2/60 hover:text-fg',
            )}
          >
            <button onClick={() => goChat(c.id)} className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left text-[13px]">
              <MessageSquare className="size-3.5 shrink-0 text-subtle" />
              <span className="truncate">{c.title}</span>
            </button>
            <button onClick={() => remove(c.id)} className="mr-1.5 hidden rounded p-1 text-subtle group-hover:block hover:text-bad" title={t.delete}>
              <Trash2 className="size-3.5" />
            </button>
          </div>
        ))}
      </div>

      <div className="px-2 pb-1">
        <NavLink
          to="/help"
          data-tip="How to use QueryMind, with examples you can click (Alt+Q)"
          className={({ isActive }) =>
            clsx('flex h-8 items-center gap-2.5 rounded-lg px-3 text-[13px] transition', isActive ? 'bg-panel-2 text-fg' : 'text-muted hover:bg-panel-2/60 hover:text-fg')
          }
        >
          <CircleHelp className="size-3.5 text-accent" />
          {t.help}
        </NavLink>
      </div>
      <div className="border-t border-line px-2 pt-2">
        <button onClick={() => setToolsOpen((o) => !o)} className="flex w-full items-center gap-2 px-3 py-1.5 text-[11px] font-medium tracking-wider text-subtle uppercase hover:text-muted">
          {t.tools}
          <ChevronDown className={clsx('ml-auto size-3.5 transition', !toolsOpen && '-rotate-90')} />
        </button>
        {toolsOpen && (
          <div className="pb-1">
            {TOOLS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                data-tip={item.tip}
                className={({ isActive }) =>
                  clsx('flex h-8 items-center gap-2.5 rounded-lg px-3 text-[13px] transition', isActive ? 'bg-panel-2 text-fg' : 'text-muted hover:bg-panel-2/60 hover:text-fg')
                }
              >
                <item.icon className="size-3.5 text-subtle" />
                {t[item.key]}
              </NavLink>
            ))}
          </div>
        )}
      </div>

      <div className="m-2 mt-1 flex items-center gap-2.5 rounded-xl px-2 py-2">
        <div className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-indigo-500 to-blue-500 text-[11px] font-semibold text-white">{initials(profileName)}</div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12.5px] font-medium">{profileName}</div>
          <div className="truncate text-[11px] text-subtle">{health?.workspace ?? 'Local workspace'}</div>
        </div>
      </div>
    </aside>
  )
}
