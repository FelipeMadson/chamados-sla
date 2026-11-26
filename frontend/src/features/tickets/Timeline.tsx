import type { ReactNode } from 'react'
import { BookOpen, Check, CircleDot, MessageSquareText, PenLine, Sparkles, UserCheck, X, Lock } from 'lucide-react'
import { formatDateTime } from '../../lib/format'
import type { Role, Ticket, TicketEvent } from '../../lib/types'
import styles from './Timeline.module.css'

interface Viewer {
  userId: string | null
  role: Role
}

export function actorLabel(actor: string, ticket: Ticket, viewer: Viewer): string {
  if (actor === viewer.userId) return 'Você'
  if (actor === ticket.owner) return 'Solicitante'
  return viewer.role === 'atendente' ? 'Outro atendente' : 'Equipe de suporte'
}

const DECISION_TEXT: Record<string, string> = {
  aceita: 'aceitou a sugestão e publicou como resposta',
  editada: 'editou a sugestão e publicou como resposta',
  descartada: 'descartou a sugestão',
}

interface Described {
  icon: ReactNode
  title: ReactNode
  body?: ReactNode
  tone?: 'reply' | 'ai' | 'muted' | 'done'
}

function describe(event: TicketEvent, actor: string): Described {
  const data = event.data
  switch (event.kind) {
    case 'aberto':
      return { icon: <CircleDot size={14} />, title: <><strong>{actor}</strong> abriu o chamado</> }
    case 'atribuido':
      return { icon: <UserCheck size={14} />, title: <><strong>{actor}</strong> assumiu o atendimento</> }
    case 'resposta':
      return {
        icon: <MessageSquareText size={14} />,
        title: <><strong>{actor}</strong> respondeu</>,
        body: <p className={styles.message}>{String(data.text ?? '')}</p>,
        tone: 'reply',
      }
    case 'sugestao':
      return {
        icon: <Sparkles size={14} />,
        title: <><strong>{actor}</strong> gerou uma sugestão</>,
        body: (
          <p className={styles.source}>
            <BookOpen size={13} aria-hidden="true" />
            Fonte: {String(data.article_title ?? 'artigo')}
            {data.category ? ` · ${String(data.category)}` : ''}
            {data.simulada === true && <span className={styles.simulated}>Simulada</span>}
          </p>
        ),
        tone: 'ai',
      }
    case 'decisao': {
      const decision = String(data.decision ?? '')
      const icon = decision === 'descartada' ? <X size={14} /> : decision === 'editada' ? <PenLine size={14} /> : <Check size={14} />
      return {
        icon,
        title: <><strong>{actor}</strong> {DECISION_TEXT[decision] ?? 'revisou a sugestão'}</>,
        tone: 'muted',
      }
    }
    case 'encerrado':
      return { icon: <Lock size={14} />, title: <><strong>{actor}</strong> encerrou o chamado</>, tone: 'done' }
    default:
      return { icon: <CircleDot size={14} />, title: <><strong>{actor}</strong> atualizou o chamado</>, tone: 'muted' }
  }
}

export function Timeline({ events, ticket, viewer }: { events: TicketEvent[]; ticket: Ticket; viewer: Viewer }) {
  return (
    <ol className={styles.timeline}>
      {events.map(event => {
        const item = describe(event, actorLabel(event.actor, ticket, viewer))
        return (
          <li key={event.id} className={`${styles.item} ${item.tone ? styles[item.tone] : ''}`}>
            <span className={styles.dot} aria-hidden="true">
              {item.icon}
            </span>
            <div className={styles.content}>
              <p className={styles.line}>
                <span>{item.title}</span>
                <time className={`${styles.time} tabular`} dateTime={event.at}>
                  {formatDateTime(event.at)}
                </time>
              </p>
              {item.body}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
