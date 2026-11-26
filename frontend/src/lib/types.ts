// Tipos espelhando docs/api.md e backend/app/schemas.py.

export type Role = 'solicitante' | 'atendente'
export type Priority = 'alta' | 'media' | 'baixa'
export type TicketStatus = 'aberto' | 'atribuido' | 'respondido' | 'encerrado'
export type SlaState = 'no_prazo' | 'em_risco' | 'estourado'

export interface Token {
  access_token: string
  token_type: 'bearer'
  expires_in: number
  role: Role
}

export interface Ticket {
  id: string
  owner: string
  assignee: string | null
  title: string
  description: string
  priority: Priority
  status: TicketStatus
  created: string
  deadline: string
  closed: string | null
  sla: { seconds_remaining: number; state: SlaState }
}

export type EventKind = 'aberto' | 'atribuido' | 'resposta' | 'sugestao' | 'decisao' | 'encerrado'
export type DecisionKind = 'aceita' | 'editada' | 'descartada'

export interface TicketEvent {
  id: number
  kind: EventKind | (string & {})
  actor: string
  at: string
  data: Record<string, unknown>
}

export interface SuggestionData {
  text: string
  article_id: number
  article_title: string
  category: string
  simulada: boolean
}

export interface SuggestionResult {
  status: 'ok' | 'sem_fonte' | 'indisponivel'
  suggestion: TicketEvent | null
}

export interface Article {
  id: number
  title: string
  category: string
  body: string
}

export interface NewTicketInput {
  title: string
  description: string
  priority: Priority
}
