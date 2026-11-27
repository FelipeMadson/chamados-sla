/** Contas e senhas fictícias da demonstração no navegador. Só entram no build com VITE_DEMO=true. */
export const DEMO_PASSWORD = 'demonstracao-2026'

export const DEMO_USERS = {
  'solicitante.demo': { id: 'a1b2c3d4-0000-4000-8000-000000000001', role: 'solicitante' },
  'atendente.demo': { id: 'a1b2c3d4-0000-4000-8000-000000000002', role: 'atendente' },
} as const

export type DemoLogin = keyof typeof DEMO_USERS
