"use client";
import { useState } from 'react';
import { useGetStoreCountriesQuery, type StorePlatform } from '@/lib/features/stores/storesApi';
import { metricLabel } from '@/lib/features/stores/storeLabels';
import { getApiErrorMessage } from '@/lib/utils/apiErrors';
import shared from '../styles/page.module.css';
import styles from './stores.module.css';

export function StoreCountries({ filters }: { filters: { from: string; to: string; platform?: StorePlatform; country?: string; version?: string } }) {
  const [page, setPage] = useState(1);
  const query = useGetStoreCountriesQuery({ ...filters, page, limit: 25 });
  const data = query.currentData;
  return <section className={styles.panel} aria-busy={query.isFetching}>
    <h2>Acquisition par pays</h2>
    <p className={styles.muted}>Résultats des filtres actifs. Les installations Android et téléchargements Apple ne sont pas équivalents et restent séparés. Une absence de données n’est pas un zéro.</p>
    {query.error ? <p role="alert" className={styles.alert}>{getApiErrorMessage(query.error, 'Répartition indisponible.')} <button className={styles.linkButton} onClick={() => void query.refetch()}>Réessayer</button></p>
      : !data ? <p role="status">Chargement…</p> : !data.items.length ? <p className={styles.empty}>Aucun rapport par pays pour ces filtres.</p>
      : <div className={shared.tableWrapper}><table className={shared.table}><thead><tr><th>Pays</th><th>Indicateur</th><th>Valeur</th></tr></thead>
        <tbody>{data.items.map(row => <tr key={`${row.platform}:${row.metric}:${row.country}`}><td>{row.country || 'Non communiqué'}</td><td>{metricLabel(row.metric)}</td><td>{Number(row.value).toLocaleString('fr-FR')}</td></tr>)}</tbody></table></div>}
    <nav className={styles.pagination} aria-label="Pagination des pays"><span>Page {page}</span>
      <button type="button" className={shared.secondaryButton} disabled={page <= 1 || query.isFetching} onClick={() => setPage(page - 1)}>Précédent</button>
      <button type="button" className={shared.secondaryButton} disabled={!data?.hasMore || !!query.error || query.isFetching} onClick={() => setPage(page + 1)}>Suivant</button>
    </nav>
  </section>;
}
