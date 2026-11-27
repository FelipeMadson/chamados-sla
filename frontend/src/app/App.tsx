import { lazy, Suspense, type ReactNode } from 'react'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { useSession } from '../auth/context'
import { LoginPage } from '../auth/LoginPage'
import { AppShell } from '../components/AppShell'
import { EmptyState } from '../components/States'
import ui from '../components/ui.module.css'
import { ArticlesPage } from '../features/articles/ArticlesPage'
import { NewTicketPage } from '../features/tickets/NewTicketPage'
import { QueuePage } from '../features/tickets/QueuePage'
import { TicketPage } from '../features/tickets/TicketPage'
import { DEMO } from '../lib/api'
import type { Role } from '../lib/types'

// Só existe no build da demonstração: o import dinâmico sob DEMO é removido do build normal.
const DemoBanner = DEMO ? lazy(() => import('virtual:demo/banner')) : null

function RequireAuth({ children }: { children: ReactNode }) {
  const { session, signOutReason } = useSession()
  const location = useLocation()
  if (!session) {
    // Quem saiu de propósito volta ao início; quem perdeu a sessão retoma de onde estava.
    const state = signOutReason === 'manual' ? null : { from: location.pathname + location.search }
    return <Navigate to="/login" replace state={state} />
  }
  return children
}

function RequireRole({ allow, children }: { allow: Role; children: ReactNode }) {
  const { session } = useSession()
  if (session?.role !== allow) {
    return (
      <>
        <h1 className="visually-hidden">Acesso restrito</h1>
        <EmptyState
          title="Esta área não faz parte do seu perfil"
          icon={<ShieldAlert size={20} />}
          action={
            <Link to="/" className={`${ui.button} ${ui.secondary}`}>
              Voltar ao início
            </Link>
          }
        >
          {allow === 'atendente'
            ? 'A base de conhecimento é usada pela equipe de atendimento.'
            : 'Somente solicitantes abrem chamados por aqui.'}
        </EmptyState>
      </>
    )
  }
  return children
}

function NotFound() {
  return (
    <>
      <h1 className="visually-hidden">Página não encontrada</h1>
      <EmptyState
        title="Página não encontrada"
        action={
          <Link to="/" className={`${ui.button} ${ui.secondary}`}>
            Voltar ao início
          </Link>
        }
      >
        O endereço pode ter mudado ou estar incompleto.
      </EmptyState>
    </>
  )
}

export function App() {
  return (
    <>
      {DemoBanner && (
        <Suspense fallback={null}>
          <DemoBanner />
        </Suspense>
      )}
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route index element={<QueuePage />} />
          <Route
            path="chamados/novo"
            element={
              <RequireRole allow="solicitante">
                <NewTicketPage />
              </RequireRole>
            }
          />
          <Route path="chamados/:id" element={<TicketPage />} />
          <Route
            path="base"
            element={
              <RequireRole allow="atendente">
                <ArticlesPage />
              </RequireRole>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </>
  )
}
