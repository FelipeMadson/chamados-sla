import type { Token } from './types'

const DEFAULT_TIMEOUT_MS = 95_000

export const DEV_API_URL = 'http://127.0.0.1:8000'

/** Em produção a URL da API é obrigatória: não há fallback silencioso para o loopback. */
export function resolveApiUrl(configured: string | undefined, production: boolean): string {
  if (!configured && production) {
    throw new Error('VITE_API_URL não definida: configure a URL da API antes de gerar o build de produção.')
  }
  return (configured || DEV_API_URL).replace(/\/+$/, '')
}

/** Demonstração no navegador (GitHub Pages): a API é simulada em memória e nenhuma rede é usada. */
export const DEMO = import.meta.env.VITE_DEMO === 'true'

export const API_URL = DEMO ? '' : resolveApiUrl(import.meta.env.VITE_API_URL, import.meta.env.PROD)

export interface FieldIssue {
  loc: (string | number)[]
  type: string
}

export class ApiError extends Error {
  readonly status: number
  readonly retryAfter: number
  readonly fields: FieldIssue[]

  constructor(message: string, status: number, retryAfter = 0, fields: FieldIssue[] = []) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.retryAfter = retryAfter
    this.fields = fields
  }
}

const STATUS_MESSAGES: Record<number, string> = {
  401: 'Sua sessão expirou ou as credenciais são inválidas.',
  403: 'Seu perfil não tem permissão para esta ação.',
  404: 'Não encontramos este recurso ou ele não pertence à sua conta.',
  409: 'O chamado mudou desde a última atualização e esta ação não se aplica mais.',
  422: 'Alguns dados não foram aceitos. Revise os campos e tente novamente.',
  429: 'Muitas tentativas em pouco tempo.',
}

export function messageFor(status: number): string {
  if (status === 0) return 'Não foi possível conectar à central. Verifique sua conexão e tente novamente.'
  return STATUS_MESSAGES[status] ?? 'A central não conseguiu concluir a solicitação. Tente novamente em instantes.'
}

function parseRetryAfter(value: string | null): number {
  const seconds = Number(value)
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(Math.ceil(seconds), 3600)
  return 60
}

async function readFields(response: Response): Promise<FieldIssue[]> {
  try {
    const body: unknown = await response.json()
    if (body && typeof body === 'object' && 'fields' in body && Array.isArray(body.fields)) {
      return body.fields.filter(
        (item): item is FieldIssue => !!item && typeof item === 'object' && Array.isArray(item.loc),
      )
    }
  } catch {
    // Corpo ausente ou inválido: a mensagem por status basta.
  }
  return []
}

export interface RequestOptions {
  token?: string
  body?: unknown
  signal?: AbortSignal
  timeoutMs?: number
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (DEMO) {
    const { demoRequest } = await import('virtual:demo/server')
    return demoRequest<T>(path, options)
  }
  const headers = new Headers({ Accept: 'application/json' })
  if (options.token) headers.set('Authorization', `Bearer ${options.token}`)
  if (options.body !== undefined) headers.set('Content-Type', 'application/json')

  const timeout = AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout

  let response: Response
  try {
    response = await fetch(`${API_URL}/api/v1${path}`, {
      method: options.body === undefined ? 'GET' : 'POST',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal,
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    })
  } catch (cause) {
    if (options.signal?.aborted) throw cause
    throw new ApiError(messageFor(0), 0)
  }

  if (!response.ok) {
    const { status } = response
    const retryAfter = status === 429 ? parseRetryAfter(response.headers.get('Retry-After')) : 0
    const fields = status === 422 ? await readFields(response) : []
    throw new ApiError(messageFor(status), status, retryAfter, fields)
  }
  return (await response.json()) as T
}

export function login(credentials: { login: string; password: string }, signal?: AbortSignal) {
  return request<Token>('/auth/login', { body: credentials, signal })
}

/** Dispara uma requisição leve para acordar a API hospedada em plano gratuito. */
export function warmUp(): void {
  if (DEMO) return
  fetch(`${API_URL}/health`, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' }).catch(() => {
    // Apenas aquece o servidor; o login trata falhas reais.
  })
}

/** Lê o `sub` do JWT apenas para ajustar a interface. A API continua validando o token. */
export function tokenSubject(token: string): string | null {
  try {
    const payload = token.split('.')[1]
    if (!payload) return null
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
    const claims: unknown = JSON.parse(json)
    if (claims && typeof claims === 'object' && 'sub' in claims && typeof claims.sub === 'string') {
      return claims.sub
    }
  } catch {
    // Token malformado: a API responderá 401 na próxima chamada.
  }
  return null
}
