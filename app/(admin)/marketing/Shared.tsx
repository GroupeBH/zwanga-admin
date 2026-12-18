import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { numberFr } from "@/lib/features/marketing/marketing";
import s from "./marketing.module.css";

export function QueryState({ query }: { query: { error?: unknown; refetch: () => unknown } }) {
  return query.error ? (
    <div className={s.notice} role="alert">
      {getApiErrorMessage(query.error, "Ces données sont indisponibles pour le moment.")}
      <button className={s.button} type="button" onClick={() => void query.refetch()}>
        <RefreshCw size={14} />
        Réessayer
      </button>
    </div>
  ) : (
    <p role="status" className={s.muted}>
      Chargement des données…
    </p>
  );
}
export const pageSize = 15;
export function Pager({ total, page, change }: { total: number; page: number; change: (n: number) => void }) {
  const last = Math.max(1, Math.ceil(total / pageSize));
  if (last === 1 && page === 1) return null;
  return (
    <div className={s.actions}>
      <span className={s.muted}>
        {numberFr(total)} résultats · Page {page} sur {last}
      </span>
      <button
        className={s.button}
        disabled={page === 1}
        aria-label="Page précédente"
        onClick={() => change(page - 1)}
      >
        <ChevronLeft size={16} />
      </button>
      <button
        className={s.button}
        disabled={page >= last}
        aria-label="Page suivante"
        onClick={() => change(page + 1)}
      >
        <ChevronRight size={16} />
      </button>
    </div>
  );
}
