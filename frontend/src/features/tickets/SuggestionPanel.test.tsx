import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TICKET_ID, agentSession, jsonResponse, renderWithProviders, suggestionEvent } from '../../test/render'
import { pendingSuggestion } from './queries'
import { SuggestionPanel } from './SuggestionPanel'

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => vi.stubGlobal('fetch', fetchMock))
afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

function renderPanel(pending = pendingSuggestion([suggestionEvent()])) {
  const onDone = vi.fn<(message: string) => void>()
  renderWithProviders(<SuggestionPanel ticketId={TICKET_ID} pending={pending} onDone={onDone} />, {
    session: agentSession,
  })
  return onDone
}

describe('SuggestionPanel', () => {
  it('explica quando não há artigo de origem e mantém a resposta manual', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ status: 'sem_fonte', suggestion: null }))
    renderPanel(null)
    fireEvent.click(screen.getByRole('button', { name: 'Gerar sugestão' }))
    expect(await screen.findByText('Nenhum artigo correspondente')).toBeInTheDocument()
    expect(screen.getByText(/Escreva a resposta manualmente/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument()
  })

  it('explica quando o provedor está indisponível', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ status: 'indisponivel', suggestion: null }))
    renderPanel(null)
    fireEvent.click(screen.getByRole('button', { name: 'Gerar sugestão' }))
    expect(await screen.findByText('Serviço de sugestões indisponível')).toBeInTheDocument()
    expect(screen.getByText(/resposta manual abaixo continua disponível/)).toBeInTheDocument()
  })

  it('cita o artigo e marca a sugestão simulada', () => {
    renderPanel()
    const card = screen.getByRole('article', { name: 'Sugestão pendente de revisão' })
    expect(card).toHaveTextContent('VPN')
    expect(card).toHaveTextContent('Rede')
    expect(screen.getByText('Sugestão simulada')).toBeInTheDocument()
  })

  it('não mostra o selo quando a sugestão vem de um provedor real', () => {
    renderPanel(pendingSuggestion([suggestionEvent({ data: { ...suggestionEvent().data, simulada: false } })]))
    expect(screen.queryByText('Sugestão simulada')).not.toBeInTheDocument()
  })

  it('envia só a decisão ao aceitar e o texto ao publicar a versão editada', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: 11, kind: 'decisao', actor: 'a', at: '', data: {} }))
    const onDone = renderPanel()

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    const editor = screen.getByLabelText('Editar antes de publicar')
    fireEvent.change(editor, { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Publicar versão editada' }))
    expect(await screen.findByText(/Informe/)).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()

    fireEvent.change(editor, { target: { value: '  Reconecte a VPN pelo portal interno.  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Publicar versão editada' }))
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(expect.stringMatching(/Versão editada publicada/)))

    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toMatch(new RegExp(`/tickets/${TICKET_ID}/suggestions/10/decision$`))
    expect(JSON.parse(String(init?.body))).toEqual({ decision: 'editada', text: 'Reconecte a VPN pelo portal interno.' })
  })

  it('explica o conflito quando a sugestão já foi revisada', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ detail: 'Sugestão já revisada' }, { status: 409 }))
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Aceitar e publicar' }))
    expect(await screen.findByText('O chamado mudou')).toBeInTheDocument()
  })
})

describe('pendingSuggestion', () => {
  it('ignora sugestões que já receberam decisão', () => {
    const decided = { id: 12, kind: 'decisao', actor: 'a', at: '', data: { suggestion_id: 10, decision: 'descartada' } }
    expect(pendingSuggestion([suggestionEvent(), decided])).toBeNull()
    expect(pendingSuggestion([suggestionEvent(), decided, suggestionEvent({ id: 13 })])?.id).toBe(13)
    expect(pendingSuggestion(undefined)).toBeNull()
  })
})

describe('ação primária única', () => {
  it('rebaixa "Publicar resposta" a secundário enquanto há sugestão ativa', async () => {
    const { ReplyComposer } = await import('./Workspace')
    const { makeTicket: ticketFixture } = await import('../../test/render')
    renderWithProviders(<ReplyComposer ticket={ticketFixture()} onDone={() => undefined} demoted />, { session: agentSession })
    expect(screen.getByRole('button', { name: 'Publicar resposta' }).className).toMatch(/secondary/)
  })
})
