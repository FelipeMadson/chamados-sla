import type { Priority, SlaState, Ticket, TicketStatus } from './types'

export const STATUS_LABEL: Record<TicketStatus, string> = {
  aberto: 'Aberto',
  atribuido: 'Em atendimento',
  respondido: 'Respondido',
  encerrado: 'Encerrado',
}

export const PRIORITY_LABEL: Record<Priority, string> = {
  alta: 'Alta',
  media: 'Média',
  baixa: 'Baixa',
}

/** Horas corridas de SLA por prioridade (ADR 001). */
export const PRIORITY_HOURS: Record<Priority, number> = { alta: 4, media: 24, baixa: 72 }

export const SLA_LABEL: Record<SlaState, string> = {
  no_prazo: 'No prazo',
  em_risco: 'Em risco',
  estourado: 'Estourado',
}

const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
const longDateTime = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
})

export const formatDateTime = (iso: string) => dateTime.format(new Date(iso))
export const formatLongDateTime = (iso: string) => longDateTime.format(new Date(iso))

/** Duração legível em pt-BR com no máximo duas unidades: "2 d 4 h", "3 h 05 min", "12 min". */
export function formatDuration(totalSeconds: number): string {
  const minutes = Math.max(0, Math.floor(Math.abs(totalSeconds) / 60))
  if (minutes < 1) return 'menos de 1 min'
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const mins = minutes % 60
  if (days > 0) return hours > 0 ? `${days} d ${hours} h` : `${days} d`
  if (hours > 0) return mins > 0 ? `${hours} h ${String(mins).padStart(2, '0')} min` : `${hours} h`
  return `${mins} min`
}

/** Frase do prazo, considerando chamados encerrados (SLA congelado no fechamento). */
export function slaSentence(ticket: Pick<Ticket, 'sla' | 'closed'>): string {
  const { seconds_remaining: seconds } = ticket.sla
  const span = formatDuration(seconds)
  if (ticket.closed) return seconds >= 0 ? `Encerrado com ${span} de folga` : `Encerrado ${span} após o prazo`
  return seconds > 0 ? `${span} restantes` : `Vencido há ${span}`
}

/** Fração do prazo já consumida, de 0 a 1. */
export function slaProgress(ticket: Pick<Ticket, 'created' | 'deadline' | 'sla'>): number {
  const total = (Date.parse(ticket.deadline) - Date.parse(ticket.created)) / 1000
  if (!Number.isFinite(total) || total <= 0) return 1
  const used = 1 - ticket.sla.seconds_remaining / total
  return Math.min(1, Math.max(0, used))
}

export const shortId = (id: string) => id.slice(0, 8).toUpperCase()

/** Rótulo do responsável na visão do atendente. */
export function assigneeLabel(ticket: Pick<Ticket, 'assignee'>, userId: string | null): string {
  if (!ticket.assignee) return 'Sem responsável'
  return ticket.assignee === userId ? 'Você' : 'Outro atendente'
}

/** Conta chamados por status; só é exata quando a lista carregada está completa. */
export function countByStatus(tickets: { status: TicketStatus }[]): Record<TicketStatus, number> {
  const counts = Object.fromEntries(Object.keys(STATUS_LABEL).map(key => [key, 0])) as Record<TicketStatus, number>
  for (const ticket of tickets) counts[ticket.status] += 1
  return counts
}
