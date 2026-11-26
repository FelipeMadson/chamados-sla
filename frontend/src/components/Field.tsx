import type { ReactNode } from 'react'
import { CircleAlert } from 'lucide-react'
import ui from './ui.module.css'

interface FieldProps {
  id: string
  label: string
  hint?: ReactNode
  error?: string | null
  counter?: { value: number; max: number }
  children: ReactNode
}

/** Rótulo, dica, contador e erro ligados ao controle por id (o controle usa `describedBy(id)`). */
export function Field({ id, label, hint, error, counter, children }: FieldProps) {
  const over = counter ? counter.value > counter.max : false
  return (
    <div className={ui.field}>
      <div className={ui.labelRow}>
        <label className={ui.label} htmlFor={id}>
          {label}
        </label>
        {counter && (
          <span className={`${ui.counter} ${over ? ui.counterOver : ''}`} id={`${id}-counter`}>
            <span className="visually-hidden">Caracteres usados: </span>
            {counter.value.toLocaleString('pt-BR')}/{counter.max.toLocaleString('pt-BR')}
          </span>
        )}
      </div>
      {children}
      {hint && !error && (
        <p className={ui.hint} id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {error && (
        <p className={ui.fieldError} id={`${id}-error`}>
          <CircleAlert size={14} aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  )
}

export function describedBy(id: string, error?: string | null, hasHint = true): string | undefined {
  if (error) return `${id}-error`
  return hasHint ? `${id}-hint` : undefined
}
