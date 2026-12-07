/**
 * Popula a API local com chamados de exemplo para demonstração e screenshots.
 * Uso: node scripts/demo-data.ts  (Node 22.18+; senhas via E2E_* ou backend/.env)
 * Tudo passa pela API pública: nenhum dado é escrito direto no banco.
 */
import { agent, requester } from '../e2e/credentials.ts'

const API = (process.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '') + '/api/v1'

type Priority = 'alta' | 'media' | 'baixa'
interface Demo {
  title: string
  description: string
  priority: Priority
  flow: 'aberto' | 'atribuido' | 'respondido' | 'encerrado'
  reply?: string
}

const TICKETS: Demo[] = [
  {
    title: 'VPN desconecta a cada 10 minutos no home office',
    description:
      'Desde segunda a VPN cai sozinha e preciso reconectar várias vezes por hora. Uso o notebook da empresa na rede de casa; no escritório funciona normalmente.',
    priority: 'alta',
    flow: 'atribuido',
  },
  {
    title: 'Impressora do 3º andar aparece offline',
    description:
      'A impressora perto da copa do 3º andar aparece como offline para toda a equipe de Compras. Já desligamos e ligamos de novo, sem efeito.',
    priority: 'media',
    flow: 'aberto',
  },
  {
    title: 'Redefinição de senha do e-mail corporativo',
    description: 'Fui bloqueado depois de errar a senha algumas vezes e preciso acessar o e-mail para uma reunião às 14h.',
    priority: 'alta',
    flow: 'aberto',
  },
  {
    title: 'Monitor sem imagem depois da troca de mesa',
    description:
      'Mudei de mesa ontem e o monitor externo não mostra imagem. O notebook reconhece um segundo monitor, mas a tela continua preta.',
    priority: 'media',
    flow: 'respondido',
    reply:
      'Olá! Confira se a entrada do monitor está em HDMI 1 (botão de menu na lateral) e se o cabo está firme nas duas pontas. Se continuar preto, me avise que levo um cabo novo.',
  },
  {
    title: 'Licença do Power BI para a equipe de Finanças',
    description:
      'Três pessoas da equipe de Finanças vão começar a montar os relatórios de fechamento e precisam da licença Pro. Gestora responsável: coordenação de Finanças.',
    priority: 'baixa',
    flow: 'aberto',
  },
  {
    title: 'Wi-Fi corporativo cai na sala de reuniões 2',
    description: 'Na sala de reuniões 2 o Wi-Fi corporativo some durante as chamadas de vídeo. Nas outras salas funciona.',
    priority: 'media',
    flow: 'atribuido',
  },
  {
    title: 'Acesso à pasta compartilhada do Jurídico',
    description: 'Entrei na equipe do Jurídico esta semana e ainda não consigo abrir a pasta compartilhada de contratos.',
    priority: 'baixa',
    flow: 'encerrado',
    reply:
      'Olá! Seu usuário foi incluído no grupo autorizado da pasta de contratos. Saia e entre de novo na sua conta para o acesso aparecer.',
  },
]

async function call<T>(path: string, token: string | null, body?: unknown): Promise<T> {
  const response = await fetch(API + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`${path} → HTTP ${response.status}`)
  return (await response.json()) as T
}

async function signIn(user: { login: string; password: string }) {
  const { access_token } = await call<{ access_token: string }>('/auth/login', null, user)
  return access_token
}

const requesterToken = await signIn(requester)
const agentToken = await signIn(agent)

for (const demo of TICKETS) {
  const ticket = await call<{ id: string }>('/tickets', requesterToken, {
    title: demo.title,
    description: demo.description,
    priority: demo.priority,
  })
  if (demo.flow !== 'aberto') await call(`/tickets/${ticket.id}/assign`, agentToken, {})
  if (demo.reply) await call(`/tickets/${ticket.id}/reply`, agentToken, { text: demo.reply })
  if (demo.flow === 'encerrado') await call(`/tickets/${ticket.id}/close`, agentToken, {})
  console.log(`${demo.flow.padEnd(10)} ${demo.priority.padEnd(5)} ${demo.title}`)
}
