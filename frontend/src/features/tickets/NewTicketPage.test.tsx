import { fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { REQUESTER_ID, jsonResponse, makeTicket, renderWithProviders } from '../../test/render'
import type { Session } from '../../auth/context'
import { NewTicketPage } from './NewTicketPage'

const fetchMock = vi.fn<typeof fetch>()
const requesterSession: Session = {
  token: 'token-de-teste',
  role: 'solicitante',
  login: 'solicitante.demo',
  userId: REQUESTER_ID,
  expiresAt: Date.now() + 15 * 60_000,
}

beforeEach(() => vi.stubGlobal('fetch', fetchMock))
afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

function renderPage() {
  return renderWithProviders(<NewTicketPage />, { session: requesterSession, route: '/chamados/novo', path: '/chamados/novo' })
}

describe('NewTicketPage', () => {
  it('valida antes de enviar e leva o foco ao primeiro campo inválido', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir chamado' }))
    expect(screen.getByLabelText('Título')).toHaveFocus()
    expect(screen.getByLabelText('Título')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Informe um título.')).toBeInTheDocument()
    expect(screen.getByText('Informe uma descrição.')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('aplica o limite de 160 caracteres do título', () => {
    renderPage()
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'x'.repeat(161) } })
    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'Detalhes do problema.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abrir chamado' }))
    expect(screen.getByText(/no máximo 160 caracteres/)).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('envia os dados aparados com a prioridade escolhida', async () => {
    fetchMock.mockResolvedValue(jsonResponse(makeTicket({ status: 'aberto', assignee: null }), { status: 201 }))
    renderPage()
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: '  Impressora do 3º andar offline ' } })
    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'A fila mostra erro desde cedo.' } })
    fireEvent.click(screen.getByRole('radio', { name: /Baixa/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Abrir chamado' }))

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toMatch(/\/api\/v1\/tickets$/)
    expect(JSON.parse(String(init?.body))).toEqual({
      title: 'Impressora do 3º andar offline',
      description: 'A fila mostra erro desde cedo.',
      priority: 'baixa',
    })
  })

  it('mostra no campo o que a API recusou (422)', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ detail: 'Dados inválidos', fields: [{ loc: ['body', 'title'], type: 'string_too_long' }] }, { status: 422 }),
    )
    renderPage()
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Título válido' } })
    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'Descrição válida.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Abrir chamado' }))
    expect(await screen.findByText(/A API recusou o título/)).toBeInTheDocument()
  })
})
