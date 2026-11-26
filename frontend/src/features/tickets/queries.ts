import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useApi } from '../../auth/context'
import { ApiError } from '../../lib/api'
import type {
  DecisionKind,
  NewTicketInput,
  SuggestionData,
  SuggestionResult,
  Ticket,
  TicketEvent,
  TicketStatus,
} from '../../lib/types'

export const PAGE_SIZE = 20
const REFRESH_MS = 30_000

export const ticketKeys = {
  all: ['tickets'] as const,
  list: (status: TicketStatus | null, page: number) => ['tickets', 'list', status ?? 'todos', page] as const,
  detail: (id: string) => ['tickets', 'detail', id] as const,
  events: (id: string) => ['tickets', 'events', id] as const,
}

export function useTicketList(status: TicketStatus | null, page: number) {
  const api = useApi()
  return useQuery({
    queryKey: ticketKeys.list(status, page),
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) })
      if (status) params.set('status', status)
      return api.get<Ticket[]>(`/tickets?${params}`, signal)
    },
    refetchInterval: REFRESH_MS,
    placeholderData: previous => previous,
  })
}

export function useTicket(id: string) {
  const api = useApi()
  return useQuery({
    queryKey: ticketKeys.detail(id),
    queryFn: ({ signal }) => api.get<Ticket>(`/tickets/${encodeURIComponent(id)}`, signal),
    refetchInterval: REFRESH_MS,
  })
}

export function useTicketEvents(id: string, enabled = true) {
  const api = useApi()
  return useQuery({
    queryKey: ticketKeys.events(id),
    queryFn: ({ signal }) => api.get<TicketEvent[]>(`/tickets/${encodeURIComponent(id)}/events?limit=100`, signal),
    enabled,
    refetchInterval: REFRESH_MS,
  })
}

/** Atualiza chamado, histórico e listas após uma ação — e também após um 409, para mostrar o estado real. */
export function refreshTicket(client: QueryClient, id: string) {
  return Promise.all([
    client.invalidateQueries({ queryKey: ticketKeys.detail(id) }),
    client.invalidateQueries({ queryKey: ticketKeys.events(id) }),
    client.invalidateQueries({ queryKey: ['tickets', 'list'] }),
  ])
}

export function useCreateTicket() {
  const api = useApi()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: NewTicketInput) => api.post<Ticket>('/tickets', input),
    onSuccess: ticket => {
      client.setQueryData(ticketKeys.detail(ticket.id), ticket)
      return client.invalidateQueries({ queryKey: ['tickets', 'list'] })
    },
  })
}

type TicketAction = { type: 'assign' } | { type: 'close' } | { type: 'reply'; text: string }

export function useTicketAction(id: string) {
  const api = useApi()
  const client = useQueryClient()
  const path = `/tickets/${encodeURIComponent(id)}`
  return useMutation({
    mutationFn: (action: TicketAction) =>
      action.type === 'reply'
        ? api.post<Ticket>(`${path}/reply`, { text: action.text })
        : api.post<Ticket>(`${path}/${action.type}`),
    onSuccess: ticket => {
      client.setQueryData(ticketKeys.detail(id), ticket)
      return refreshTicket(client, id)
    },
    onError: error => {
      if (error instanceof ApiError && error.status === 409) return refreshTicket(client, id)
    },
  })
}

export function useGenerateSuggestion(id: string) {
  const api = useApi()
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api.post<SuggestionResult>(`/tickets/${encodeURIComponent(id)}/suggestions`),
    onSuccess: result => {
      const suggestion = result.suggestion
      if (result.status === 'ok' && suggestion) {
        client.setQueryData<TicketEvent[]>(ticketKeys.events(id), events =>
          events && !events.some(event => event.id === suggestion.id) ? [...events, suggestion] : events,
        )
        return client.invalidateQueries({ queryKey: ticketKeys.events(id) })
      }
    },
    onError: error => {
      if (error instanceof ApiError && error.status === 409) return refreshTicket(client, id)
    },
  })
}

export function useDecideSuggestion(id: string) {
  const api = useApi()
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ suggestionId, decision, text }: { suggestionId: number; decision: DecisionKind; text?: string }) =>
      api.post<TicketEvent>(
        `/tickets/${encodeURIComponent(id)}/suggestions/${suggestionId}/decision`,
        decision === 'editada' ? { decision, text } : { decision },
      ),
    onSettled: () => refreshTicket(client, id),
  })
}

export interface PendingSuggestion extends SuggestionData {
  id: number
  at: string
}

function isSuggestionData(data: Record<string, unknown>): data is Record<string, unknown> & SuggestionData {
  return typeof data.text === 'string' && typeof data.article_title === 'string'
}

/** A sugestão mais recente que ainda não recebeu decisão do atendente. */
export function pendingSuggestion(events: TicketEvent[] | undefined): PendingSuggestion | null {
  if (!events) return null
  const decided = new Set(
    events.filter(event => event.kind === 'decisao').map(event => Number(event.data.suggestion_id)),
  )
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event.kind !== 'sugestao' || decided.has(event.id) || !isSuggestionData(event.data)) continue
    return {
      id: event.id,
      at: event.at,
      text: event.data.text,
      article_id: Number(event.data.article_id),
      article_title: event.data.article_title,
      category: String(event.data.category ?? ''),
      simulada: event.data.simulada === true,
    }
  }
  return null
}
