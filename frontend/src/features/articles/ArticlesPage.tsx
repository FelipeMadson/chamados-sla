import { useEffect, useId, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { BookOpen, Search } from 'lucide-react'
import { useApi } from '../../auth/context'
import type { Article } from '../../lib/types'
import { LIMITS, charCount } from '../../lib/validation'
import { EmptyState, ErrorState, Skeleton } from '../../components/States'
import ui from '../../components/ui.module.css'
import styles from './ArticlesPage.module.css'

/** Assuntos que existem na base de demonstração (backend/app/seed.py). */
const TOPICS = ['VPN', 'senha', 'impressora', 'Wi-Fi', 'licença']

export function ArticlesPage() {
  const ids = useId()
  const api = useApi()
  const [params, setParams] = useSearchParams()
  const term = (params.get('q') ?? '').trim()
  const valid = charCount(term) > 0 && charCount(term) <= LIMITS.search
  const [value, setValue] = useState(term)

  const query = useQuery({
    queryKey: ['articles', term],
    queryFn: ({ signal }) => api.get<Article[]>(`/articles?${new URLSearchParams({ q: term })}`, signal),
    enabled: valid,
    staleTime: 5 * 60_000,
  })

  useEffect(() => {
    if (query.data && window.location.hash) {
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: 'center' })
    }
  }, [query.data])

  function search(next: string) {
    const clean = next.trim()
    setValue(clean)
    setParams(clean ? { q: clean } : {})
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    search(value)
  }

  return (
    <>
      <header className={styles.head}>
        <h1 className={styles.title}>Base de conhecimento</h1>
        <p className={styles.subtitle}>
          Procedimentos usados como fonte das sugestões. Consulte antes de responder manualmente.
        </p>
      </header>

      <search>
        <form className={styles.search} onSubmit={submit}>
          <label htmlFor={`${ids}-q`} className="visually-hidden">
            Pesquisar artigos
          </label>
          <div className={styles.searchBox}>
            <Search size={17} className={styles.searchIcon} aria-hidden="true" />
            <input
              id={`${ids}-q`}
              className={`${ui.input} ${styles.searchInput}`}
              type="search"
              name="q"
              value={value}
              onChange={event => setValue(event.target.value)}
              maxLength={LIMITS.search}
              placeholder="Pesquisar por assunto, ex.: VPN"
              autoComplete="off"
            />
          </div>
          <button type="submit" className={`${ui.button} ${ui.primary}`} disabled={!value.trim()}>
            Buscar
          </button>
        </form>
      </search>

      <div className={styles.topics} role="group" aria-label="Assuntos frequentes">
        {TOPICS.map(topic => (
          <button
            key={topic}
            type="button"
            className={styles.topic}
            aria-pressed={term.toLocaleLowerCase('pt-BR') === topic.toLocaleLowerCase('pt-BR')}
            onClick={() => search(topic)}
          >
            {topic}
          </button>
        ))}
      </div>

      <div aria-live="polite">
        {!valid ? (
          <EmptyState title="Comece por um assunto" icon={<BookOpen size={20} />}>
            Pesquise por palavras do problema, como “VPN” ou “impressora”. A busca entende variações em português.
          </EmptyState>
        ) : query.isPending ? (
          <Skeleton rows={3} label="Buscando artigos" />
        ) : query.isError ? (
          <ErrorState error={query.error} subject="os artigos" onRetry={() => void query.refetch()} />
        ) : query.data.length === 0 ? (
          <EmptyState title={`Nada encontrado para “${term}”`} icon={<Search size={20} />}>
            Tente um termo mais curto ou um sinônimo. Sem artigo, a sugestão automática também fica indisponível.
          </EmptyState>
        ) : (
          <>
            <p className={`${styles.count} tabular`}>
              {query.data.length === 1 ? '1 artigo' : `${query.data.length} artigos`} para “{term}”
            </p>
            <ul className={styles.results}>
              {query.data.map(article => (
                <li key={article.id} id={`artigo-${article.id}`} className={`${ui.panel} ${styles.article}`}>
                  <div className={styles.articleHead}>
                    <h2 className={styles.articleTitle}>{article.title}</h2>
                    <span className={styles.category}>{article.category}</span>
                  </div>
                  <p className={styles.body}>{article.body}</p>
                  <p className={`${styles.ref} tabular`}>Artigo #{article.id}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  )
}
