// Limites espelhando backend/app/schemas.py (Short = 160, Long = 4000, login = 80, senha = 128).
export const LIMITS = { title: 160, text: 4000, login: 80, password: 128, search: 160 } as const

/** Conta caracteres como o Python (pontos de código), após remover espaços externos. */
export const charCount = (value: string) => [...value.trim()].length

export function requiredText(value: string, max: number, label: string): string | null {
  const length = charCount(value)
  if (length === 0) return `Informe ${label}.`
  if (length > max) return `Use no máximo ${max.toLocaleString('pt-BR')} caracteres (${length.toLocaleString('pt-BR')} agora).`
  return null
}
