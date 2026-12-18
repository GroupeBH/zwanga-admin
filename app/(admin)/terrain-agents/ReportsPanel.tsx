"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, History } from "lucide-react";
import { useGetAdminFieldReportRevisionsQuery, useGetAdminFieldReportsQuery, type FieldAgent, type FieldDailyReport } from "@/lib/features/partners/fieldAgentsApi";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { Skeleton } from "@/app/components/ui/Skeleton";
import { Pagination } from "@/app/components/ui/Pagination";
import DownloadReport from "./DownloadReport";
import shared from "../styles/page.module.css";
import styles from "./field-agents.module.css";
import { FIELD_LABEL, VERSION_FIELDS, changedFields, contactsLabel, fieldValue, modificationLabel, reportDay, stamp, versionCount } from "./reportHistory";

type Filter = "all" | "modified";

/** `history` faux (responsable marketing) : rapports et PDF, sans l'historique des versions. */
export default function ReportsPanel({ organizationId, members, history = true }: { organizationId: string; members: FieldAgent[]; history?: boolean }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [createdFrom, setCreatedFrom] = useState("");
  const [createdTo, setCreatedTo] = useState("");
  const [page, setPage] = useState(1);
  const invalidRange = !!(createdFrom && createdTo && createdFrom > createdTo);
  const { currentData: data, error, isLoading, isFetching, refetch } = useGetAdminFieldReportsQuery(
    { organizationId, search: appliedSearch, createdFrom, createdTo, filter, page, limit: 25 },
    { skip: invalidRange, pollingInterval: 60_000, refetchOnFocus: true });
  const names = new Map(members.map((member) => [member.userId, member.name || member.phone || member.userId]));
  const items = invalidRange ? [] : data?.items ?? [];
  const filters: { value: Filter; label: string }[] = [
    { value: "all", label: "Tous" },
    { value: "modified", label: "Modifiés" },
  ];

  return <div className={styles.panelBody}>
    <div className={styles.reportsHeader}>
      <div>
        <h3>Rapports journaliers</h3>
        <p className={shared.mutedText}>Recherche dans tous les rapports de l’équipe. Les dates filtrent la création du rapport, à l’heure de Kinshasa. L’historique des modifications reste conservé.</p>
      </div>
      <button type="button" className={shared.secondaryButton} onClick={() => refetch()} disabled={isFetching || invalidRange}>{isFetching ? "Actualisation…" : "Actualiser"}</button>
    </div>
    <form className={shared.toolbar} onSubmit={(event) => { event.preventDefault(); setAppliedSearch(search.trim()); setPage(1); }}>
      <label className={shared.filterField}>Nom de l’agent
        <input className={shared.filterSearch} type="search" maxLength={160} value={search} onChange={event => setSearch(event.target.value)} placeholder="Nom ou prénom" />
      </label>
      <label className={shared.filterField}>Créé à partir du
        <input type="date" value={createdFrom} max={createdTo || undefined} onChange={event => { setCreatedFrom(event.target.value); setPage(1); }} />
      </label>
      <label className={shared.filterField}>Créé jusqu’au
        <input type="date" value={createdTo} min={createdFrom || undefined} onChange={event => { setCreatedTo(event.target.value); setPage(1); }} />
      </label>
      <button type="submit" className={shared.secondaryButton} disabled={invalidRange}>Rechercher</button>
      <button type="button" className={shared.secondaryButton} onClick={() => { setSearch(""); setAppliedSearch(""); setCreatedFrom(""); setCreatedTo(""); setFilter("all"); setPage(1); }}>Réinitialiser</button>
    </form>
    {invalidRange && <p role="alert" className={styles.inlineAlert}>La date de début doit précéder la date de fin.</p>}
    {isLoading && <Skeleton height={140} radius="var(--radius-lg)" />}
    {error && <p role="alert" className={styles.inlineAlert}>{getApiErrorMessage(error, "Chargement des rapports impossible.")}</p>}
    {data && !items.length && !invalidRange && <p className={shared.mutedText}>Aucun rapport ne correspond aux filtres.</p>}
    <div className={`${styles.segmented} ${styles.reportsFilter}`} role="group" aria-label="Filtrer les rapports">
      {filters.map((item) => <button key={item.value} type="button" aria-pressed={filter === item.value} className={filter === item.value ? styles.segmentActive : styles.segment} onClick={() => { setFilter(item.value); setPage(1); }}>
        {item.label}{filter === item.value && data && <span className={styles.segmentCount}>{data.total}</span>}
      </button>)}
    </div>
    {items.length > 0 && <ul className={styles.reportsList}>
      {items.map((report) => <ReportItem key={report.id} organizationId={organizationId} report={report} history={history} author={report.agentName ?? names.get(report.agentId) ?? "Agent indisponible"} />)}
    </ul>}
    {!invalidRange && <Pagination page={page} limit={25} total={data?.total ?? null} pageCount={items.length} onChange={setPage} disabled={isFetching} noun="rapports" />}
  </div>;
}

