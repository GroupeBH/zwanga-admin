'use client';
import Link from 'next/link';
import shared from './styles/page.module.css';

export default function AdminError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <section className={shared.section} role="alert">
    <h1>Cette rubrique n’a pas pu s’afficher</h1>
    <p className={shared.mutedText}>Réessayez de charger la page. Si le problème persiste, vous pouvez revenir au tableau de bord.</p>
    <div className={shared.toolbar}>
      <button className={shared.primaryButton} onClick={reset}>Réessayer</button>
      <Link className={shared.secondaryButton} href="/dashboard">Tableau de bord</Link>
    </div>
  </section>;
}
