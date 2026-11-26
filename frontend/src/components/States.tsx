import type { ReactNode } from 'react'
import { CircleAlert, CircleCheck, Info, RotateCw, TriangleAlert, WifiOff, Lock, SearchX, GitMerge } from 'lucide-react'
import { ApiError } from '../lib/api'
import styles from './States.module.css'
import ui from './ui.module.css'

export function Skeleton({ rows = 4, label = 'Carregando' }: { rows?: number; label?: string }) {
  return (
    <div className={styles.skeleton} role="status" aria-live="polite">
      <span className="visually-hidden">{label}…</span>
      {Array.from({ length: rows }, (_, index) => (
        <div className={styles.skeletonRow} key={index} aria-hidden="true">
          <span className={styles.bone} style={{ width: `${62 - ((index * 13) % 24)}%` }} />
          <span className={styles.bone} style={{ width: '18%' }} />
          <span className={styles.bone} style={{ width: '12%' }} />
        </div>
      ))}
    </div>
  )
}

interface EmptyProps {
  title: string
  children?: ReactNode
  action?: ReactNode
  icon?: ReactNode
}

export function EmptyState({ title, children, action, icon }: EmptyProps) {
  return (
    <div className={styles.empty}>
      {icon && (
        <span className={styles.emptyIcon} aria-hidden="true">
          {icon}
        </span>
      )}
      <h2 className={styles.emptyTitle}>{title}</h2>
      {children && <p className={styles.emptyText}>{children}</p>}
      {action && <div className={styles.emptyAction}>{action}</div>}
    </div>
  )
}

interface ErrorCopy {
  title: string
  text: string
  icon: ReactNode
  retryable: boolean
}

export function describeError(error: unknown, subject = 'os dados'): ErrorCopy {
  const status = error instanceof ApiError ? error.status : -1
  switch (status) {
    case 0:
      return {
        title: 'Sem conexão com a central',
        text: 'A API não respondeu. Se ela estiver hospedada em plano gratuito, pode levar cerca de um minuto para acordar.',
        icon: <WifiOff size={20} />,
        retryable: true,
      }
    case 403:
      return {
        title: 'Acesso não permitido',
        text: 'Seu perfil não tem permissão para ver esta área. Volte à lista de chamados.',
        icon: <Lock size={20} />,
        retryable: false,
      }
    case 404:
      return {
        title: 'Chamado não encontrado',
        text: 'Este chamado não existe ou não pertence à sua conta. Confira o endereço ou volte à lista.',
        icon: <SearchX size={20} />,
        retryable: false,
      }
    case 409:
      return {
        title: 'O chamado mudou',
        text: 'Outra ação alterou este chamado antes da sua. Atualizamos os dados para você conferir o estado atual.',
        icon: <GitMerge size={20} />,
        retryable: true,
      }
    case 429:
      return {
        title: 'Muitas solicitações',
        text: `Aguarde ${(error as ApiError).retryAfter} s e tente de novo.`,
        icon: <TriangleAlert size={20} />,
        retryable: true,
      }
    default:
      return {
        title: `Não foi possível carregar ${subject}`,
        text: 'A central encontrou um problema temporário. Tente novamente em instantes.',
        icon: <CircleAlert size={20} />,
        retryable: true,
      }
  }
}

interface ErrorStateProps {
  error: unknown
  subject?: string
  onRetry?: () => void
  action?: ReactNode
}

export function ErrorState({ error, subject, onRetry, action }: ErrorStateProps) {
  const copy = describeError(error, subject)
  return (
    <div className={styles.failure} role="alert">
      <span className={styles.errorIcon} aria-hidden="true">
        {copy.icon}
      </span>
      <div className={styles.errorBody}>
        <h2 className={styles.errorTitle}>{copy.title}</h2>
        <p>{copy.text}</p>
        {(onRetry && copy.retryable) || action ? (
          <div className={styles.errorActions}>
            {onRetry && copy.retryable && (
              <button type="button" className={`${ui.button} ${ui.secondary} ${ui.small}`} onClick={onRetry}>
                <RotateCw size={14} aria-hidden="true" />
                Tentar de novo
              </button>
            )}
            {action}
          </div>
        ) : null}
      </div>
    </div>
  )
}

type Tone = 'info' | 'success' | 'warning' | 'error'

const TONE_ICON: Record<Tone, ReactNode> = {
  info: <Info size={16} />,
  success: <CircleCheck size={16} />,
  warning: <TriangleAlert size={16} />,
  error: <CircleAlert size={16} />,
}

interface NoticeProps {
  tone?: Tone
  title?: string
  children: ReactNode
  /** `alert` interrompe o leitor de tela; `status` aguarda a fala atual. */
  live?: 'alert' | 'status' | 'off'
  id?: string
}

export function Notice({ tone = 'info', title, children, live = 'status', id }: NoticeProps) {
  return (
    <div className={`${styles.notice} ${styles[tone]}`} role={live === 'off' ? undefined : live} id={id}>
      <span className={styles.noticeIcon} aria-hidden="true">
        {TONE_ICON[tone]}
      </span>
      <div>
        {title && <strong className={styles.noticeTitle}>{title}</strong>}
        <div className={styles.noticeText}>{children}</div>
      </div>
    </div>
  )
}

/** Mensagem curta de uma ação concluída ou recusada, com texto específico por status. */
export function ActionError({ error }: { error: unknown }) {
  const copy = describeError(error)
  return (
    <Notice tone={error instanceof ApiError && error.status === 409 ? 'warning' : 'error'} title={copy.title} live="alert">
      {copy.text}
    </Notice>
  )
}
