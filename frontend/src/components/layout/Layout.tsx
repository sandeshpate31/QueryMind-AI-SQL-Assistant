import { AnimatePresence, motion } from 'framer-motion'
import { useEffect } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Sidebar, TOOLS } from './Sidebar'
import { GlobalTips } from '../Tips'
import { UnlockDialog } from '../UnlockDialog'
import { Topbar } from './Topbar'

export function Layout() {
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return
      const k = e.key.toUpperCase()
      const item = k === 'C' ? { to: '/' } : k === 'Q' ? { to: '/help' } : TOOLS.find((n) => n.short === k)
      if (item) {
        e.preventDefault()
        navigate(item.to)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate])

  return (
    <div className="ambient flex h-full">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main className={location.pathname === '/' ? 'min-h-0 flex-1 overflow-hidden' : 'scroll-thin flex-1 overflow-y-auto'}>
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.08 } }}
              transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
              className={location.pathname === '/' ? 'h-full' : 'mx-auto w-full max-w-[1480px] px-6 py-6'}
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <UnlockDialog />
      <GlobalTips />
    </div>
  )
}
