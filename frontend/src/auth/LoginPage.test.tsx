import { act, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { jsonResponse, renderWithProviders } from '../test/render'
import { LoginPage, WAKE_NOTICE_MS } from './LoginPage'

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  fetchMock.mockReset()
})

const isHealth = (input: RequestInfo | URL) => String(input).endsWith('/health')
const loginCalls = () => fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/auth/login'))

function answerLogin(response: () => Promise<Response>) {
  fetchMock.mockImplementation(input => (isHealth(input) ? Promise.resolve(jsonResponse({ status: 'ok' })) : response()))
}

function fillAndSubmit() {
  fireEvent.change(screen.getByLabelText('Usuário'), { target: { value: 'atendente.demo' } })
  fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-qualquer-123' } })
  fireEvent.click(screen.getByRole('button', { name: /Entrar/ }))
}

describe('LoginPage', () => {
  it('avisa que o servidor está acordando depois de 3 s sem resposta', async () => {
    answerLogin(() => new Promise(() => {}))
    renderWithProviders(<LoginPage />, { route: '/login', path: '/login' })
    fillAndSubmit()

    expect(screen.queryByText('Acordando o servidor')).not.toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(WAKE_NOTICE_MS - 100)
    })
    expect(screen.queryByText('Acordando o servidor')).not.toBeInTheDocument()
    await act(async () => {
      vi.advanceTimersByTime(200)
    })
    expect(screen.getByText('Acordando o servidor')).toBeInTheDocument()
  })

  it('mostra a contagem do Retry-After e bloqueia novas tentativas no 429', async () => {
    answerLogin(() =>
      Promise.resolve(jsonResponse({ detail: 'Muitas tentativas' }, { status: 429, headers: { 'Retry-After': '5' } })),
    )
    renderWithProviders(<LoginPage />, { route: '/login', path: '/login' })
    fillAndSubmit()

    expect(await screen.findByRole('button', { name: 'Aguarde 5 s' })).toBeDisabled()
    expect(screen.getByText('Muitas tentativas')).toBeInTheDocument()

    await act(async () => {
      vi.advanceTimersByTime(2100)
    })
    expect(screen.getByRole('button', { name: 'Aguarde 3 s' })).toBeDisabled()

    await act(async () => {
      vi.advanceTimersByTime(3500)
    })
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeEnabled()
    expect(screen.queryByText('Muitas tentativas')).not.toBeInTheDocument()
    expect(loginCalls()).toHaveLength(1)
  })

  it('diz apenas que usuário ou senha estão incorretos no 401', async () => {
    answerLogin(() => Promise.resolve(jsonResponse({ detail: 'Credenciais inválidas' }, { status: 401 })))
    renderWithProviders(<LoginPage />, { route: '/login', path: '/login' })
    fillAndSubmit()
    expect(await screen.findByText('Usuário ou senha incorretos.')).toBeInTheDocument()
  })

  it('valida campos vazios sem chamar a API', () => {
    answerLogin(() => Promise.resolve(jsonResponse({})))
    renderWithProviders(<LoginPage />, { route: '/login', path: '/login' })
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(screen.getByText('Informe usuário e senha.')).toBeInTheDocument()
    expect(loginCalls()).toHaveLength(0)
  })

  it('preenche a conta de demonstração e leva o foco à senha', () => {
    answerLogin(() => Promise.resolve(jsonResponse({})))
    renderWithProviders(<LoginPage />, { route: '/login', path: '/login' })
    fireEvent.click(screen.getByRole('button', { name: /Atendente/ }))
    expect(screen.getByLabelText('Usuário')).toHaveValue('atendente.demo')
    expect(screen.getByLabelText('Senha')).toHaveFocus()
  })
})
