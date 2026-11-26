import { defineConfig, devices } from '@playwright/test'

const PORT = 4174

/**
 * O e2e roda contra a API real (VITE_API_URL, padrão http://127.0.0.1:8000).
 * Suba Postgres + API antes (ver README) e informe as senhas de demonstração em
 * E2E_REQUESTER_PASSWORD e E2E_AGENT_PASSWORD (ou deixe-as em backend/.env).
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run build && npm run preview',
    url: `http://127.0.0.1:${PORT}/login`,
    reuseExistingServer: !process.env.CI,
    env: { VITE_API_URL: process.env.VITE_API_URL || 'http://127.0.0.1:8000' },
    timeout: 120_000,
  },
})
