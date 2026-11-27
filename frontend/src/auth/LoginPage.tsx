import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff, LoaderCircle } from 'lucide-react'
import { ApiError, DEMO, login as requestLogin, warmUp } from '../lib/api'
import { LIMITS } from '../lib/validation'
import { Brand } from '../components/Brand'
import { Field } from '../components/Field'
import { Notice } from '../components/States'
import ui from '../components/ui.module.css'
import { useSession } from './context'
import styles from './LoginPage.module.css'

/** Após este tempo sem resposta, avisamos que a API pode estar acordando (Render free tier). */
export const WAKE_NOTICE_MS = 3000

const DEMO_ACCOUNTS = [
  { login: 'solicitante.demo', label: 'Solicitante', detail: 'abre e acompanha chamados' },
  { login: 'atendente.demo', label: 'Atendente', detail: 'atende a fila e revisa sugestões' },
]

function loginErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Não foi possível entrar. Tente novamente.'
  if (error.status === 401) return 'Usuário ou senha incorretos.'
  if (error.status === 422) return 'Preencha usuário e senha dentro dos limites aceitos.'
  return error.message
}

export function LoginPage() {
  const { session, signIn, signOutReason } = useSession()
  const location = useLocation()
  const from = (location.state as { from?: unknown } | null)?.from
  // Só aceita caminhos internos, evitando redirecionamento aberto.
  const target = typeof from === 'string' && /^\/(?![/\\])/.test(from) ? from : '/'
  const ids = useId()

  const [loginValue, setLoginValue] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [waking, setWaking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lockedUntil, setLockedUntil] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const passwordRef = useRef<HTMLInputElement>(null)
  const controller = useRef<AbortController | null>(null)

  // Na demonstração a conta de atendente já vem preenchida; a senha fictícia fica fora do build normal.
  useEffect(() => {
    if (!DEMO) return
    let active = true
    void import('virtual:demo/credentials').then(({ DEMO_PASSWORD }) => {
      if (!active) return
      setLoginValue(current => current || 'atendente.demo')
      setPassword(current => current || DEMO_PASSWORD)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    warmUp()
    return () => controller.current?.abort()
  }, [])

  useEffect(() => {
    if (!lockedUntil) return
    const timer = window.setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (current >= lockedUntil) {
        setLockedUntil(0)
        setError(null)
      }
    }, 250)
    return () => window.clearInterval(timer)
  }, [lockedUntil])

  if (session) return <Navigate to={target} replace />

  const wait = lockedUntil ? Math.max(0, Math.ceil((lockedUntil - now) / 1000)) : 0
  const rateLimited = wait > 0

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || rateLimited) return
    const name = loginValue.trim()
    if (!name || !password) {
      setError('Informe usuário e senha.')
      return
    }
    setBusy(true)
    setError(null)
    const wakeTimer = window.setTimeout(() => setWaking(true), WAKE_NOTICE_MS)
    controller.current = new AbortController()
    try {
      const token = await requestLogin({ login: name, password }, controller.current.signal)
      setPassword('')
      signIn(token, name)
    } catch (cause) {
      if (controller.current?.signal.aborted) return
      setError(loginErrorMessage(cause))
      if (cause instanceof ApiError && cause.status === 429) {
        const current = Date.now()
        setNow(current)
        setLockedUntil(current + cause.retryAfter * 1000)
      }
    } finally {
      window.clearTimeout(wakeTimer)
      setWaking(false)
      setBusy(false)
    }
  }

  async function pickDemo(account: string) {
    setLoginValue(account)
    setError(null)
    if (DEMO) {
      const { DEMO_PASSWORD } = await import('virtual:demo/credentials')
      setPassword(DEMO_PASSWORD)
    }
    passwordRef.current?.focus()
  }

  return (
    <div className={styles.page}>
      <section className={styles.cover} aria-labelledby={`${ids}-pitch`}>
        <Brand inverse />
        <div className={styles.pitch}>
          <p className={styles.kicker}>Central de suporte interno</p>
          <h1 id={`${ids}-pitch`} className={styles.headline}>
            Chamados organizados pelo prazo. Respostas com fonte.
          </h1>
          <p className={styles.lede}>
            A fila mostra o que vence primeiro. Sugestões citam a documentação da equipe, e nada chega ao
            solicitante sem revisão do atendente.
          </p>
        </div>
        <figure className={styles.legend} aria-label="Como ler o prazo de atendimento">
          <figcaption className={styles.legendTitle}>Como ler o prazo</figcaption>
          <ul>
            <li>
              <span className={`${styles.legendTrack} ${styles.legendOk}`} aria-hidden="true">
                <span />
              </span>
              <span>
                <strong>No prazo</strong> mais de 25% do tempo disponível
              </span>
            </li>
            <li>
              <span className={`${styles.legendTrack} ${styles.legendRisk}`} aria-hidden="true">
                <span />
              </span>
              <span>
                <strong>Em risco</strong> últimos 25% do prazo
              </span>
            </li>
            <li>
              <span className={`${styles.legendTrack} ${styles.legendLate}`} aria-hidden="true">
                <span />
              </span>
              <span>
                <strong>Estourado</strong> o prazo venceu
              </span>
            </li>
          </ul>
          <p className={styles.legendFoot}>Alta vence em 4 h, média em 24 h e baixa em 72 h corridas.</p>
        </figure>
      </section>

      <main className={styles.formSide}>
        <div className={styles.formWrap}>
          <h2 className={styles.title}>Entrar</h2>
          <p className={styles.subtitle}>Acesse com sua conta da central.</p>

          {signOutReason === 'expired' && (
            <Notice tone="warning" title="Sua sessão terminou">
              Por segurança, o acesso expira em 15 minutos e não fica salvo no navegador. Entre novamente.
            </Notice>
          )}

          <form className={styles.form} onSubmit={submit} noValidate aria-busy={busy}>
            <Field id={`${ids}-login`} label="Usuário">
              <input
                id={`${ids}-login`}
                className={ui.input}
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={LIMITS.login}
                value={loginValue}
                onChange={event => setLoginValue(event.target.value)}
                required
              />
            </Field>
            <Field id={`${ids}-password`} label="Senha">
              <div className={styles.passwordBox}>
                <input
                  id={`${ids}-password`}
                  ref={passwordRef}
                  className={ui.input}
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  maxLength={LIMITS.password}
                  value={password}
                  onChange={event => setPassword(event.target.value)}
                  required
                />
                <button
                  type="button"
                  className={styles.reveal}
                  onClick={() => setShowPassword(value => !value)}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                >
                  {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                </button>
              </div>
            </Field>

            {error !== null && !rateLimited && (
              <Notice tone="error" live="alert">
                {error}
              </Notice>
            )}
            {rateLimited && (
              <Notice tone="warning" title="Muitas tentativas" live="alert">
                Por segurança, aguarde <span className="tabular">{wait}</span> s para tentar de novo.
              </Notice>
            )}
            {waking && (
              <Notice tone="info" title="Acordando o servidor">
                A API da demonstração hiberna quando fica sem uso. A primeira conexão pode levar cerca de um minuto;
                mantenha esta página aberta.
              </Notice>
            )}

            <button type="submit" className={`${ui.button} ${ui.primary} ${ui.block}`} disabled={busy || rateLimited}>
              {busy ? (
                <>
                  <LoaderCircle size={17} className={ui.spin} aria-hidden="true" />
                  Entrando…
                </>
              ) : rateLimited ? (
                <>Aguarde {wait} s</>
              ) : (
                <>
                  Entrar
                  <ArrowRight size={17} aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          <section className={styles.demo} aria-labelledby={`${ids}-demo`}>
            <h3 id={`${ids}-demo`} className={ui.eyebrow}>
              Contas de demonstração
            </h3>
            <div className={styles.demoList}>
              {DEMO_ACCOUNTS.map(account => (
                <button
                  key={account.login}
                  type="button"
                  className={`${styles.demoButton} ${loginValue === account.login ? styles.demoActive : ''}`}
                  onClick={() => void pickDemo(account.login)}
                  aria-pressed={loginValue === account.login}
                >
                  <strong>{account.label}</strong>
                  <span>{account.detail}</span>
                  <span className={styles.fill}>{loginValue === account.login ? 'Selecionado ✓' : 'Preencher →'}</span>
                </button>
              ))}
            </div>
            <p className={styles.demoHint}>Clique em uma conta para preencher o usuário; a senha é a definida na configuração da demonstração.</p>
          </section>
        </div>
      </main>
    </div>
  )
}
