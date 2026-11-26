import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useAuthenticated } from '../../auth/context'
import { ApiError } from '../../lib/api'
import { PRIORITY_HOURS, assigneeLabel, formatLongDateTime, shortId } from '../../lib/format'
import { ErrorState, Notice, Skeleton } from '../../components/States'
import { PriorityTag, SlaMeter, StatusTag } from '../../components/Tags'
import ui from '../../components/ui.module.css'
import { pendingSuggestion, useTicket, useTicketEvents } from './queries'
import { SuggestionPanel } from './SuggestionPanel'
import { Timeline } from './Timeline'
import { AgentActions, ReplyComposer } from './Workspace'
import styles from './TicketPage.module.css'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function BackLink({ agent }: { agent: boolean }) {
  return (
    <Link to="/" className={styles.back}>
      <ArrowLeft size={15} aria-hidden="true" />
      {agent ? 'Fila de atendimento' : 'Meus chamados'}
    </Link>
  )
}

export function TicketPage() {
  const { id = '' } = useParams()
  const session = useAuthenticated()
  const agent = session.role === 'atendente'
  if (!UUID.test(id)) {
    return (
      <>
        <BackLink agent={agent} />
        <h1 className="visually-hidden">Chamado não encontrado</h1>
        <ErrorState error={new ApiError('', 404)} />
      </>
    )
  }
  return <TicketDetail key={id} id={id} />
}

function TicketDetail({ id }: { id: string }) {
  const session = useAuthenticated()
  const agent = session.role === 'atendente'
  const location = useLocation()
  const created = (location.state as { created?: boolean } | null)?.created === true
  const ticket = useTicket(id)
  const events = useTicketEvents(id, ticket.isSuccess)
  const [flash, setFlash] = useState<string | null>(null)

  useEffect(() => {
    if (!flash) return
    const timer = window.setTimeout(() => setFlash(null), 8000)
    return () => window.clearTimeout(timer)
  }, [flash])

  if (ticket.isPending) {
    return (
      <>
        <BackLink agent={agent} />
        <h1 className="visually-hidden">Carregando chamado</h1>
        <div className={styles.headSkeleton} aria-hidden="true">
          <span />
          <span />
        </div>
        <Skeleton rows={3} label="Carregando chamado" />
      </>
    )
  }

  if (ticket.isError) {
    return (
      <>
        <BackLink agent={agent} />
        <h1 className="visually-hidden">Não foi possível abrir o chamado</h1>
        <ErrorState error={ticket.error} subject="o chamado" onRetry={() => void ticket.refetch()} />
      </>
    )
  }

  const data = ticket.data
  const mine = agent && data.assignee !== null && data.assignee === session.userId
  const working = mine && (data.status === 'atribuido' || data.status === 'respondido')
  const pending = working ? pendingSuggestion(events.data) : null

  return (
    <>
      <BackLink agent={agent} />
      <header className={styles.head}>
        <p className={`${ui.eyebrow} tabular`}>Chamado #{shortId(data.id)}</p>
        <h1 className={styles.title}>{data.title}</h1>
        <div className={styles.tags}>
          <PriorityTag priority={data.priority} withHours />
          <StatusTag status={data.status} />
          <span className={styles.opened}>
            Aberto em <time dateTime={data.created}>{formatLongDateTime(data.created)}</time>
          </span>
        </div>
      </header>

      <div className={styles.flashArea} aria-live="polite">
        {created && !flash && (
          <Notice tone="success" live="off">
            Chamado aberto. O prazo de {PRIORITY_HOURS[data.priority]} h já está contando; as respostas aparecem no histórico.
          </Notice>
        )}
        {flash && (
          <Notice tone="success" live="off">
            {flash}
          </Notice>
        )}
      </div>

      <div className={styles.layout}>
        <div className={styles.primary}>
          <section className={`${ui.panel} ${styles.section}`} aria-labelledby="descricao">
            <h2 id="descricao" className={styles.sectionTitle}>
              Descrição
            </h2>
            <p className={styles.description}>{data.description}</p>
          </section>

          {working && (
            <section className={`${ui.panel} ${styles.section} ${styles.workspace}`} aria-label="Responder ao solicitante">
              <SuggestionPanel ticketId={data.id} pending={pending} onDone={setFlash} />
              <div className={styles.divider} role="presentation">
                <span>ou escreva você mesmo</span>
              </div>
              <ReplyComposer ticket={data} onDone={setFlash} demoted={pending !== null} />
            </section>
          )}

          <section className={`${ui.panel} ${styles.section}`} aria-labelledby="historico">
            <h2 id="historico" className={styles.sectionTitle}>
              Histórico
            </h2>
            {events.isPending ? (
              <Skeleton rows={2} label="Carregando histórico" />
            ) : events.isError ? (
              <ErrorState error={events.error} subject="o histórico" onRetry={() => void events.refetch()} />
            ) : (
              <Timeline events={events.data} ticket={data} viewer={session} />
            )}
          </section>
        </div>

        <aside className={styles.aside} aria-label="Prazo e atendimento">
          <section className={`${ui.panel} ${styles.section}`} aria-labelledby="prazo">
            <h2 id="prazo" className={styles.sectionTitle}>
              Prazo de atendimento
            </h2>
            <SlaMeter ticket={data} size="full" />
          </section>

          {agent && (
            <section className={`${ui.panel} ${styles.section}`} aria-labelledby="atendimento">
              <h2 id="atendimento" className={styles.sectionTitle}>
                Atendimento
              </h2>
              <AgentActions ticket={data} userId={session.userId} onDone={setFlash} />
            </section>
          )}

          <section className={`${ui.panel} ${styles.section}`} aria-labelledby="detalhes">
            <h2 id="detalhes" className={styles.sectionTitle}>
              Detalhes
            </h2>
            <dl className={styles.details}>
              <div>
                <dt>Responsável</dt>
                <dd>{agent ? assigneeLabel(data, session.userId) : data.assignee ? 'Equipe de suporte' : 'Aguardando atendente'}</dd>
              </div>
              <div>
                <dt>Vence em</dt>
                <dd>
                  <time dateTime={data.deadline}>{formatLongDateTime(data.deadline)}</time>
                </dd>
              </div>
              {data.closed && (
                <div>
                  <dt>Encerrado em</dt>
                  <dd>
                    <time dateTime={data.closed}>{formatLongDateTime(data.closed)}</time>
                  </dd>
                </div>
              )}
              <div>
                <dt>Identificador</dt>
                <dd className={styles.mono}>{data.id}</dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>
    </>
  )
}
