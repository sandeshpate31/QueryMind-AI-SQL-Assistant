import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, getWriteToken, setWriteToken } from '../lib/api'
import { STRINGS, type Strings, type UiLang } from '../lib/i18n'
import type { Health, Schema, WriteStatus } from '../lib/types'

export type Theme = 'dark' | 'light' | 'system'

type Ctx = {
  health: Health | null
  healthError: string | null
  refreshHealth: () => Promise<void>
  schema: Schema | null
  schemaError: string | null
  schemaLoading: boolean
  refreshSchema: (force?: boolean) => Promise<void>
  theme: Theme
  setTheme: (t: Theme) => void
  resolvedTheme: 'dark' | 'light'
  profileName: string
  setProfileName: (n: string) => void
  uiLang: UiLang
  setUiLang: (l: UiLang) => void
  t: Strings
  write: WriteStatus | null
  refreshWrite: () => Promise<void>
  unlockOpen: boolean
  openUnlock: () => void
  closeUnlock: () => void
  unlockWrite: (password: string) => Promise<void>
  lockWrite: () => Promise<void>
  afterDatabaseChange: () => Promise<void>
}

const AppContext = createContext<Ctx | null>(null)

function read(key: string, fallback: string) {
  try {
    return localStorage.getItem(key) ?? fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    return
  }
}

function systemDark() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [health, setHealth] = useState<Health | null>(null)
  const [healthError, setHealthError] = useState<string | null>(null)
  const [schema, setSchema] = useState<Schema | null>(null)
  const [schemaError, setSchemaError] = useState<string | null>(null)
  const [schemaLoading, setSchemaLoading] = useState(true)
  const [theme, setThemeState] = useState<Theme>(() => read('qm-theme', 'dark') as Theme)
  const [profileName, setProfileNameState] = useState(() => read('qm-profile', 'Guest User'))
  const [sysDark, setSysDark] = useState(systemDark)
  const [uiLang, setUiLangState] = useState<UiLang>(() => (read('qm-ui-lang', 'en') === 'hi' ? 'hi' : 'en'))
  const schemaLoaded = useRef(false)
  const [writeStatus, setWrite] = useState<WriteStatus | null>(null)
  const [unlockOpen, setUnlockOpen] = useState(false)

  const refreshWrite = useCallback(async () => {
    try {
      const s = await api.writeStatus()
      if (!s.unlocked && getWriteToken()) setWriteToken(null)
      setWrite(s)
    } catch {
      setWrite(null)
    }
  }, [])

  const refreshHealth = useCallback(async () => {
    try {
      setHealth(await api.health())
      setHealthError(null)
    } catch (e) {
      setHealthError((e as Error).message)
    }
  }, [])

  const refreshSchema = useCallback(async (force = false) => {
    setSchemaLoading(true)
    try {
      setSchema(await api.schema(force))
      setSchemaError(null)
      schemaLoaded.current = true
    } catch (e) {
      setSchemaError((e as Error).message)
    } finally {
      setSchemaLoading(false)
    }
  }, [])

  useEffect(() => {
    refreshHealth()
    refreshSchema()
    refreshWrite()
    const id = setInterval(() => {
      refreshHealth()
      refreshWrite()
    }, 15000)
    return () => clearInterval(id)
  }, [refreshHealth, refreshSchema, refreshWrite])

  const unlockWrite = useCallback(
    async (password: string) => {
      const r = await api.writeUnlock(password)
      setWriteToken(r.token)
      setWrite(r)
      setUnlockOpen(false)
      await refreshHealth()
    },
    [refreshHealth],
  )

  const lockWrite = useCallback(async () => {
    try {
      await api.writeLock()
    } finally {
      setWriteToken(null)
      await Promise.all([refreshWrite(), refreshHealth()])
    }
  }, [refreshWrite, refreshHealth])

  const afterDatabaseChange = useCallback(async () => {
    await Promise.all([refreshSchema(true), refreshHealth()])
  }, [refreshSchema, refreshHealth])

  useEffect(() => {
    if (health?.database.connected && !schemaLoaded.current && !schemaLoading) refreshSchema()
  }, [health?.database.connected, schemaLoading, refreshSchema])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const on = () => setSysDark(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  const resolvedTheme: 'dark' | 'light' = theme === 'system' ? (sysDark ? 'dark' : 'light') : theme

  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolvedTheme === 'dark')
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolvedTheme === 'dark' ? '#08080b' : '#f7f7f9')
  }, [resolvedTheme])

  const setTheme = useCallback((t: Theme) => {
    setThemeState(t)
    write('qm-theme', t)
  }, [])

  const setProfileName = useCallback((n: string) => {
    const name = n.trim() || 'Guest User'
    setProfileNameState(name)
    write('qm-profile', name)
  }, [])

  const setUiLang = useCallback((l: UiLang) => {
    setUiLangState(l)
    write('qm-ui-lang', l)
    document.documentElement.lang = l
  }, [])

  const value = useMemo(
    () => ({
      health,
      healthError,
      refreshHealth,
      schema,
      schemaError,
      schemaLoading,
      refreshSchema,
      theme,
      setTheme,
      resolvedTheme,
      profileName,
      setProfileName,
      uiLang,
      setUiLang,
      t: STRINGS[uiLang],
      write: writeStatus,
      refreshWrite,
      unlockOpen,
      openUnlock: () => setUnlockOpen(true),
      closeUnlock: () => setUnlockOpen(false),
      unlockWrite,
      lockWrite,
      afterDatabaseChange,
    }),
    [health, healthError, refreshHealth, schema, schemaError, schemaLoading, refreshSchema, theme, setTheme, resolvedTheme, profileName, setProfileName, uiLang, setUiLang, writeStatus, refreshWrite, unlockOpen, unlockWrite, lockWrite, afterDatabaseChange],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside AppProvider')
  return ctx
}
