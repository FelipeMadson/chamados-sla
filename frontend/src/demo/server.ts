// API simulada em memória que segue docs/api.md. Nada sai do navegador e tudo some ao recarregar a página.
import { ApiError, messageFor, type RequestOptions } from '../lib/api'
import type { Article, DecisionKind, Priority, Role, Ticket, TicketEvent, TicketStatus } from '../lib/types'
import { DEMO_PASSWORD, DEMO_USERS, type DemoLogin } from './credentials'

const HOURS: Record<Priority, number> = { alta: 4, media: 24, baixa: 72 }
const HOUR_MS = 3_600_000
const TOKEN_TTL = 900

const ARTICLES: Article[] = [
  ['VPN', 'Rede', 'reconecte a VPN e confirme o perfil de acesso no portal interno.'],
  ['Impressora offline', 'Equipamentos', 'confira a fila e selecione novamente a impressora do setor.'],
  ['Redefinição de senha', 'Acesso', 'abra o portal interno e selecione Recuperar acesso.'],
  ['Segundo fator', 'Acesso', 'procure a equipe de suporte para validar o dispositivo cadastrado.'],
  ['Licença de software', 'Aplicativos', 'informe o aplicativo, a equipe e a justificativa de uso.'],
  ['Compartilhamento de arquivos', 'Colaboração', 'valide o grupo autorizado antes de compartilhar a pasta.'],
  ['Monitor sem imagem', 'Equipamentos', 'confira a fonte de entrada selecionada e o cabo conectado.'],
  ['Wi-Fi corporativo', 'Rede', 'esqueça a rede e refaça a conexão pelo perfil corporativo.'],
].map(([title, category, body], index) => ({ id: index + 1, title, category, body }) as Article)

const SEED: [string, string, Priority, number][] = [
  [
    'VPN indisponível para o financeiro',
    'Desde o início da manhã a equipe do financeiro não conecta à VPN; o cliente mostra tempo esgotado na autenticação.',
    'alta',
    5,
  ],
  [
    'Impressora do setor fora da rede',
    'A impressora do 2º andar some da lista de dispositivos após reiniciar e os trabalhos ficam presos na fila.',
    'alta',
    3.4,
  ],
  [
    'Licença de software pendente',
    'Nova analista precisa do editor de planilhas licenciado para fechar o relatório mensal.',
    'media',
    19,
  ],
  [
    'Monitor sem imagem na recepção',
    'O monitor liga, mas exibe a mensagem de sem sinal; o cabo já foi trocado de porta.',
    'baixa',
    2,
  ],
]

type StoredTicket = Omit<Ticket, 'sla'>

interface State {
  tickets: StoredTicket[]
  events: Map<string, TicketEvent[]>
  nextEvent: number
  nextTicket: number
}

let state: State | null = null

function ensure(): State {
  if (!state) resetDemo()
  return state as State
}

function isoAfter(base: number, hours: number) {
  return new Date(base + hours * HOUR_MS).toISOString()
}

/** UUID v4 válido em hexadecimal; os 8 primeiros caracteres (código curto) mudam a cada chamado. */
export function ticketId(n: number) {
  const head = (0x5eed0000 + n * 0x1357bd).toString(16).padStart(8, '0')
  return `${head}-0000-4000-8000-${String(n).padStart(12, '0')}`
}

function pushEvent(id: string, kind: string, actor: string, data: Record<string, unknown> = {}): TicketEvent {
  const store = ensure()
  const event: TicketEvent = { id: store.nextEvent++, kind, actor, at: new Date().toISOString(), data }
  store.events.get(id)?.push(event)
  return event
}

/** Recria os dados da seed com prazos relativos ao instante informado. */
export function resetDemo(now = Date.now()): void {
  const owner = DEMO_USERS['solicitante.demo'].id
  const next: State = { tickets: [], events: new Map(), nextEvent: 1, nextTicket: 1 }
  for (const [title, description, priority, age] of SEED) {
    const id = ticketId(next.nextTicket++)
    const opened = now - age * HOUR_MS
    next.tickets.push({
      id,
      owner,
      assignee: null,
      title,
      description,
      priority,
      status: 'aberto',
      created: new Date(opened).toISOString(),
      deadline: isoAfter(opened, HOURS[priority]),
      closed: null,
    })
    next.events.set(id, [
      { id: next.nextEvent++, kind: 'aberto', actor: owner, at: new Date(opened).toISOString(), data: {} },
    ])
  }
  state = next
}

function view(ticket: StoredTicket): Ticket {
  const end = ticket.closed ? Date.parse(ticket.closed) : Date.now()
  const deadline = Date.parse(ticket.deadline)
  const remaining = Math.trunc((deadline - end) / 1000)
  let sla: Ticket['sla']['state'] = 'no_prazo'
  if (end >= deadline) sla = 'estourado'
  else if (remaining <= (HOURS[ticket.priority] * 3600) / 4) sla = 'em_risco'
  return { ...ticket, sla: { seconds_remaining: remaining, state: sla } }
}

