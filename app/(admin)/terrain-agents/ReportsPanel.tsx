"use client";

import { useGetAdminFieldReportsQuery, type FieldAgent } from "@/lib/features/partners/fieldAgentsApi";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { Skeleton } from "@/app/components/ui/Skeleton";
import shared from "../styles/page.module.css";
import styles from "./field-agents.module.css";

export default function ReportsPanel({ organizationId, members }: { organizationId: string; members: FieldAgent[] }) {
  const { data, error, isLoading, refetch } = useGetAdminFieldReportsQuery(organizationId, { pollingInterval: 60_000, refetchOnFocus: true });
  const names = new Map(members.map((member) => [member.userId, member.name || member.phone || member.userId]));
  return <div className={styles.panelBody}>
    <div className={styles.reportsHeader}><div><h3>Rapports journaliers</h3><p className={shared.mutedText}>Les 100 rapports les plus récents de cette équipe.</p></div><button type="button" className={shared.secondaryButton} onClick={() => refetch()}>Actualiser</button></div>
    {isLoading && <Skeleton height={140} radius="var(--radius-lg)" />}
    {error && <p role="alert" className={styles.inlineAlert}>{getApiErrorMessage(error, "Chargement des rapports impossible.")}</p>}
    {data && !data.items.length && <p className={shared.mutedText}>Aucun rapport enregistré.</p>}
    {data && data.items.length > 0 && <ul className={styles.reportsList}>{data.items.map((report) => <li key={report.id}>
      <div><strong>{names.get(report.agentId) ?? report.agentId}</strong><span>{new Date(`${report.reportDate}T12:00:00Z`).toLocaleDateString("fr-FR")}{report.zone ? ` · ${report.zone}` : ""} · {report.contactsCount} contact{report.contactsCount > 1 ? "s" : ""}</span></div>
      <p>{report.summary}</p>{report.obstacles && <p className={shared.mutedText}>Difficultés : {report.obstacles}</p>}
    </li>)}</ul>}
  </div>;
}
