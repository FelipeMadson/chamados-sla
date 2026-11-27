import { beforeEach, describe, expect, it } from 'vitest'
import { ApiError } from '../lib/api'
import type { Ticket, TicketEvent, Token } from '../lib/types'
import { DEMO_PASSWORD } from './credentials'
import { demoRequest, resetDemo } from './server'

async function signIn(login = 'atendente.demo') {
  const token = await demoRequest<Token>('/auth/login', { body: { login, password: DEMO_PASSWORD } })
  return token.access_token
}

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise
  } catch (error) {
    if (error instanceof ApiError) return error
    throw error
  }
  throw new Error('A chamada deveria ter falhado')
}

beforeEach(() => resetDemo())

describe('API simulada', () => {
  it('autentica só as duas contas de demonstração', async () => {
    const token = await demoRequest<Token>('/auth/login', {
      body: { login: 'atendente.demo', password: DEMO_PASSWORD },
    })
    expect(token).toMatchObject({ token_type: 'bearer', expires_in: 900, role: 'atendente' })

    const wrongPassword = await failure(
      demoRequest('/auth/login', { body: { login: 'atendente.demo', password: 'errada' } }),
    )
    const unknownUser = await failure(
      demoRequest('/auth/login', { body: { login: 'toString', password: DEMO_PASSWORD } }),
    )
    expect([wrongPassword.status, unknownUser.status]).toEqual([401, 401])
  })

  it('lista a fila por prazo com os três estados de SLA da seed', async () => {
    const token = await signIn()
    const queue = await demoRequest<Ticket[]>('/tickets', { token })
    expect(queue).toHaveLength(4)
    expect(queue.map(ticket => ticket.sla.state).sort()).toEqual(['em_risco', 'em_risco', 'estourado', 'no_prazo'])
    expect(queue[0]?.sla.state).toBe('estourado')
  })

  it('percorre abrir, assumir, sugerir, aceitar e encerrar', async () => {
    const token = await signIn()
    const [first] = await demoRequest<Ticket[]>('/tickets', { token })
    const id = first!.id

    const assigned = await demoRequest<Ticket>(`/tickets/${id}/assign`, { token, body: {} })
    expect(assigned.status).toBe('atribuido')

    const result = await demoRequest<{ status: string; suggestion: TicketEvent }>(`/tickets/${id}/suggestions`, {
      token,
      body: {},
    })
    expect(result.status).toBe('ok')
    expect(result.suggestion.data).toMatchObject({ article_title: 'VPN', simulada: true })

    await demoRequest(`/tickets/${id}/suggestions/${result.suggestion.id}/decision`, {
      token,
      body: { decision: 'aceita' },
    })
    const closed = await demoRequest<Ticket>(`/tickets/${id}/close`, { token, body: {} })
    expect(closed.status).toBe('encerrado')
    expect(closed.closed).not.toBeNull()
  })

  it('responde 409 quando a transição não se aplica', async () => {
    const token = await signIn()
    const [first] = await demoRequest<Ticket[]>('/tickets', { token })
    const id = first!.id
    await demoRequest(`/tickets/${id}/assign`, { token, body: {} })

    const again = await failure(demoRequest(`/tickets/${id}/assign`, { token, body: {} }))
    const early = await failure(demoRequest(`/tickets/${id}/close`, { token, body: {} }))
    expect([again.status, early.status]).toEqual([409, 409])
  })

  it('esconde sugestões do solicitante e bloqueia ações de atendente', async () => {
    const agent = await signIn()
    const requester = await signIn('solicitante.demo')
    const [first] = await demoRequest<Ticket[]>('/tickets', { token: agent })
    const id = first!.id
    await demoRequest(`/tickets/${id}/assign`, { token: agent, body: {} })
    await demoRequest(`/tickets/${id}/suggestions`, { token: agent, body: {} })

    const events = await demoRequest<TicketEvent[]>(`/tickets/${id}/events`, { token: requester })
    expect(events.map(event => event.kind)).toEqual(['aberto', 'atribuido'])
    const denied = await failure(demoRequest(`/tickets/${id}/assign`, { token: requester, body: {} }))
    expect(denied.status).toBe(403)
  })
})
