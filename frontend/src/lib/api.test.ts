import { afterEach, describe, expect, it, vi } from 'vitest'
import { jsonResponse } from '../test/render'
import { ApiError, request, resolveApiUrl, tokenSubject } from './api'

const fetchMock = vi.fn<typeof fetch>()

afterEach(() => {
  fetchMock.mockReset()
  vi.unstubAllGlobals()
})

function stubFetch() {
  vi.stubGlobal('fetch', fetchMock)
}

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.then(
    () => null,
    (cause: unknown) => cause,
  )
  expect(error).toBeInstanceOf(ApiError)
  return error as ApiError
}

describe('request', () => {
  it('envia o token só no cabeçalho, sem cookies nem referrer', async () => {
    stubFetch()
    fetchMock.mockResolvedValue(jsonResponse([]))
    await request('/tickets', { token: 'abc' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('http://127.0.0.1:8000/api/v1/tickets')
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer abc')
    expect(init).toMatchObject({ method: 'GET', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' })
  })

  it('lê Retry-After do 429 e limita valores absurdos', async () => {
    stubFetch()
    fetchMock.mockResolvedValueOnce(jsonResponse({ detail: 'x' }, { status: 429, headers: { 'Retry-After': '17' } }))
    expect((await failure(request('/auth/login', { body: {} }))).retryAfter).toBe(17)

    fetchMock.mockResolvedValueOnce(jsonResponse({ detail: 'x' }, { status: 429, headers: { 'Retry-After': '999999' } }))
    expect((await failure(request('/auth/login', { body: {} }))).retryAfter).toBe(3600)

    fetchMock.mockResolvedValueOnce(jsonResponse({ detail: 'x' }, { status: 429 }))
    expect((await failure(request('/auth/login', { body: {} }))).retryAfter).toBe(60)
  })

  it('expõe os campos inválidos do 422 sem repetir o texto do servidor', async () => {
    stubFetch()
    fetchMock.mockResolvedValue(
      jsonResponse(
        { detail: 'Dados inválidos', fields: [{ loc: ['body', 'title'], type: 'string_too_long' }, 'lixo'] },
        { status: 422 },
      ),
    )
    const error = await failure(request('/tickets', { body: {} }))
    expect(error.status).toBe(422)
    expect(error.fields).toEqual([{ loc: ['body', 'title'], type: 'string_too_long' }])
    expect(error.message).toMatch(/Revise os campos/)
  })

  it('converte falha de rede em status 0 com mensagem em português', async () => {
    stubFetch()
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const error = await failure(request('/tickets'))
    expect(error.status).toBe(0)
    expect(error.message).toMatch(/Não foi possível conectar/)
  })

  it.each([
    [403, /permissão/],
    [404, /Não encontramos/],
    [409, /mudou/],
    [500, /não conseguiu concluir/],
  ])('mensagem para %i', async (status, message) => {
    stubFetch()
    fetchMock.mockResolvedValue(jsonResponse({ detail: 'interno' }, { status }))
    expect((await failure(request('/tickets/x'))).message).toMatch(message)
  })
})

describe('tokenSubject', () => {
  it('lê o sub de um JWT e tolera tokens malformados', () => {
    const payload = btoa(JSON.stringify({ sub: 'user-1', role: 'atendente' })).replace(/=+$/, '')
    expect(tokenSubject(`h.${payload}.s`)).toBe('user-1')
    expect(tokenSubject('sem-pontos')).toBeNull()
    expect(tokenSubject('h.%%%.s')).toBeNull()
  })
})

describe('resolveApiUrl', () => {
  it('falha em produção sem VITE_API_URL', () => {
    expect(() => resolveApiUrl(undefined, true)).toThrow(/VITE_API_URL/)
  })
  it('usa o loopback só em desenvolvimento e remove a barra final', () => {
    expect(resolveApiUrl(undefined, false)).toBe('http://127.0.0.1:8000')
    expect(resolveApiUrl('https://api.exemplo.dev/', true)).toBe('https://api.exemplo.dev')
  })
})
