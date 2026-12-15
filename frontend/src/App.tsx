import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from './components/layout/Layout'
import { Spinner } from './components/ui'
import { AppProvider } from './context/AppContext'
import { ChatProvider } from './context/ChatContext'
import { ToastProvider } from './context/ToastContext'
import Analytics from './pages/Analytics'
import Chat from './pages/Chat'
import Explorer from './pages/Explorer'
import Help from './pages/Help'
import HistoryPage from './pages/HistoryPage'
import SettingsPage from './pages/SettingsPage'

const SqlEditorPage = lazy(() => import('./pages/SqlEditorPage'))

function Loading() {
  return (
    <div className="grid h-64 place-items-center">
      <Spinner className="size-5 text-subtle" />
    </div>
  )
}

export default function App() {
  return (
    <AppProvider>
      <ToastProvider>
        <ChatProvider>
        <BrowserRouter>
          <Suspense fallback={<Loading />}>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<Chat />} />
                <Route path="editor" element={<SqlEditorPage />} />
                <Route path="explorer" element={<Explorer />} />
                <Route path="history" element={<HistoryPage />} />
                <Route path="analytics" element={<Analytics />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="help" element={<Help />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </Suspense>
        </BrowserRouter>
        </ChatProvider>
      </ToastProvider>
    </AppProvider>
  )
}
