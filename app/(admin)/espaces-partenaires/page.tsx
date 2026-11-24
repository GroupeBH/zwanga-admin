"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, CheckCircle2, RefreshCw, ShieldCheck } from "lucide-react";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { Skeleton } from "@/app/components/ui/Skeleton";
import { isAdminRole } from "@/lib/features/auth/adminRoles";
import { useGetCurrentUserProfileQuery } from "@/lib/features/profile/profileApi";
import {
  useActivatePartnerOrganizationMutation,
  useGetPartnerOrganizationsQuery,
  useGetPartnerOrganizationMembersQuery,
  type PartnerOrganization,
} from "@/lib/features/partners/fieldAgentsApi";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import shared from "../styles/page.module.css";
import styles from "./partner-spaces.module.css";

const STATUS: Record<string, string> = { PROSPECT: "À examiner", ACTIVE: "Actif", SUSPENDED: "Suspendu", CLOSED: "Fermé" };
const TYPES: Record<string, string> = { AFFILIATE: "Affiliation", FLEET_OWNER: "Propriétaire de flotte", FIELD_MARKETING: "Équipe terrain" };
const TYPE_STATUS: Record<string, string> = { REQUESTED: "Demandé", ACTIVE: "Actif", SUSPENDED: "Suspendu" };
const LEGAL: Record<string, string> = { COMPANY: "Entreprise", ASSOCIATION: "Association", CHURCH: "Église", INDIVIDUAL: "Particulier" };
const ROLES: Record<string, string> = { ORG_ADMIN: "Responsable", FIELD_SUPERVISOR: "Superviseur terrain", FIELD_AGENT: "Agent terrain" };

function StatusBadge({ status }: { status: string }) {
  const tone = status === "ACTIVE" ? shared.badgeSuccess : status === "PROSPECT" ? shared.badgeWarning : shared.badgeDanger;
  return <span className={`${shared.badge} ${tone}`}>{STATUS[status] ?? status}</span>;
}

function dateLabel(value?: string) {
  return value ? new Date(value).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "—";
}

