import { Link, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Inbox, Plus, RotateCw } from 'lucide-react'
import { useAuthenticated } from '../../auth/context'
import { STATUS_LABEL, assigneeLabel, countByStatus, formatDateTime, shortId } from '../../lib/format'
import type { TicketStatus } from '../../lib/types'
import { EmptyState, ErrorState, Skeleton } from '../../components/States'
import { PriorityTag, SlaMeter, StatusTag } from '../../components/Tags'
import ui from '../../components/ui.module.css'
import { PAGE_SIZE, useTicketList } from './queries'
import styles from './QueuePage.module.css'

const STATUSES = Object.keys(STATUS_LABEL) as TicketStatus[]
const MAX_PAGE = 500

function parseStatus(value: string | null): TicketStatus | null {
  return value && (STATUSES as string[]).includes(value) ? (value as TicketStatus) : null
}

function parsePage(value: string | null): number {
  const page = Number(value)
  return Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page - 1 : 0
}

const timeFormat = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })

export function QueuePage() {
  const session = useAuthenticated()
  const agent = session.role === 'atendente'
  const [params, setParams] = useSearchParams()
  const status = parseStatus(params.get('status'))
  const page = parsePage(params.get('pagina'))
  const query = useTicketList(status, page)
  const everything = useTicketList(null, 0)
  const complete = everything.data && everything.data.length < PAGE_SIZE ? everything.data : null
  const counts = complete ? countByStatus(complete) : null

  function update(next: { status?: TicketStatus | null; page?: number }) {
    const nextStatus = next.status === undefined ? status : next.status
    const nextPage = next.page ?? 0
    const search = new URLSearchParams()
    if (nextStatus) search.set('status', nextStatus)
    if (nextPage > 0) search.set('pagina', String(nextPage + 1))
    setParams(search)
  }

  const tickets = query.data ?? []
  const hasNext = tickets.length === PAGE_SIZE && page + 1 < MAX_PAGE

  return (
    <>
      <header className={styles.head}>
        <div className={styles.titles}>
          <h1 className={styles.title}>{agent ? 'Fila de atendimento' : 'Meus chamados'}</h1>
          <p className={styles.subtitle}>
            {agent
              ? 'Ordenada pelo prazo mais próximo de vencer. Assuma um chamado para responder.'
              : 'Acompanhe o prazo e as respostas da equipe de suporte.'}
          </p>
        </div>
        {!agent && (
          <Link className={`${ui.button} ${ui.primary}`} to="/chamados/novo">
            <Plus size={17} aria-hidden="true" />
            Novo chamado
          </Link>
        )}
      </header>

      <div className="visually-hidden" role="status" aria-live="polite">
        {query.data ? `${tickets.length} ${tickets.length === 1 ? 'chamado' : 'chamados'}` : ''}
      </div>

      <div className={styles.toolbar}>
        <div className={styles.filters} role="group" aria-label="Filtrar por status">
          <button
            type="button"
            className={styles.filter}
            aria-pressed={status === null}
            onClick={() => update({ status: null })}
          >
            Todos{complete ? ` (${complete.length})` : ''}
          </button>
          {STATUSES.map(value => (
            <button
              key={value}
              type="button"
              className={styles.filter}
              aria-pressed={status === value}
              onClick={() => update({ status: value })}
            >
              {STATUS_LABEL[value]}
              {counts ? ` (${counts[value]})` : ''}
            </button>
          ))}
        </div>
        <div className={styles.refresh}>
          {query.dataUpdatedAt > 0 && (
            <span className={`${styles.updated} tabular`} aria-live="polite">
              Atualizado às {timeFormat.format(query.dataUpdatedAt)}
            </span>
          )}
          <button
            type="button"
            className={`${ui.button} ${ui.ghost} ${ui.small}`}
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
            aria-label="Atualizar lista"
          >
            <RotateCw size={15} aria-hidden="true" className={query.isFetching ? ui.spin : undefined} />
          </button>
        </div>
      </div>

      {query.isPending ? (
        <Skeleton rows={5} label="Carregando chamados" />
      ) : query.isError && !query.data ? (
        <ErrorState error={query.error} subject="os chamados" onRetry={() => void query.refetch()} />
      ) : tickets.length === 0 ? (
        page > 0 ? (
          <EmptyState
            title="Não há mais chamados nesta página"
            icon={<Inbox size={20} />}
            action={
              <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={() => update({ page: 0 })}>
                Voltar à primeira página
              </button>
            }
          />
        ) : status ? (
          <EmptyState title={`Nenhum chamado “${STATUS_LABEL[status]}”`} icon={<Inbox size={20} />}>
            Quando houver chamados com este status, eles aparecem aqui pelo prazo mais próximo.
          </EmptyState>
        ) : agent ? (
          <EmptyState title="Fila vazia" icon={<Inbox size={20} />}>
            Nenhum chamado aberto no momento. Novos chamados entram aqui automaticamente.
          </EmptyState>
        ) : (
          <EmptyState
            title="Você ainda não abriu chamados"
            icon={<Inbox size={20} />}
            action={
              <Link className={`${ui.button} ${ui.primary}`} to="/chamados/novo">
                <Plus size={17} aria-hidden="true" />
                Abrir o primeiro chamado
              </Link>
            }
          >
            Descreva o problema e acompanhe aqui o prazo e as respostas da equipe.
          </EmptyState>
        )
      ) : (
        <>
          {query.isError && (
            <p className={styles.stale} role="status">
              Não foi possível atualizar agora. Mostrando os dados da última consulta.
            </p>
          )}
          <div className={`${ui.panel} ${styles.list}`}>
            <div className={`${styles.row} ${styles.columns} ${agent ? styles.agent : ''}`} aria-hidden="true">
              <span>Prazo</span>
              <span>Chamado</span>
              <span>Prioridade</span>
              <span>Status</span>
              {agent && <span>Responsável</span>}
              <span />
            </div>
            <ol aria-label={agent ? 'Chamados na fila' : 'Seus chamados'}>
              {tickets.map(ticket => (
                <li key={ticket.id}>
                  <Link
                    to={`/chamados/${ticket.id}`}
                    className={`${styles.row} ${styles.item} ${agent ? styles.agent : ''}`}
                  >
                    <span className={styles.main}>
                      <span className={styles.ticketTitle}>{ticket.title}</span>
                      <span className={`${styles.meta} tabular`}>
                        #{shortId(ticket.id)} · aberto em {formatDateTime(ticket.created)}
                      </span>
                    </span>
                    <div className={styles.sla}>
                      <SlaMeter ticket={ticket} />
                    </div>
                    <span className={styles.priority}>
                      <PriorityTag priority={ticket.priority} />
                    </span>
                    <span className={styles.status}>
                      <StatusTag status={ticket.status} />
                    </span>
                    {agent && (
                      <span className={styles.assignee}>
                        <span className="visually-hidden">Responsável: </span>
                        {assigneeLabel(ticket, session.userId)}
                      </span>
                    )}
                    <ChevronRight className={styles.chevron} size={18} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ol>
          </div>
        </>
      )}

      {(page > 0 || hasNext) && (
        <nav className={styles.pagination} aria-label="Paginação">
          <button
            type="button"
            className={`${ui.button} ${ui.secondary} ${ui.small}`}
            disabled={page === 0}
            onClick={() => update({ page: page - 1 })}
          >
            <ChevronLeft size={15} aria-hidden="true" />
            Anterior
          </button>
          <span className="tabular">
            Página {page + 1}
          </span>
          <button
            type="button"
            className={`${ui.button} ${ui.secondary} ${ui.small}`}
            disabled={!hasNext}
            onClick={() => update({ page: page + 1 })}
          >
            Próxima
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        </nav>
      )}
    </>
  )
}
