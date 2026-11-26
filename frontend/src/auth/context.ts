import { createContext, useContext, useMemo } from 'react'
import { ApiError, request } from '../lib/api'
import type { Role, Token } from '../lib/types'

export interface Session {
  token: string
  role: Role
  login: string
  userId: string | null
  expiresAt: number
}

export type SignOutReason = 'expired' | 'manual'

export interface SessionValue {
  session: Session | null
  signOutReason: SignOutReason | null
  signIn: (token: Token, login: string) => void
  signOut: (reason?: SignOutReason) => void
}

export const SessionContext = createContext<SessionValue | null>(null)

export function useSession(): SessionValue {
  const value = useContext(SessionContext)
  if (!value) throw new Error('useSession precisa de SessionProvider')
  return value
}

/** Sessão garantida pelas rotas protegidas. */
export function useAuthenticated(): Session {
  const { session } = useSession()
  if (!session) throw new Error('Rota protegida sem sessão')
  return session
}

export interface Api {
  get: <T>(path: string, signal?: AbortSignal) => Promise<T>
  post: <T>(path: string, body?: unknown) => Promise<T>
}

/** Cliente autenticado: anexa o token e encerra a sessão quando a API responde 401. */
export function useApi(): Api {
  const { session, signOut } = useSession()
  const token = session?.token
  return useMemo(() => {
    async function call<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
      try {
        return await request<T>(path, { token, body, signal })
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) signOut('expired')
        throw error
      }
    }
    return {
      get: <T,>(path: string, signal?: AbortSignal) => call<T>(path, undefined, signal),
      post: <T,>(path: string, body: unknown = {}) => call<T>(path, body),
    }
  }, [token, signOut])
}
