"use client";
import { useMemo, useState } from 'react';
import { applePerformancePoints, APPLE_METRIC_LABELS, APPLE_PERCENTILE_LABELS } from '@/lib/features/stores/storePerformance';
import { Pagination } from './StorePagination';
import shared from '../styles/page.module.css';
import styles from './stores.module.css';

export function StorePerformanceDetails({ data }: { data: unknown }) {
  const rows = useMemo(() => applePerformancePoints(data), [data]);
  const [page, setPage] = useState(1);
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / 25)));
  if (!rows.length) return null;
  return <details className={styles.technical}>
    <summary>Mesures Apple par version et appareil ({rows.length})</summary>
    <p className={styles.muted}>Mesures récentes, non journalières. Les percentiles et les appareils ne s’additionnent pas.</p>
    <div className={shared.tableWrapper}><table className={shared.table}>
      <caption>Performances et consommation mesurées par Apple</caption>
      <thead><tr><th>Mesure</th><th>Version</th><th>Appareil</th><th>Percentile</th><th>Valeur</th></tr></thead>
      <tbody>{rows.slice((current - 1) * 25, current * 25).map((r, i) => <tr key={i}>
        <td>{APPLE_METRIC_LABELS[r.metric] ?? r.metric}</td><td>{r.version}</td><td>{r.device || r.platform}</td>
        <td>{APPLE_PERCENTILE_LABELS[r.percentile] ?? r.percentile}</td>
        <td>{r.value.toLocaleString('fr-FR', { maximumFractionDigits: 3 })} {r.unit}</td>
      </tr>)}</tbody>
    </table></div><Pagination total={rows.length} page={current} limit={25} onPage={setPage} unit="mesure" />
  </details>;
}

export function StoreTerritories({ data }: { data: unknown }) {
  if (!Array.isArray(data)) return null;
  const rows = data.filter((value): value is Record<string, unknown> => !!value && typeof value === 'object');
  return <details className={styles.technical}><summary>Disponibilité actuelle par territoire ({rows.length})</summary>
    <p className={styles.muted}>Disponibilité de l’application au dernier import, pas l’historique territorial de cette version.</p>
    <div className={shared.tableWrapper}><table className={shared.table}>
      <thead><tr><th>Territoire</th><th>Disponible</th><th>Précommande</th></tr></thead>
      <tbody>{rows.map((row, i) => <tr key={i}><td>{typeof row.territory === 'string' ? row.territory : 'Non communiqué'}</td>
        <td>{row.available === true ? 'Oui' : row.available === false ? 'Non' : 'Non communiqué'}</td>
        <td>{row.preOrderEnabled === true ? 'Oui' : row.preOrderEnabled === false ? 'Non' : 'Non communiqué'}</td></tr>)}</tbody>
    </table></div></details>;
}
