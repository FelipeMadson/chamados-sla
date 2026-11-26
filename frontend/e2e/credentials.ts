import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/** Lê as senhas de demonstração do ambiente ou do backend/.env local (nunca versionado). */
function fromBackendEnv(): Record<string, string> {
  const file = resolve(import.meta.dirname, '../../backend/.env')
  if (!existsSync(file)) return {}
  return Object.fromEntries(
    readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .map(line => line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/))
      .filter((match): match is RegExpMatchArray => match !== null)
      .map(([, key, value]) => [key, value.replace(/^(['"])(.*)\1$/, '$2')]),
  )
}

const local = fromBackendEnv()

function secret(name: string, fallback: string): string {
  const value = process.env[name] || local[fallback]
  if (!value) throw new Error(`Defina ${name} (ou ${fallback} em backend/.env) para rodar o e2e.`)
  return value
}

export const requester = { login: 'solicitante.demo', password: secret('E2E_REQUESTER_PASSWORD', 'DEMO_REQUESTER_PASSWORD') }
export const agent = { login: 'atendente.demo', password: secret('E2E_AGENT_PASSWORD', 'DEMO_AGENT_PASSWORD') }
