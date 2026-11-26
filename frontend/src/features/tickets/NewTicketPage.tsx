import { useId, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, LoaderCircle } from 'lucide-react'
import { ApiError } from '../../lib/api'
import { PRIORITY_HOURS, PRIORITY_LABEL } from '../../lib/format'
import type { Priority } from '../../lib/types'
import { LIMITS, charCount, requiredText } from '../../lib/validation'
import { Field, describedBy } from '../../components/Field'
import { ActionError } from '../../components/States'
import ui from '../../components/ui.module.css'
import { useCreateTicket } from './queries'
import styles from './NewTicketPage.module.css'

const PRIORITIES: { value: Priority; detail: string }[] = [
  { value: 'alta', detail: 'Impede o trabalho de alguém agora.' },
  { value: 'media', detail: 'Atrapalha, mas existe alternativa.' },
  { value: 'baixa', detail: 'Ajuste ou dúvida sem urgência.' },
]

type Errors = Partial<Record<'title' | 'description', string>>

function validate(title: string, description: string): Errors {
  const errors: Errors = {}
  const titleError = requiredText(title, LIMITS.title, 'um título')
  const descriptionError = requiredText(description, LIMITS.text, 'uma descrição')
  if (titleError) errors.title = titleError
  if (descriptionError) errors.description = descriptionError
  return errors
}

/** Converte `fields` de um 422 da API em mensagens por campo. */
function serverErrors(error: unknown): Errors {
  if (!(error instanceof ApiError) || error.status !== 422) return {}
  const errors: Errors = {}
  for (const issue of error.fields) {
    const field = issue.loc[issue.loc.length - 1]
    if (field === 'title') errors.title = 'A API recusou o título. Use de 1 a 160 caracteres.'
    if (field === 'description') errors.description = 'A API recusou a descrição. Use de 1 a 4.000 caracteres.'
  }
  return errors
}

export function NewTicketPage() {
  const ids = useId()
  const navigate = useNavigate()
  const create = useCreateTicket()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState<Priority>('media')
  const [submitted, setSubmitted] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const descriptionRef = useRef<HTMLTextAreaElement>(null)

  const clientErrors = submitted ? validate(title, description) : {}
  const errors: Errors = { ...serverErrors(create.error), ...clientErrors }
  const fieldIds = { title: `${ids}-title`, description: `${ids}-description`, priority: `${ids}-priority` }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (create.isPending) return
    setSubmitted(true)
    const found = validate(title, description)
    if (found.title) return titleRef.current?.focus()
    if (found.description) return descriptionRef.current?.focus()
    create.mutate(
      { title: title.trim(), description: description.trim(), priority },
      { onSuccess: ticket => navigate(`/chamados/${ticket.id}`, { state: { created: true } }) },
    )
  }

  const showGenericError = create.isError && Object.keys(serverErrors(create.error)).length === 0

  return (
    <div className={styles.page}>
      <Link to="/" className={styles.back}>
        <ArrowLeft size={15} aria-hidden="true" />
        Meus chamados
      </Link>
      <header className={styles.head}>
        <h1 className={styles.title}>Novo chamado</h1>
        <p className={styles.subtitle}>
          O prazo de atendimento começa a contar assim que você enviar. Quanto mais contexto, mais rápida a resposta.
        </p>
      </header>

      <form className={`${ui.panel} ${styles.form}`} onSubmit={submit} noValidate aria-busy={create.isPending}>
        <Field
          id={fieldIds.title}
          label="Título"
          hint="Resuma o problema em uma frase. Ex.: Erro ao conectar na VPN."
          error={errors.title}
          counter={{ value: charCount(title), max: LIMITS.title }}
        >
          <input
            id={fieldIds.title}
            ref={titleRef}
            className={ui.input}
            name="title"
            autoComplete="off"
            value={title}
            onChange={event => setTitle(event.target.value)}
            aria-invalid={!!errors.title}
            aria-describedby={`${describedBy(fieldIds.title, errors.title)} ${fieldIds.title}-counter`}
            required
          />
        </Field>

        <Field
          id={fieldIds.description}
          label="Descrição"
          hint="Conte o que aconteceu, a mensagem de erro e o que você já tentou. Nunca informe senhas."
          error={errors.description}
          counter={{ value: charCount(description), max: LIMITS.text }}
        >
          <textarea
            id={fieldIds.description}
            ref={descriptionRef}
            className={ui.input}
            name="description"
            rows={7}
            value={description}
            onChange={event => setDescription(event.target.value)}
            aria-invalid={!!errors.description}
            aria-describedby={`${describedBy(fieldIds.description, errors.description)} ${fieldIds.description}-counter`}
            required
          />
        </Field>

        <fieldset className={styles.priorities}>
          <legend className={ui.label}>Prioridade</legend>
          <div className={styles.priorityGrid}>
            {PRIORITIES.map(option => (
              <label key={option.value} className={styles.priorityOption}>
                <input
                  type="radio"
                  name="priority"
                  value={option.value}
                  checked={priority === option.value}
                  onChange={() => setPriority(option.value)}
                />
                <span className={styles.priorityBody}>
                  <span className={styles.priorityName}>
                    {PRIORITY_LABEL[option.value]}
                    <span className={`${styles.priorityHours} tabular`}>prazo {PRIORITY_HOURS[option.value]} h</span>
                  </span>
                  <span className={styles.priorityDetail}>{option.detail}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {showGenericError && <ActionError error={create.error} />}

        <div className={styles.actions}>
          <Link to="/" className={`${ui.button} ${ui.ghost}`}>
            Cancelar
          </Link>
          <button type="submit" className={`${ui.button} ${ui.primary}`} disabled={create.isPending}>
            {create.isPending ? (
              <>
                <LoaderCircle size={17} className={ui.spin} aria-hidden="true" />
                Abrindo chamado…
              </>
            ) : (
              <>
                Abrir chamado
                <ArrowRight size={17} aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  )
}
