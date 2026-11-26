import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { tokenSubject } from '../lib/api'
import type { Token } from '../lib/types'
import { SessionContext, type Session, type SignOutReason } from './context'

/**
 * O JWT vive apenas na memória deste componente: nada vai para localStorage,
 * sessionStorage ou cookies. Recarregar a página exige novo login (ver README).
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [signOutReason, setSignOutReason] = useState<SignOutReason | null>(null)

  const signIn = useCallback((token: Token, login: string) => {
    setSignOutReason(null)
    setSession({
      token: token.access_token,
      role: token.role,
      login,
      userId: tokenSubject(token.access_token),
      expiresAt: Date.now() + token.expires_in * 1000,
    })
  }, [])

  const signOut = useCallback(
    (reason: SignOutReason = 'manual') => {
      queryClient.clear()
      setSignOutReason(reason)
      setSession(null)
    },
    [queryClient],
  )

  useEffect(() => {
    if (!session) return
    const timer = window.setTimeout(() => signOut('expired'), Math.max(0, session.expiresAt - Date.now()))
    return () => window.clearTimeout(timer)
  }, [session, signOut])

  const value = useMemo(
    () => ({ session, signOutReason, signIn, signOut }),
    [session, signOutReason, signIn, signOut],
  )
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}
