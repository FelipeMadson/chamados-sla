import styles from './DemoBanner.module.css'

export default function DemoBanner() {
  return (
    <p className={styles.banner} role="note">
      Demonstração no navegador: dados fictícios, nada é salvo no servidor.
    </p>
  )
}