export default function PartnerSpacesPage() {
  const { data: profile, isLoading: profileLoading } = useGetCurrentUserProfileQuery();
  const canManage = isAdminRole(profile?.user.role) && !profile?.user.passwordChangeRequired;
  const { data, error, isLoading, isFetching, refetch } = useGetPartnerOrganizationsQuery(undefined, { skip: !canManage, pollingInterval: 60_000, refetchOnFocus: true });
  const [activateOrganization, { isLoading: activating }] = useActivatePartnerOrganizationMutation();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const organizations = data?.items ?? [];
  const needle = query.trim().toLocaleLowerCase("fr-FR");
  const filtered = organizations.filter((org) =>
    (statusFilter === "ALL" || org.status === statusFilter) &&
    (typeFilter === "ALL" || org.partnerTypes.some((type) => type.type === typeFilter)) &&
    (!needle || org.displayName.toLocaleLowerCase("fr-FR").includes(needle) || org.id.toLowerCase().includes(needle)),
  ).sort((a, b) => Number(b.status === "PROSPECT") - Number(a.status === "PROSPECT"));
  const selected = filtered.find((org) => org.id === selectedId) ?? filtered[0];
  const { currentData: members, error: membersError, isFetching: membersLoading } = useGetPartnerOrganizationMembersQuery(
    selected?.id ?? "", { skip: !canManage || !selected },
  );

  async function activate(org: PartnerOrganization) {
    if (org.status !== "PROSPECT" || activating) return;
    const accepted = await confirmAction({
      title: "Activer cet espace ?",
      message: `« ${org.displayName} » et toutes ses catégories demandées deviendront actifs. Une flotte pourra enregistrer ses véhicules dans le portail, que Zwanga contrôle dans « Contrôle des flottes ». Le module Affiliation n’est pas encore disponible.`,
      confirmLabel: "Activer l’espace",
    });
    if (!accepted) return;
    try {
      await activateOrganization(org.id).unwrap();
      setStatusFilter("ALL");
      setSelectedId(org.id);
      notify(`L’espace « ${org.displayName} » est actif.`, "success");
    } catch (err) {
      notify(getApiErrorMessage(err, "Activation impossible."), "error");
    }
  }

  if (profileLoading) return <div className={shared.page}><Skeleton height={32} width={260} /><Skeleton height={160} radius="var(--radius-lg)" /></div>;
  if (!canManage) return <div className={shared.page}><h1>Espaces partenaires</h1><section className={shared.section}>
    <ShieldCheck size={24} aria-hidden="true" /><h2>Accès réservé</h2>
    <p className={shared.mutedText}>{profile?.user.passwordChangeRequired ? "Changez d’abord votre mot de passe pour gérer les espaces." : "Cette page est réservée aux administrateurs Zwanga."}</p>
  </section></div>;

  return <div className={shared.page}>
    <header className={styles.header}>
      <div><h1>Espaces partenaires</h1><p className={shared.mutedText}>Examinez les espaces créés depuis le portail partenaire et activez ceux qui sont prêts.</p></div>
      <button type="button" className={shared.secondaryButton} onClick={() => refetch()} disabled={isFetching}><RefreshCw size={16} aria-hidden="true" />Actualiser</button>
    </header>
    <div className={styles.summary}>
      <div><span>À examiner</span><strong>{organizations.filter((org) => org.status === "PROSPECT").length}</strong></div>
      <div><span>Actifs</span><strong>{organizations.filter((org) => org.status === "ACTIVE").length}</strong></div>
      <div><span>Espaces affichés</span><strong>{organizations.length}</strong></div>
    </div>
    {error && <p role="alert" className={styles.error}>{getApiErrorMessage(error, "Chargement des espaces impossible.")}</p>}
    <section className={shared.section}>
      <div className={shared.sectionHeader}>
        <div><h2>Demandes et espaces</h2>{data && data.total > organizations.length && <p className={shared.mutedText}>L’API affiche les 200 espaces les plus récents sur {data.total}.</p>}</div>
        <Link href="/terrain-agents" className={shared.secondaryButton}>Équipes terrain <ArrowUpRight size={15} aria-hidden="true" /></Link>
      </div>
      <div className={styles.filters}>
        <label>Rechercher<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nom ou identifiant" /></label>
        <label>Statut<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="ALL">Tous</option><option value="PROSPECT">À examiner</option><option value="ACTIVE">Actifs</option><option value="SUSPENDED">Suspendus</option><option value="CLOSED">Fermés</option></select></label>
        <label>Catégorie<select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}><option value="ALL">Toutes</option><option value="AFFILIATE">Affiliation</option><option value="FLEET_OWNER">Flotte</option></select></label>
      </div>
      {isLoading ? <Skeleton height={250} radius="var(--radius-lg)" /> : !error && filtered.length === 0 ? <p className={styles.empty}>Aucun espace ne correspond aux filtres.</p> : !error && <div className={styles.content}>
        <div className={shared.tableWrapper}><table className={shared.table}>
          <thead><tr><th>Espace</th><th>Catégories</th><th>Statut</th><th>Créé le</th></tr></thead>
          <tbody>{filtered.map((org) => <tr key={org.id} className={selected?.id === org.id ? styles.selectedRow : undefined}>
            <td><button type="button" className={styles.nameButton} aria-pressed={selected?.id === org.id} onClick={() => setSelectedId(org.id)}>{org.displayName}</button><small className={styles.legalType}>{LEGAL[org.legalType] ?? org.legalType}</small></td>
            <td>{org.partnerTypes.map((type) => TYPES[type.type] ?? type.type).join(" · ")}</td><td><StatusBadge status={org.status} /></td><td>{dateLabel(org.createdAt)}</td>
          </tr>)}</tbody>
        </table></div>
        {selected && <aside className={styles.details} aria-label={`Détails de ${selected.displayName}`}>
          <div className={styles.detailsHeader}><div><small>Espace sélectionné</small><h3>{selected.displayName}</h3></div><StatusBadge status={selected.status} /></div>
          <dl className={styles.facts}><div><dt>Statut juridique</dt><dd>{LEGAL[selected.legalType] ?? selected.legalType}</dd></div>{selected.legalName && <div><dt>Raison sociale</dt><dd>{selected.legalName}</dd></div>}<div><dt>Créé le</dt><dd>{dateLabel(selected.createdAt)}</dd></div><div><dt>Identifiant</dt><dd className={styles.identifier}>{selected.id}</dd></div></dl>
          <div className={styles.block}><h4>Catégories</h4><ul>{selected.partnerTypes.map((type) => <li key={type.type}><span>{TYPES[type.type] ?? type.type}</span><small>{TYPE_STATUS[type.status] ?? type.status}</small></li>)}</ul></div>
          <div className={styles.block}><h4>Membres</h4>{membersLoading ? <p className={shared.mutedText}>Chargement…</p> : membersError ? <p role="alert" className={styles.error}>{getApiErrorMessage(membersError, "Lecture des membres impossible.")}</p> : members?.items.length ? <ul>{members.items.map((member) => <li key={member.userId}><strong>{member.name || member.phone || member.userId}</strong><small>{ROLES[member.role] ?? member.role}{member.phone && member.name ? ` · ${member.phone}` : ""}</small></li>)}</ul> : <p className={shared.mutedText}>Aucun membre actif.</p>}</div>
          {selected.status === "PROSPECT" && <button type="button" className={shared.primaryButton} disabled={activating} onClick={() => activate(selected)}><CheckCircle2 size={16} aria-hidden="true" />{activating ? "Activation…" : "Activer cet espace"}</button>}
          {selected.partnerTypes.some((type) => type.type === "FLEET_OWNER") && <p className={styles.note}>Flotte : une fois l’espace actif, ses responsables enregistrent leurs véhicules dans le portail. Chaque véhicule attend ensuite votre vérification dans <a href="/fleet-registry">Contrôle des flottes</a>.</p>}
          {selected.partnerTypes.some((type) => type.type === "AFFILIATE") && <p className={styles.note}>Le module Affiliation n’est pas encore disponible dans le portail. L’activation met à jour le statut de l’espace et de ses catégories.</p>}
        </aside>}
      </div>}
    </section>
  </div>;
}