function ReportItem({ organizationId, report, author, history }: { organizationId: string; report: FieldDailyReport; author: string; history: boolean }) {
  const [open, setOpen] = useState(false);
  const versions = versionCount(report);
  const modification = modificationLabel(versions);
  const historyId = `report-history-${report.id}`;
  const sent = report.createdAt ? `Envoyé le ${stamp(report.createdAt)}` : `Enregistré le ${stamp(report.updatedAt)}`;
  // Une modification antérieure à la conservation des versions n'a pas d'historique consultable.
  const lastChange = report.modifiedAt ? (versions > 1 ? ` · dernière modification le ${stamp(report.modifiedAt)}` : ` · modifié le ${stamp(report.modifiedAt)}, avant la conservation des versions`) : "";

  return <li className={styles.reportItem}>
    <div className={styles.reportTop}>
      <p className={styles.reportWho}><strong>{author}</strong><span>{reportDay(report.reportDate)}</span></p>
      {modification && <span className={`${shared.badge} ${shared.badgeWarning}`}>{modification}</span>}
    </div>
    <p className={styles.reportMeta}>{[report.zone, contactsLabel(report.contactsCount)].filter(Boolean).join(" · ")}</p>
    <p className={styles.reportSummary}>{report.summary}</p>
    {report.obstacles && <p className={styles.reportObstacles}><strong>Difficultés :</strong> {report.obstacles}</p>}
    <div className={styles.reportFooter}>
      <span className={styles.reportStamp}>{sent}{lastChange}</span>
      {versions > 1 && history && <button type="button" className={shared.secondaryButton} aria-expanded={open} aria-controls={historyId} onClick={() => setOpen(!open)}>
        <History size={16} aria-hidden />{open ? "Masquer l’historique" : `Historique · ${versions} versions`}{open ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
      </button>}
      <DownloadReport organizationId={organizationId} reportId={report.id} />
    </div>
    {open && <ReportHistory id={historyId} organizationId={organizationId} reportId={report.id} versions={versions} />}
  </li>;
}

function ReportHistory({ id, organizationId, reportId, versions }: { id: string; organizationId: string; reportId: string; versions: number }) {
  const { data, error, isLoading, refetch } = useGetAdminFieldReportRevisionsQuery({ organizationId, reportId, versions });
  if (isLoading) return <div id={id}><Skeleton height={120} radius="var(--radius-md)" /></div>;
  if (error || !data) return <div id={id} className={styles.historyError}>
    <p role="alert" className={styles.inlineAlert}>{getApiErrorMessage(error, "Historique indisponible.")}</p>
    <button type="button" className={shared.secondaryButton} onClick={() => refetch()}>Réessayer</button>
  </div>;

  // Liste de la version la plus récente à la plus ancienne : la précédente d'une version est la suivante dans la liste.
  return <ol id={id} className={styles.history} aria-label={`Historique du rapport, ${data.items.length} versions`}>
    {data.items.map((version, index) => {
      const previous = data.items[index + 1];
      const changed = changedFields(version, previous);
      return <li key={version.revision} className={styles.version}>
        <div className={styles.versionHead}>
          <strong>Version {version.revision}</strong>
          <span className={styles.versionTime}>{stamp(version.createdAt)}</span>
          {index === 0 && <span className={`${shared.badge} ${shared.badgeSuccess}`}>Actuelle, vue par l’agent</span>}
          {!previous && <span className={shared.badge}>Envoi initial</span>}
        </div>
        {previous && <p className={styles.versionChanges}>{changed.length ? `Changé : ${changed.map((field) => FIELD_LABEL[field].toLowerCase()).join(", ")}` : "Contenu identique à la version précédente"}</p>}
        <dl className={styles.versionFields}>
          {VERSION_FIELDS.map((field) => <div key={field} className={changed.includes(field) ? styles.versionChanged : undefined}>
            <dt>{FIELD_LABEL[field]}{changed.includes(field) && <em className={styles.changedTag}>modifié</em>}</dt>
            <dd>{fieldValue(version, field)}</dd>
          </div>)}
        </dl>
      </li>;
    })}
  </ol>;
}
