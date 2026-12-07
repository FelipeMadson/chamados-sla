import { useEffect, useRef } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { BookOpen, Inbox, LogOut, Plus } from 'lucide-react'
import { useAuthenticated, useSession } from '../auth/context'
import { Brand } from './Brand'
import styles from './AppShell.module.css'

export function AppShell() {
  const session = useAuthenticated()
  const { signOut } = useSession()
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  const lastPath = useRef(pathname)
  const agent = session.role === 'atendente'

  // Ao trocar de página, leva o foco ao título para leitores de tela e teclado.
  useEffect(() => {
    if (lastPath.current === pathname) return
    lastPath.current = pathname
    const heading = main.current?.querySelector<HTMLElement>('h1')
    if (heading) {
      heading.tabIndex = -1
      heading.focus({ preventScroll: false })
    }
  }, [pathname])

  const nav = agent
    ? [
        { to: '/', label: 'Fila', icon: <Inbox size={18} aria-hidden="true" />, end: true },
        { to: '/base', label: 'Base de conhecimento', icon: <BookOpen size={18} aria-hidden="true" />, end: false },
      ]
    : [
        { to: '/', label: 'Meus chamados', icon: <Inbox size={18} aria-hidden="true" />, end: true },
        { to: '/chamados/novo', label: 'Novo chamado', icon: <Plus size={18} aria-hidden="true" />, end: true },
      ]

  return (
    <div className={styles.shell}>
      <a className={styles.skip} href="#conteudo">
        Pular para o conteúdo
      </a>
      <aside className={styles.sidebar} aria-label="Barra lateral">
        <Brand />
        <nav className={styles.nav} aria-label="Navegação principal">
          {nav.map(item => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `${styles.link} ${isActive ? styles.active : ''}`}
            >
              {item.icon}
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className={styles.account}>
          <span className={styles.rolePill}>{agent ? 'Atendente' : 'Solicitante'}</span>
          <div className={styles.who}>
            <span className={styles.avatar} aria-hidden="true">
              {agent ? 'AT' : 'SO'}
            </span>
            <span className={styles.whoText}>
              <strong>{agent ? 'Atendente' : 'Solicitante'}</strong>
              <small>{session.login}</small>
            </span>
          </div>
          <button type="button" className={styles.logout} onClick={() => signOut('manual')}>
            <LogOut size={16} aria-hidden="true" />
            <span>Sair</span>
          </button>
        </div>
      </aside>
      <main id="conteudo" className={styles.main} ref={main} tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  )
}