function base64Url(value: string) {
  return btoa(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

interface Caller {
  id: string
  role: Role
}

function authenticate(token: string | undefined): Caller {
  if (!token) throw new ApiError(messageFor(401), 401)
  try {
    const payload = token.split('.')[1] ?? ''
    const claims = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as {
      sub?: string
      role?: Role
      exp?: number
    }
    if (claims.sub && claims.role && typeof claims.exp === 'number' && claims.exp * 1000 > Date.now()) {
      return { id: claims.sub, role: claims.role }
    }
  } catch {
    // Cai no 401 abaixo.
  }
  throw new ApiError(messageFor(401), 401)
}

function agentOnly(caller: Caller) {
  if (caller.role !== 'atendente') throw new ApiError(messageFor(403), 403)
}

function findTicket(id: string, caller: Caller): StoredTicket {
  const found = ensure().tickets.find(ticket => ticket.id === id)
  if (!found || (caller.role === 'solicitante' && found.owner !== caller.id)) throw new ApiError(messageFor(404), 404)
  return found
}

const TRANSITIONS: Record<string, Partial<Record<TicketStatus, TicketStatus>>> = {
  assign: { aberto: 'atribuido' },
  reply: { atribuido: 'respondido', respondido: 'respondido' },
  close: { respondido: 'encerrado' },
  review: { atribuido: 'atribuido', respondido: 'respondido' },
}

function transition(ticket: StoredTicket, caller: Caller, action: string) {
  const next = TRANSITIONS[action]?.[ticket.status]
  if (!next || (action !== 'assign' && ticket.assignee !== caller.id)) throw new ApiError(messageFor(409), 409)
  if (action !== 'review') ticket.status = next
}

function words(value: string): string[] {
  return (
    value
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  ).filter(word => word.length > 2)
}

function hits(article: Article, term: string): boolean {
  const stem = term.slice(0, 5)
  return words(`${article.title} ${article.body}`).some(word => word.startsWith(stem) || term.startsWith(word.slice(0, 5)))
}

function searchArticles(query: string, all: boolean): Article[] {
  const terms = words(query)
  if (!terms.length) return []
  const score = (article: Article) => terms.filter(term => hits(article, term)).length
  return ARTICLES.filter(article => (all ? score(article) === terms.length : score(article) > 0)).sort(
    (a, b) => score(b) - score(a) || a.id - b.id,
  )
}

function invalid(name: string): ApiError {
  return new ApiError(messageFor(422), 422, 0, [{ loc: ['body', name], type: 'value_error' }])
}

function bodyField(body: unknown, name: string): unknown {
  return body && typeof body === 'object' ? (body as Record<string, unknown>)[name] : undefined
}

function text(body: unknown, name: string, max: number): string {
  const value = bodyField(body, name)
  const trimmed = typeof value === 'string' ? value.trim() : ''
  if (!trimmed || trimmed.length > max) throw invalid(name)
  return trimmed
}

function login(body: unknown) {
  const name = text(body, 'login', 80)
  const password = bodyField(body, 'password')
  if (typeof password !== 'string' || !password || password.length > 128) throw invalid('password')
  const user = DEMO_USERS[name as DemoLogin]
  if (!Object.hasOwn(DEMO_USERS, name) || password !== DEMO_PASSWORD) throw new ApiError(messageFor(401), 401)
  const header = base64Url(JSON.stringify({ alg: 'none', typ: 'JWT' }))
  const claims = { sub: user.id, role: user.role, exp: Math.floor(Date.now() / 1000) + TOKEN_TTL }
  return {
    access_token: `${header}.${base64Url(JSON.stringify(claims))}.demo`,
    token_type: 'bearer' as const,
    expires_in: TOKEN_TTL,
    role: user.role,
  }
}

function page<T>(items: T[], params: URLSearchParams, fallback: number): T[] {
  const limit = Math.min(Math.max(Number(params.get('limit')) || fallback, 1), 100)
  const offset = Math.max(Number(params.get('offset')) || 0, 0)
  return items.slice(offset, offset + limit)
}

function openTicket(caller: Caller, body: unknown): Ticket {
  if (caller.role !== 'solicitante') throw new ApiError(messageFor(403), 403)
  const title = text(body, 'title', 160)
  const description = text(body, 'description', 4000)
  const priority = bodyField(body, 'priority')
  if (priority !== 'alta' && priority !== 'media' && priority !== 'baixa') throw invalid('priority')
  const store = ensure()
  const now = Date.now()
  const created: StoredTicket = {
    id: ticketId(store.nextTicket++),
    owner: caller.id,
    assignee: null,
    title,
    description,
    priority,
    status: 'aberto',
    created: new Date(now).toISOString(),
    deadline: isoAfter(now, HOURS[priority]),
    closed: null,
  }
  store.tickets.push(created)
  store.events.set(created.id, [])
  pushEvent(created.id, 'aberto', caller.id)
  return view(created)
}

function suggest(ticket: StoredTicket, caller: Caller) {
  transition(ticket, caller, 'review')
  const source = searchArticles(ticket.title, false)[0]
  if (!source) return { status: 'sem_fonte', suggestion: null }
  const suggestion = pushEvent(ticket.id, 'sugestao', caller.id, {
    text: `Olá! Conforme o artigo ${source.title}, ${source.body}`,
    article_id: source.id,
    article_title: source.title,
    category: source.category,
    simulada: true,
  })
  return { status: 'ok', suggestion }
}

function decide(ticket: StoredTicket, caller: Caller, suggestionId: string, body: unknown): TicketEvent {
  transition(ticket, caller, 'review')
  const events = ensure().events.get(ticket.id) ?? []
  const original = events.find(event => event.id === Number(suggestionId) && event.kind === 'sugestao')
  if (!original) throw new ApiError(messageFor(404), 404)
  if (events.some(event => event.kind === 'decisao' && event.data.suggestion_id === original.id)) {
    throw new ApiError(messageFor(409), 409)
  }
  const decision = bodyField(body, 'decision') as DecisionKind | undefined
  if (decision !== 'aceita' && decision !== 'editada' && decision !== 'descartada') throw invalid('decision')
  if ((bodyField(body, 'text') !== undefined) !== (decision === 'editada')) throw invalid('text')
  let final: string | null = null
  if (decision === 'aceita') final = String(original.data.text)
  if (decision === 'editada') final = text(body, 'text', 4000)
  const event = pushEvent(ticket.id, 'decisao', caller.id, { suggestion_id: original.id, decision, text: final })
  if (final !== null) {
    transition(ticket, caller, 'reply')
    pushEvent(ticket.id, 'resposta', caller.id, { text: final })
  }
  return event
}

function route<T>(path: string, options: RequestOptions): T {
  const [pathname = '', queryString = ''] = path.split('?')
  const params = new URLSearchParams(queryString)
  const body = options.body
  const post = body !== undefined
  const segments = pathname.split('/').filter(Boolean)

  if (post && pathname === '/auth/login') return login(body) as T

  const caller = authenticate(options.token)
  const [head, id, action, suggestionId, last] = segments

  if (head === 'articles' && !post && segments.length === 1) {
    agentOnly(caller)
    const query = (params.get('q') ?? '').trim()
    if (!query || query.length > 160) throw invalid('q')
    return searchArticles(query, true).slice(0, 20) as T
  }
  if (head !== 'tickets') throw new ApiError(messageFor(404), 404)

  if (segments.length === 1) {
    if (post) return openTicket(caller, body) as T
    const status = params.get('status')
    const visible = ensure()
      .tickets.filter(ticket => caller.role === 'atendente' || ticket.owner === caller.id)
      .filter(ticket => !status || ticket.status === status)
      .sort((a, b) => a.deadline.localeCompare(b.deadline) || a.id.localeCompare(b.id))
    return page(visible, params, 30).map(view) as T
  }

  const ticket = findTicket(id ?? '', caller)
  if (segments.length === 2 && !post) return view(ticket) as T
  if (action === 'events' && !post) {
    const events = ensure().events.get(ticket.id) ?? []
    const shown = caller.role === 'solicitante' ? events.filter(e => e.kind !== 'sugestao' && e.kind !== 'decisao') : events
    return page(shown, params, 50) as T
  }
  if (!post) throw new ApiError(messageFor(404), 404)
  agentOnly(caller)

  if (action === 'assign') {
    transition(ticket, caller, 'assign')
    ticket.assignee = caller.id
    pushEvent(ticket.id, 'atribuido', caller.id)
    return view(ticket) as T
  }
  if (action === 'reply') {
    const reply = text(body, 'text', 4000)
    transition(ticket, caller, 'reply')
    pushEvent(ticket.id, 'resposta', caller.id, { text: reply })
    return view(ticket) as T
  }
  if (action === 'close') {
    transition(ticket, caller, 'close')
    ticket.closed = new Date().toISOString()
    pushEvent(ticket.id, 'encerrado', caller.id)
    return view(ticket) as T
  }
  if (action === 'suggestions' && segments.length === 3) return suggest(ticket, caller) as T
  if (action === 'suggestions' && last === 'decision' && suggestionId) {
    return decide(ticket, caller, suggestionId, body) as T
  }
  throw new ApiError(messageFor(404), 404)
}

/** Atende às mesmas rotas de `docs/api.md`, devolvendo os mesmos erros por status. */
export async function demoRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  await new Promise(resolve => setTimeout(resolve, 120))
  return route<T>(path, options)
}
