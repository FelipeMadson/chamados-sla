import styles from './Brand.module.css'

/** Marca: um mostrador com três quartos do prazo consumidos. */
export function Brand({ inverse = false }: { inverse?: boolean }) {
  return (
    <span className={`${styles.brand} ${inverse ? styles.inverse : ''}`}>
      <svg className={styles.mark} viewBox="0 0 28 28" aria-hidden="true" focusable="false">
        <rect x="0.5" y="0.5" width="27" height="27" rx="7.5" className={styles.tile} />
        <circle cx="14" cy="14" r="7.25" className={styles.ring} />
        <path d="M14 6.75 A7.25 7.25 0 1 1 6.75 14" className={styles.arc} />
        <path d="M14 14 L14 9.5" className={styles.hand} />
      </svg>
      <span className={styles.name}>
        Chamados <span className={styles.sla}>SLA</span>
      </span>
    </span>
  )
}
