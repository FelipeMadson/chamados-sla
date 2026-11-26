import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Check, LoaderCircle, Lock, Send, UserPlus } from 'lucide-react'
import { formatLongDateTime } from '../../lib/format'
import type { Ticket } from '../../lib/types'
import { LIMITS, charCount, requiredText } from '../../lib/validation'
import { Field, describedBy } from '../../components/Field'
import { ActionError, Notice } from '../../components/States'
import ui from '../../components/ui.module.css'
import { useTicketAction } from './queries'
import styles from './TicketPage.module.css'

/** Resposta manual: sempre disponível ao responsável, com ou sem sugestão. */
export function ReplyComposer({
  ticket,
  onDone,
  demoted = false,
}: {
  ticket: Ticket
  onDone: (message: string) => void
  /** Há sugestão ativa: a resposta manual deixa de ser a ação primária. */
  demoted?: boolean
}) {
  const ids = useId()
  const action = useTicketAction(ticket.id)
  const [text, setText] = useState('')
  const [touched, setTouched] = useState(false)
  const error = touched ? requiredText(text, LIMITS.text, 'o texto da resposta') : null
  const fieldId = `${ids}-reply`

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (action.isPending) return
    setTouched(true)
    if (requiredText(text, LIMITS.text, 'o texto')) return
    action.mutate(
      { type: 'reply', text: text.trim() },
      {
        onSuccess: () => {
          setText('')
          setTouched(false)
          onDone('Resposta publicada. O solicitante já pode vê-la no histórico.')
        },
      },
    )
  }

  return (
    <form className={styles.composer} onSubmit={submit} noValidate aria-busy={action.isPending}>
      <Field
        id={fieldId}
        label={ticket.status === 'respondido' ? 'Complementar resposta' : 'Resposta manual'}
        hint="Publicada direto no histórico do solicitante."
        error={error}
        counter={{ value: charCount(text), max: LIMITS.text }}
      >
        <textarea
          id={fieldId}
          className={ui.input}
          rows={5}
          value={text}
          onChange={event => setText(event.target.value)}
          aria-invalid={!!error}
          aria-describedby={`${describedBy(fieldId, error)} ${fieldId}-counter`}
        />
      </Field>
      {action.isError && <ActionError error={action.error} />}
      <div className={styles.composerActions}>
        <button type="submit" className={`${ui.button} ${demoted ? ui.secondary : ui.primary} ${ui.small}`} disabled={action.isPending}>
          {action.isPending ? (
            <LoaderCircle size={14} className={ui.spin} aria-hidden="true" />
          ) : (
            <Send size={14} aria-hidden="true" />
          )}
          Publicar resposta
        </button>
      </div>
    </form>
  )
}

interface ActionsProps {
  ticket: Ticket
  userId: string | null
  onDone: (message: string) => void
}

/** Assumir e encerrar, conforme a máquina de estados da API (aberto → atribuído → respondido → encerrado). */
export function AgentActions({ ticket, userId, onDone }: ActionsProps) {
  const ids = useId()
  const action = useTicketAction(ticket.id)
  const [confirming, setConfirming] = useState(false)
  const confirmButton = useRef<HTMLButtonElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const wasConfirming = useRef(false)
  const mine = ticket.assignee !== null && ticket.assignee === userId

  // Leva o foco à confirmação ao abri-la e devolve ao botão de origem ao cancelar.
  useEffect(() => {
    if (confirming) confirmButton.current?.focus()
    else if (wasConfirming.current) closeButton.current?.focus()
    wasConfirming.current = confirming
  }, [confirming])

  if (ticket.status === 'encerrado') {
    return (
      <p className={styles.actionText}>
        <Lock size={14} aria-hidden="true" />
        Encerrado em {ticket.closed ? formatLongDateTime(ticket.closed) : '—'}.
      </p>
    )
  }

  if (ticket.status === 'aberto') {
    return (
      <div className={styles.actionStack}>
        <p className={styles.actionText}>Ninguém assumiu este chamado ainda.</p>
        {action.isError && <ActionError error={action.error} />}
        <button
          type="button"
          className={`${ui.button} ${ui.primary} ${ui.block}`}
          disabled={action.isPending}
          onClick={() => action.mutate({ type: 'assign' }, { onSuccess: () => onDone('Chamado assumido. Agora você pode responder.') })}
        >
          {action.isPending ? <LoaderCircle size={16} className={ui.spin} aria-hidden="true" /> : <UserPlus size={16} aria-hidden="true" />}
          Assumir chamado
        </button>
      </div>
    )
  }

  if (!mine) {
    return (
      <Notice tone="info" live="off">
        Outro atendente está com este chamado. Só o responsável pode responder ou encerrar.
      </Notice>
    )
  }

  const canClose = ticket.status === 'respondido'
  return (
    <div className={styles.actionStack}>
      {action.isError && <ActionError error={action.error} />}
      {confirming ? (
        <div className={styles.confirm} role="group" aria-labelledby={`${ids}-confirm`}>
          <p id={`${ids}-confirm`}>Encerrar agora? O solicitante verá o chamado como concluído e o prazo deixa de contar.</p>
          <div className={styles.confirmActions}>
            <button
              type="button"
              className={`${ui.button} ${ui.primary} ${ui.small}`}
              disabled={action.isPending}
              onClick={() =>
                action.mutate(
                  { type: 'close' },
                  {
                    onSuccess: () => onDone('Chamado encerrado.'),
                    onSettled: () => setConfirming(false),
                  },
                )
              }
              ref={confirmButton}
            >
              {action.isPending ? <LoaderCircle size={14} className={ui.spin} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
              Confirmar encerramento
            </button>
            <button
              type="button"
              className={`${ui.button} ${ui.ghost} ${ui.small}`}
              disabled={action.isPending}
              onClick={() => setConfirming(false)}
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <>
          <button
            type="button"
            className={`${ui.button} ${ui.secondary} ${ui.block}`}
            ref={closeButton}
            disabled={!canClose}
            aria-describedby={canClose ? undefined : `${ids}-close-hint`}
            onClick={() => setConfirming(true)}
          >
            <Lock size={15} aria-hidden="true" />
            Encerrar chamado
          </button>
          {!canClose && (
            <p className={styles.hint} id={`${ids}-close-hint`}>
              Publique ao menos uma resposta antes de encerrar.
            </p>
          )}
        </>
      )}
    </div>
  )
}
