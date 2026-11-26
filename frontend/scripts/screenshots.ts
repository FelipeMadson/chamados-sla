/**
 * Gera os prints do README contra a API local (após scripts/demo-data.ts).
 * Uso: npm run build && npx vite preview --port 4174 & node scripts/screenshots.ts
 */
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { agent } from '../e2e/credentials.ts'

const BASE = process.env.SHOTS_URL || 'http://127.0.0.1:4174'
const OUT = resolve(import.meta.dirname, '../../docs/screenshots')
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch()
for (const [name, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]] as const) {
  const context = await browser.newContext({ viewport, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', deviceScaleFactor: name === 'mobile' ? 2 : 1 })
  const page = await context.newPage()
  const shot = (file: string, fullPage = false) => page.screenshot({ path: `${OUT}/${file}-${name}.png`, fullPage })

  await page.goto(`${BASE}/login`)
  await page.getByLabel('Usuário').waitFor()
  await shot('01-login')
  await page.getByLabel('Usuário').fill(agent.login)
  await page.getByLabel('Senha', { exact: true }).fill(agent.password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await page.getByRole('heading', { level: 1, name: 'Fila de atendimento' }).waitFor()
  await page.getByRole('link', { name: /VPN indisponível/ }).first().waitFor()
  await shot('02-fila')

  await page.getByRole('link', { name: /VPN indisponível/ }).first().click()
  const assumir = page.getByRole('button', { name: 'Assumir chamado' })
  if (await assumir.waitFor({ timeout: 5000 }).then(() => true, () => false)) await assumir.click()
  const gerar = page.getByRole('button', { name: 'Gerar sugestão' })
  if (await gerar.waitFor({ timeout: 5000 }).then(() => true, () => false)) await gerar.click()
  await page.getByRole('article', { name: 'Sugestão pendente de revisão' }).waitFor()
  await page.waitForTimeout(800)
  await shot('03-detalhe-sugestao', true)

  await page.getByRole('link', { name: /Base de conhecimento/ }).first().click().catch(() => page.goto(`${BASE}/base`))
  await page.waitForURL('**/base')
  await page.waitForTimeout(500)
  await shot('04-base-conhecimento', true)
  await context.close()
}
await browser.close()
