import { describe, expect, it } from 'vitest'
import { LIMITS, charCount, requiredText } from './validation'

describe('validação espelhando os limites da API', () => {
  it('conta caracteres por code point, ignorando espaços nas pontas', () => {
    expect(charCount('  ação  ')).toBe(4)
    expect(charCount('👍🏽')).toBe(2)
  })

  it('exige texto e respeita o máximo', () => {
    expect(requiredText('   ', LIMITS.title, 'o título')).toMatch(/título/)
    expect(requiredText('a'.repeat(LIMITS.title), LIMITS.title, 'o título')).toBeNull()
    expect(requiredText('a'.repeat(LIMITS.title + 1), LIMITS.title, 'o título')).toMatch(/160/)
  })
})
