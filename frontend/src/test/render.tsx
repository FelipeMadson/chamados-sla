import type { ReactElement } from 'react'
import { render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { vi } from 'vitest'
import { SessionContext, type Session, type SessionValue } from '../auth/context'
import type { Ticket, TicketEvent } from '../lib/types'

export const AGENT_ID = '11111111-1111-4111-8111-111111111111'
export const REQUESTER_ID = '22222222-2222-4222-8222-222222222222'
export const TICKET_ID = '33333333-3333-4333-8333-333333333333'

export const agentSession: Session = {
  token: 'token-de-teste',
  role: 'atendente',
  login: 'atendente.demo',
  userId: AGENT_ID,
  expiresAt: Date.now() + 15 * 60_000,
}

interface Options {
  session?: Session | null
  route?: string
  path?: string
}

export function renderWithProviders(ui: ReactElement, { session = null, route = '/teste', path = '/teste' }: Options = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const value: SessionValue = {
    session,
    signOutReason: null,
    signIn: vi.fn<SessionValue['signIn']>(),
    signOut: vi.fn<SessionValue['signOut']>(),
  }
  const result = render(
    <QueryClientProvider client={client}>
      <SessionContext.Provider value={value}>
        <MemoryRouter initialEntries={[route]}>
          <Routes>
            <Route path={path} element={ui} />
            <Route path="/" element={<p>Início</p>} />
          </Routes>
        </MemoryRouter>
      </SessionContext.Provider>
    </QueryClientProvider>,
  )
  return { ...result, client, session: value }
}

export function jsonResponse(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    ...init,
    headers: { 'Content-Type': 'application/json', ...init.headers },
  })
}

export function makeTicket(overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: TICKET_ID,
    owner: REQUESTER_ID,
    assignee: AGENT_ID,
    title: 'VPN não conecta no home office',
    description: 'A conexão cai depois de alguns segundos.',
    priority: 'alta',
    status: 'atribuido',
    created: '2026-11-26T12:00:00Z',
    deadline: '2026-11-26T16:00:00Z',
    closed: null,
    sla: { seconds_remaining: 3 * 3600, state: 'no_prazo' },
    ...overrides,
  }
}

export function suggestionEvent(overrides: Partial<TicketEvent> = {}): TicketEvent {
  return {
    id: 10,
    kind: 'sugestao',
    actor: AGENT_ID,
    at: '2026-11-26T12:10:00Z',
    data: {
      text: 'Olá! Conforme o artigo VPN, reconecte a VPN e confirme o perfil de acesso no portal interno.',
      article_id: 1,
      article_title: 'VPN',
      category: 'Rede',
      simulada: true,
    },
    ...overrides,
  }
}
