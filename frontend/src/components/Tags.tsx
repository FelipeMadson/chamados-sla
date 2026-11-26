import type { CSSProperties } from 'react'
import {
  PRIORITY_HOURS,
  PRIORITY_LABEL,
  SLA_LABEL,
  STATUS_LABEL,
  formatLongDateTime,
  slaProgress,
  slaSentence,
} from '../lib/format'
import type { Priority, Ticket, TicketStatus } from '../lib/types'
import styles from './Tags.module.css'

const LEVEL: Record<Priority, number> = { baixa: 1, media: 2, alta: 3 }

/** Prioridade como sinal de três barras + rótulo: legível sem depender de cor. */
export function PriorityTag({ priority, withHours = false }: { priority: Priority; withHours?: boolean }) {
  const level = LEVEL[priority]
  return (
    <span className={`${styles.priority} ${styles[`p_${priority}`]}`}>
      <span className={styles.signal} aria-hidden="true">
        {[1, 2, 3].map(bar => (
          <span key={bar} className={bar <= level ? styles.on : undefined} />
        ))}
      </span>
      <span>
        <span className="visually-hidden">Prioridade </span>
        {PRIORITY_LABEL[priority]}
        {withHours && <span className={styles.hours}> · {PRIORITY_HOURS[priority]} h</span>}
      </span>
    </span>
  )
}

export function StatusTag({ status }: { status: TicketStatus }) {
  return (
    <span className={`${styles.status} ${styles[`s_${status}`]}`}>
      <span className={styles.statusDot} aria-hidden="true" />
      {STATUS_LABEL[status]}
    </span>
  )
}

type Tone = 'ok' | 'risk' | 'late' | 'done'

function slaTone(ticket: Ticket): { tone: Tone; label: string } {
  if (ticket.closed) {
    return ticket.sla.state === 'estourado'
      ? { tone: 'done', label: 'Fora do prazo' }
      : { tone: 'done', label: 'Dentro do prazo' }
  }
  const tone: Tone = ticket.sla.state === 'no_prazo' ? 'ok' : ticket.sla.state === 'em_risco' ? 'risk' : 'late'
  return { tone, label: SLA_LABEL[ticket.sla.state] }
}

export function SlaBadge({ ticket }: { ticket: Ticket }) {
  const { tone, label } = slaTone(ticket)
  return (
    <span className={`${styles.badge} ${styles[tone]}`}>
      <span className={styles.badgeDot} aria-hidden="true" />
      <span className="visually-hidden">SLA: </span>
      {label}
    </span>
  )
}

/** Badge de SLA, tempo restante legível e trilho do prazo consumido. */
export function SlaMeter({ ticket, size = 'row' }: { ticket: Ticket; size?: 'row' | 'full' }) {
  const { tone } = slaTone(ticket)
  const progress = slaProgress(ticket)
  const style = { '--progress': progress.toFixed(3) } as CSSProperties
  return (
    <div className={`${styles.meter} ${styles[tone]} ${size === 'full' ? styles.full : ''}`}>
      <div className={styles.meterHead}>
        <SlaBadge ticket={ticket} />
        <span className={`${styles.sentence} tabular`}>{slaSentence(ticket)}</span>
      </div>
      <div className={styles.track} style={style} aria-hidden="true">
        <span className={styles.fill} />
      </div>
      {size === 'full' && (
        <p className={styles.deadline}>
          Prazo <time dateTime={ticket.deadline}>{formatLongDateTime(ticket.deadline)}</time>
          <span aria-hidden="true"> · </span>
          <span className="tabular">{Math.round(progress * 100)}% do prazo consumido</span>
        </p>
      )}
    </div>
  )
}
