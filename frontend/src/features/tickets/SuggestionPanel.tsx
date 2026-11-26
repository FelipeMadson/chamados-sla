import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, Check, LoaderCircle, PenLine, RotateCw, Sparkles, X } from 'lucide-react'
import type { DecisionKind } from '../../lib/types'
import { LIMITS, charCount, requiredText } from '../../lib/validation'
import { Field, describedBy } from '../../components/Field'
import { ActionError, Notice } from '../../components/States'
import ui from '../../components/ui.module.css'
import { useDecideSuggestion, useGenerateSuggestion, type PendingSuggestion } from './queries'
import styles from './SuggestionPanel.module.css'

const DONE_MESSAGE: Record<DecisionKind, string> = {
  aceita: 'Sugestão aceita e publicada como resposta ao solicitante.',
  editada: 'Versão editada publicada como resposta ao solicitante.',
  descartada: 'Sugestão descartada. Nada foi enviado ao solicitante.',
}

interface Props {
  ticketId: string
  pending: PendingSuggestion | null
  onDone: (message: string) => void
}

export function SuggestionPanel({ ticketId, pending, onDone }: Props) {
  const ids = useId()
  const generate = useGenerateSuggestion(ticketId)
  const decide = useDecideSuggestion(ticketId)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [draftTouched, setDraftTouched] = useState(false)

  const draftError = draftTouched ? requiredText(draft, LIMITS.text, 'o texto da resposta') : null
  const result = generate.data?.status
  const busy = decide.isPending

  function startEdit(text: string) {
    setDraft(text)
    setDraftTouched(false)
    setEditing(true)
  }

  function submitDecision(decision: DecisionKind) {
    if (!pending || busy) return
    if (decision === 'editada') {
      setDraftTouched(true)
      if (requiredText(draft, LIMITS.text, 'o texto')) return
    }
    decide.mutate(
      { suggestionId: pending.id, decision, text: decision === 'editada' ? draft.trim() : undefined },
      {
        onSuccess: () => {
          setEditing(false)
          generate.reset()
          onDone(DONE_MESSAGE[decision])
        },
      },
    )
  }

  return (
    <section className={styles.panel} aria-labelledby={`${ids}-title`} aria-busy={generate.isPending || busy}>
      <header className={styles.head}>
        <div className={styles.headText}>
          <h2 id={`${ids}-title`} className={styles.title}>
            <Sparkles size={16} aria-hidden="true" />
            Sugestão de resposta
          </h2>
          <p className={styles.lead}>
            Redigida a partir de um artigo da base. Você revisa antes de qualquer envio.
          </p>
        </div>
        {!pending && !generate.isPending && (
          <button
            type="button"
            className={`${ui.button} ${ui.secondary} ${ui.small}`}
            onClick={() => generate.mutate()}
          >
            {result === 'sem_fonte' || result === 'indisponivel' ? (
              <>
                <RotateCw size={14} aria-hidden="true" />
                Tentar de novo
              </>
            ) : (
              <>
                <Sparkles size={14} aria-hidden="true" />
                Gerar sugestão
              </>
            )}
          </button>
        )}
      </header>

      {generate.isPending && (
        <div className={styles.loading} role="status">
          <LoaderCircle size={16} className={ui.spin} aria-hidden="true" />
          Buscando um artigo relacionado e redigindo a sugestão…
        </div>
      )}

      {!pending && !generate.isPending && result === 'sem_fonte' && (
        <Notice tone="warning" title="Nenhum artigo correspondente">
          A base de conhecimento não tem um artigo que combine com o título deste chamado, então não há sugestão com
          fonte. Escreva a resposta manualmente abaixo.
        </Notice>
      )}
      {!pending && !generate.isPending && result === 'indisponivel' && (
        <Notice tone="warning" title="Serviço de sugestões indisponível">
          O provedor de texto não respondeu agora. Nada foi gravado; a resposta manual abaixo continua disponível.
        </Notice>
      )}
      {generate.isError && <ActionError error={generate.error} />}

      {pending && (
        <article className={styles.card} aria-label="Sugestão pendente de revisão">
          <div className={styles.cardMeta}>
            <span className={styles.source}>
              <BookOpen size={14} aria-hidden="true" />
              <span>
                Fonte:{' '}
                <Link to={`/base?${new URLSearchParams({ q: pending.article_title })}#artigo-${pending.article_id}`}>
                  <strong>{pending.article_title}</strong>
                </Link>
                {pending.category && <span className={styles.category}> · {pending.category}</span>}
              </span>
            </span>
            {pending.simulada && (
              <span className={styles.simulated}>Sugestão simulada</span>
            )}
          </div>

          {editing ? (
            <Field
              id={`${ids}-draft`}
              label="Editar antes de publicar"
              hint="O solicitante verá exatamente este texto."
              error={draftError}
              counter={{ value: charCount(draft), max: LIMITS.text }}
            >
              <textarea
                id={`${ids}-draft`}
                className={ui.input}
                rows={6}
                value={draft}
                onChange={event => setDraft(event.target.value)}
                onBlur={() => setDraftTouched(true)}
                aria-invalid={!!draftError}
                aria-describedby={`${describedBy(`${ids}-draft`, draftError)} ${ids}-draft-counter`}
              />
            </Field>
          ) : (
            <p className={styles.text}>{pending.text}</p>
          )}

          {pending.simulada && (
            <p className={styles.simulatedNote}>
              Texto montado pelo provedor simulado da demonstração, sem modelo de linguagem externo.
            </p>
          )}

          {decide.isError && <ActionError error={decide.error} />}

          <div className={styles.actions}>
            {editing ? (
              <>
                <button
                  type="button"
                  className={`${ui.button} ${ui.primary} ${ui.small}`}
                  onClick={() => submitDecision('editada')}
                  disabled={busy}
                >
                  {busy ? <LoaderCircle size={14} className={ui.spin} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
                  Publicar versão editada
                </button>
                <button
                  type="button"
                  className={`${ui.button} ${ui.ghost} ${ui.small}`}
                  onClick={() => setEditing(false)}
                  disabled={busy}
                >
                  Cancelar edição
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={`${ui.button} ${ui.primary} ${ui.small}`}
                  onClick={() => submitDecision('aceita')}
                  disabled={busy}
                >
                  {busy ? <LoaderCircle size={14} className={ui.spin} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
                  Aceitar e publicar
                </button>
                <button
                  type="button"
                  className={`${ui.button} ${ui.secondary} ${ui.small}`}
                  onClick={() => startEdit(pending.text)}
                  disabled={busy}
                >
                  <PenLine size={14} aria-hidden="true" />
                  Editar
                </button>
                <button
                  type="button"
                  className={`${ui.button} ${ui.ghost} ${ui.small} ${styles.discard}`}
                  onClick={() => submitDecision('descartada')}
                  disabled={busy}
                >
                  <X size={14} aria-hidden="true" />
                  Descartar
                </button>
              </>
            )}
          </div>
        </article>
      )}
    </section>
  )
}
