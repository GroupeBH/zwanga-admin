"use client";

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";

import { useGetStoreRecordsQuery, type StorePlatform } from "@/lib/features/stores/storesApi";
import { label, REVIEW_STATUS_LABEL } from "@/lib/features/stores/storeMonitoring";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { Skeleton } from "@/app/components/ui/Skeleton";

import styles from "./stores.module.css";
import { StoreReview } from "./StoreReview";
import { Pagination } from "./StorePagination";
import { useAdminDirectory } from "./useAdminDirectory";

type Filters = { from: string; to: string; platform?: StorePlatform; country?: string; version?: string };
type Values = { rating: string; search: string; response: string; reviewStatus: string };
const STATUSES = ["new", "in_progress", "draft", "pending_approval", "approved", "responded", "closed"];

export function StoreReviewList({ filters, values, set, page, setPage, permissions, repliesEnabled }: {
  filters: Filters;
  values: Values;
  set: Record<keyof Values, (value: string) => void>;
  page: number;
  setPage: (page: number) => void;
  permissions: string[];
  repliesEnabled: boolean;
}) {
  const team = useAdminDirectory(permissions.includes("store.access.manage"));
  // La recherche part après une courte pause de frappe, pas à chaque lettre.
  const [typed, setTyped] = useState(values.search);
  const applySearch = useRef(set.search);
  applySearch.current = set.search;
  useEffect(() => setTyped(values.search), [values.search]);
  useEffect(() => {
    if (typed.trim() === values.search) return;
    const timer = window.setTimeout(() => applySearch.current(typed.trim()), 400);
    return () => window.clearTimeout(timer);
  }, [typed, values.search]);

  const records = useGetStoreRecordsQuery({
    kind: "review",
    page,
    limit: 25,
    platform: filters.platform,
    from: filters.from,
    to: filters.to,
    country: filters.country,
    version: filters.version,
    rating: values.rating ? Number(values.rating) : undefined,
    search: values.search || undefined,
    responded: values.response || undefined,
    status: values.reviewStatus || undefined,
  });
  const data = records.currentData;

  return (
    <section className={styles.panel} aria-busy={records.isFetching}>
      <div className={styles.filters} role="group" aria-label="Filtres des avis">
        <div className={styles.filterGroup}>
          <span>Note</span>
          <div className={styles.chips}>
            <button type="button" className={styles.chip} aria-pressed={!values.rating} onClick={() => set.rating("")}>Toutes</button>
            {[1, 2, 3, 4, 5].map((value) => (
              <button key={value} type="button" className={styles.chip} aria-pressed={values.rating === String(value)} onClick={() => set.rating(String(value))}>
                {value} ★
              </button>
            ))}
          </div>
        </div>
        <div className={styles.filterGroup}>
          <span>Réponse</span>
          <div className={styles.chips}>
            {([["", "Toutes"], ["no", "Sans réponse"], ["yes", "Avec réponse"]] as const).map(([value, text]) => (
              <button key={value} type="button" className={styles.chip} aria-pressed={values.response === value} onClick={() => set.response(value)}>
                {text}
              </button>
            ))}
          </div>
        </div>
        <label>
          <span>Suivi interne</span>
          <select value={values.reviewStatus} onChange={(event) => set.reviewStatus(event.target.value)}>
            <option value="">Tous</option>
            {STATUSES.map((status) => <option key={status} value={status}>{label(REVIEW_STATUS_LABEL, status)}</option>)}
          </select>
        </label>
        <label>
          <span>Rechercher dans le texte</span>
          <span className={styles.chips}>
            <Search size={16} aria-hidden="true" />
            <input type="search" value={typed} maxLength={200} placeholder="Ex. : paiement, chauffeur" onChange={(event) => setTyped(event.target.value)} />
          </span>
        </label>
      </div>

      {records.error ? (
        <p role="alert" className={styles.alert}>
          {getApiErrorMessage(records.error, "Avis indisponibles pour le moment.")}
          <button type="button" className={styles.linkButton} onClick={() => void records.refetch()}>Réessayer</button>
        </p>
      ) : !data ? (
        <Skeleton height={320} radius="var(--radius-md)" />
      ) : !data.items.length ? (
        <p className={styles.empty}>Aucun avis pour ces filtres. Essayez une période plus longue ou retirez un filtre.</p>
      ) : (
        <>
          <ul className={styles.reviewList}>
            {data.items.map((record) => (
              <StoreReview key={record.id} record={record} permissions={permissions} repliesEnabled={repliesEnabled} team={team} />
            ))}
          </ul>
          <Pagination total={data.total} page={page} limit={25} onPage={setPage} unit="avis" />
        </>
      )}
      <p className={styles.muted}>
        Google ne transmet que les avis récents qui contiennent un commentaire. Une réponse passe par trois étapes :
        rédaction, validation par une autre personne, puis publication sur le store.
      </p>
    </section>
  );
}
