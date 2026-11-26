import { expect, test, type Page } from '@playwright/test'
import { agent, requester } from './credentials'

const escaped = (text: string) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))

async function signIn(page: Page, user: { login: string; password: string }) {
  await page.goto('/login')
  await page.getByLabel('Usuário').fill(user.login)
  await page.getByLabel('Senha', { exact: true }).fill(user.password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible()
}

test('solicitante abre; atendente assume, edita a sugestão, responde e encerra', async ({ page }) => {
  const errors: string[] = []
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', error => errors.push(error.message))

  const title = `VPN não conecta no home office (e2e ${Date.now().toString(36)})`

  // Solicitante abre o chamado.
  await signIn(page, requester)
  await page.getByRole('link', { name: 'Novo chamado' }).first().click()
  await expect(page.getByRole('heading', { level: 1, name: 'Novo chamado' })).toBeVisible()
  await page.getByLabel('Título').fill(title)
  await page
    .getByLabel('Descrição')
    .fill('Desde ontem a VPN fica em "conectando" e cai depois de alguns segundos. Uso o notebook da empresa pela rede de casa.')
  await page.getByRole('radio', { name: /Alta/ }).check()
  await page.getByRole('button', { name: 'Abrir chamado' }).click()

  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
  await expect(page.getByText('Chamado aberto. O prazo de 4 h já está contando')).toBeVisible()
  const ticketUrl = page.url()
  await page.getByRole('button', { name: 'Sair' }).click()

  // Atendente encontra o chamado na fila e assume.
  await signIn(page, agent)
  await expect(page.getByRole('heading', { level: 1, name: 'Fila de atendimento' })).toBeVisible()
  await page.getByRole('link', { name: escaped(title) }).click()
  await expect(page).toHaveURL(ticketUrl)
  await page.getByRole('button', { name: 'Assumir chamado' }).click()
  await expect(page.getByText('Chamado assumido. Agora você pode responder.')).toBeVisible()

  // Sugestão com fonte, marcada como simulada, editada antes de publicar.
  await page.getByRole('button', { name: 'Gerar sugestão' }).click()
  const card = page.getByRole('article', { name: 'Sugestão pendente de revisão' })
  await expect(card).toBeVisible({ timeout: 30_000 })
  await expect(card.getByText('Sugestão simulada')).toBeVisible()
  await expect(card.getByText(/VPN/).first()).toBeVisible()
  await card.getByRole('button', { name: 'Editar' }).click()
  const edited = 'Olá! Reconecte a VPN e confirme o perfil de acesso no portal interno. Se continuar caindo, me avise por aqui.'
  await card.getByLabel('Editar antes de publicar').fill(edited)
  await card.getByRole('button', { name: 'Publicar versão editada' }).click()
  await expect(card).toBeHidden()

  const history = page.getByRole('region', { name: 'Histórico' })
  await expect(history.getByText(edited).first()).toBeVisible()
  await expect(history.getByText(/editou a sugestão/i)).toBeVisible()
  await expect(page.getByText('Respondido').first()).toBeVisible()

  // Encerramento com confirmação.
  await page.getByRole('button', { name: 'Encerrar chamado' }).click()
  await page.getByRole('button', { name: 'Confirmar encerramento' }).click()
  await expect(page.getByText(/^Encerrado em /)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Gerar sugestão' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Sair' }).click()

  // O solicitante vê a resposta publicada e o chamado encerrado.
  // (Sem navegar por URL: recarregar a página descarta o token, que vive só em memória.)
  await signIn(page, requester)
  await page.getByRole('link', { name: escaped(title) }).click()
  await expect(page).toHaveURL(ticketUrl)
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Histórico' }).getByText(edited)).toBeVisible()
  await expect(page.getByText('Encerrado').first()).toBeVisible()

  expect(errors).toEqual([])
})
