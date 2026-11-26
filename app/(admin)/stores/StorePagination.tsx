"use client";

import shared from "../styles/page.module.css";
import styles from "./stores.module.css";

export function Pagination({ total, page, limit, onPage, unit = "résultat" }: {
  total: number;
  page: number;
  limit: number;
  onPage: (page: number) => void;
  unit?: string;
}) {
  const pages = Math.max(1, Math.ceil(total / limit));
  const count = `${total.toLocaleString("fr-FR")} ${total > 1 && !/[sx]$/.test(unit) ? unit + "s" : unit}`;
  if (total <= limit && page === 1) return <p className={styles.muted}>{count}</p>;
  return (
    <nav className={styles.pagination} aria-label="Pagination">
      <span>{count} · page {page} sur {pages}</span>
      <div>
        <button type="button" className={shared.secondaryButton} disabled={page <= 1} onClick={() => onPage(page - 1)}>Précédent</button>
        <button type="button" className={shared.secondaryButton} disabled={page >= pages} onClick={() => onPage(page + 1)}>Suivant</button>
      </div>
    </nav>
  );
}
