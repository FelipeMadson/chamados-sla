import { describe, expect, it } from 'vitest'
import { assigneeLabel, countByStatus, formatDuration, shortId, slaProgress, slaSentence } from './format'

describe('formatDuration', () => {
  it.each([
    [0, 'menos de 1 min'],
    [59, 'menos de 1 min'],
    [12 * 60, '12 min'],
    [3 * 3600 + 5 * 60, '3 h 05 min'],
    [4 * 3600, '4 h'],
    [2 * 86400 + 4 * 3600 + 59 * 60, '2 d 4 h'],
    [3 * 86400, '3 d'],
    [-(90 * 60), '1 h 30 min'],
  ])('%i s → %s', (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected)
  })
})

describe('slaSentence', () => {
  it('descreve prazo aberto, vencido e encerrado', () => {
    expect(slaSentence({ sla: { seconds_remaining: 5400, state: 'no_prazo' }, closed: null })).toBe('1 h 30 min restantes')
    expect(slaSentence({ sla: { seconds_remaining: -600, state: 'estourado' }, closed: null })).toBe('Vencido há 10 min')
    expect(slaSentence({ sla: { seconds_remaining: 3600, state: 'no_prazo' }, closed: '2026-11-26T13:00:00Z' })).toBe(
      'Encerrado com 1 h de folga',
    )
    expect(slaSentence({ sla: { seconds_remaining: -7200, state: 'estourado' }, closed: '2026-11-26T18:00:00Z' })).toBe(
      'Encerrado 2 h após o prazo',
    )
  })
})

describe('slaProgress', () => {
  const window4h = { created: '2026-11-26T12:00:00Z', deadline: '2026-11-26T16:00:00Z' }

  it('calcula a fração consumida e limita entre 0 e 1', () => {
    expect(slaProgress({ ...window4h, sla: { seconds_remaining: 3600, state: 'em_risco' } })).toBeCloseTo(0.75)
    expect(slaProgress({ ...window4h, sla: { seconds_remaining: -60, state: 'estourado' } })).toBe(1)
    expect(slaProgress({ ...window4h, sla: { seconds_remaining: 99999, state: 'no_prazo' } })).toBe(0)
  })

  it('trata janela inválida como prazo esgotado', () => {
    expect(slaProgress({ created: 'x', deadline: 'y', sla: { seconds_remaining: 10, state: 'no_prazo' } })).toBe(1)
  })
})

describe('rótulos', () => {
  it('abrevia o identificador e nomeia o responsável sem expor IDs', () => {
    expect(shortId('3c30bf28-0000-4000-8000-000000000000')).toBe('3C30BF28')
    expect(assigneeLabel({ assignee: null }, 'a')).toBe('Sem responsável')
    expect(assigneeLabel({ assignee: 'a' }, 'a')).toBe('Você')
    expect(assigneeLabel({ assignee: 'b' }, 'a')).toBe('Outro atendente')
  })
})

describe('countByStatus', () => {
  it('conta por status e zera os ausentes', () => {
    const counts = countByStatus([{ status: 'aberto' }, { status: 'aberto' }, { status: 'encerrado' }])
    expect(counts.aberto).toBe(2)
    expect(counts.encerrado).toBe(1)
    expect(counts.respondido).toBe(0)
  })
})
