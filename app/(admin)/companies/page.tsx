"use client";

import { useState } from "react";
import { Building2, CheckCircle2, Plus, RefreshCw, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { Skeleton } from "@/app/components/ui/Skeleton";
import { isAdminRole } from "@/lib/features/auth/adminRoles";
import { useGetCurrentUserProfileQuery } from "@/lib/features/profile/profileApi";
import {
  useActivatePartnerOrganizationMutation,
  useGetCompanyOrganizationsQuery,
  useGetPartnerOrganizationMembersQuery,
  useRemoveCompanyManagerMutation,
  type FieldAgent,
  type PartnerOrganization,
} from "@/lib/features/partners/fieldAgentsApi";
import { getApiErrorMessage, isMissingRouteError } from "@/lib/utils/apiErrors";
import { initials } from "../terrain-agents/utils";
import shared from "../styles/page.module.css";
import styles from "../espaces-partenaires/partner-spaces.module.css";
import form from "../terrain-agents/field-agents.module.css";
import own from "./companies.module.css";
import { AddManagerDialog, CreateCompanyDialog, MANAGER_ROLE_LABEL, SERVER_PENDING } from "./CompanyDialogs";

const STATUS: Record<string, string> = { PROSPECT: "À examiner", ACTIVE: "Actif", SUSPENDED: "Suspendu", CLOSED: "Fermé" };
const TYPES: Record<string, string> = { AFFILIATE: "Affiliation", FLEET_OWNER: "Flotte" };
const MANAGER_ROLES = ["ORG_ADMIN", "ORG_MANAGER"];

function StatusBadge({ status }: { status: string }) {
  const tone = status === "ACTIVE" ? shared.badgeSuccess : status === "PROSPECT" ? shared.badgeWarning : shared.badgeDanger;
  return <span className={shared.badge + " " + tone}>{STATUS[status] ?? status}</span>;
}

export default function CompaniesPage() {
  const { data: profile, isLoading: profileLoading } = useGetCurrentUserProfileQuery();
  const canManage = isAdminRole(profile?.user.role) && !profile?.user.passwordChangeRequired;
  const { data, isLoading, isFetching, error, refetch } = useGetCompanyOrganizationsQuery(undefined, { skip: !canManage, pollingInterval: 60_000, refetchOnFocus: true });
  const [approve, { isLoading: approving }] = useActivatePartnerOrganizationMutation();
  const [removeManager] = useRemoveCompanyManagerMutation();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [addingManager, setAddingManager] = useState(false);
  const [removingId, setRemovingId] = useState("");
  const companies = data?.items ?? [];
  const needle = search.trim().toLocaleLowerCase("fr-FR");
  const filtered = companies.filter((company) =>
    (statusFilter === "ALL" || company.status === statusFilter) &&
    (!needle || company.displayName.toLocaleLowerCase("fr-FR").includes(needle) ||
      company.legalName?.toLocaleLowerCase("fr-FR").includes(needle)),
  ).sort((a, b) => Number(b.status === "PROSPECT") - Number(a.status === "PROSPECT"));
  const selected = filtered.find((company) => company.id === selectedId) ?? filtered[0];
  const { currentData: members, isFetching: membersLoading, error: membersError } = useGetPartnerOrganizationMembersQuery(
    selected?.id ?? "", { skip: !canManage || !selected },
  );
  const memberIds = members?.items.map((member) => member.userId) ?? [];
  const canEditManagers = !!selected && !["CLOSED"].includes(selected.status);

  async function activate(company: PartnerOrganization) {
    if (company.status !== "PROSPECT" || approving) return;
    const accepted = await confirmAction({
      title: "Valider cette entreprise ?",
      message: "« " + company.displayName + " » et ses catégories demandées deviendront actives. Une flotte pourra enregistrer ses véhicules dans le portail, que Zwanga contrôle dans « Contrôle des flottes ». Le module Affiliation n’est pas encore disponible.",
      confirmLabel: "Valider l’espace",
    });
    if (!accepted) return;
    try {
      await approve(company.id).unwrap();
      setStatusFilter("ALL");
      setSelectedId(company.id);
      notify("L’espace « " + company.displayName + " » est actif.", "success");
    } catch (err) {
      notify(getApiErrorMessage(err, "Validation impossible."), "error");
    }
  }

  async function detach(company: PartnerOrganization, member: FieldAgent) {
    const name = member.name || member.phone || "Cette personne";
    const accepted = await confirmAction({
      title: "Retirer de l’entreprise ?",
      message: `${name} n’aura plus accès à l’espace « ${company.displayName} » sur le portail partenaire. Son compte Zwanga reste actif et peut être rattaché à nouveau.`,
      confirmLabel: "Retirer",
      tone: "danger",
    });
    if (!accepted) return;
    setRemovingId(member.userId);
    try {
      await removeManager({ organizationId: company.id, userId: member.userId }).unwrap();
      notify(`${name} a été retiré de « ${company.displayName} ».`, "success");
    } catch (err) {
      notify(isMissingRouteError(err) ? SERVER_PENDING : getApiErrorMessage(err, "Retrait impossible."), "error");
    } finally {
      setRemovingId("");
    }
  }

  if (profileLoading) return <div className={shared.page}><Skeleton height={32} width={260} /><Skeleton height={200} radius="var(--radius-lg)" /></div>;
  if (!canManage) return <div className={shared.page}><h1>Entreprises partenaires</h1><section className={shared.section}>
    <ShieldCheck size={24} aria-hidden="true" /><h2>Accès réservé</h2>
    <p className={shared.mutedText}>{profile?.user.passwordChangeRequired ? "Changez d’abord votre mot de passe." : "Cette page est réservée aux administrateurs Zwanga."}</p>
  </section></div>;

  return <div className={shared.page}>
    <header className={styles.header}>
      <div><h1>Entreprises partenaires</h1><p className={shared.mutedText}>Entreprises créées par Zwanga ou inscrites depuis le portail partenaire, avec leurs responsables. Les équipes terrain sont gérées séparément.</p></div>
      <div className={own.headerActions}>
        <button type="button" className={shared.secondaryButton} onClick={() => refetch()} disabled={isFetching}><RefreshCw size={16} aria-hidden="true" />Actualiser</button>
        <button type="button" className={shared.primaryButton} onClick={() => setCreating(true)}><Plus size={16} aria-hidden="true" />Nouvelle entreprise</button>
      </div>
    </header>
    <div className={styles.summary}>
      <div><span>À valider</span><strong>{companies.filter((company) => company.status === "PROSPECT").length}</strong></div>
      <div><span>Actives</span><strong>{companies.filter((company) => company.status === "ACTIVE").length}</strong></div>
      <div><span>Entreprises affichées</span><strong>{companies.length}</strong></div>
    </div>
    {error && <p role="alert" className={styles.error}>{getApiErrorMessage(error, "Chargement des entreprises impossible.")}</p>}
    <section className={shared.section}>
      <div className={shared.sectionHeader}>
        <div><h2>Entreprises</h2>{data && data.total > companies.length && <p className={shared.mutedText}>Les 200 plus récentes sur {data.total} sont affichées.</p>}</div>
        <Building2 size={24} aria-hidden="true" />
      </div>
      <div className={styles.filters}>
        <label>Rechercher<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nom commercial ou raison sociale" /></label>
        <label>Statut<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option value="ALL">Tous</option><option value="PROSPECT">À valider</option><option value="ACTIVE">Actives</option><option value="SUSPENDED">Suspendues</option><option value="CLOSED">Fermées</option>
        </select></label>
      </div>
      {isLoading ? <Skeleton height={250} radius="var(--radius-lg)" /> : !error && !filtered.length ? <p className={styles.empty}>{companies.length ? "Aucune entreprise ne correspond aux filtres." : "Aucune entreprise pour le moment. Créez la première avec « Nouvelle entreprise »."}</p> : !error && <div className={styles.content}>
        <div className={shared.tableWrapper}><table className={`${shared.table} ${own.table}`}>
          <thead><tr><th>Entreprise</th><th>Catégories</th><th>Statut</th><th>Créée le</th></tr></thead>
          <tbody>{filtered.map((company) => <tr key={company.id} className={selected?.id === company.id ? styles.selectedRow : undefined}>
            <td><button type="button" className={styles.nameButton} aria-pressed={selected?.id === company.id} onClick={() => setSelectedId(company.id)}>{company.displayName}</button><small className={styles.legalType}>{company.legalName || "Raison sociale non fournie"}</small></td>
            <td>{company.partnerTypes.map((type) => TYPES[type.type] ?? type.type).join(" · ")}</td>
            <td><StatusBadge status={company.status} /></td>
            <td>{company.createdAt ? new Date(company.createdAt).toLocaleDateString("fr-FR") : "—"}</td>
          </tr>)}</tbody>
        </table></div>
        {selected && <aside className={styles.details} aria-label={"Détails de " + selected.displayName}>
          <div className={styles.detailsHeader}><div><small>Entreprise sélectionnée</small><h3>{selected.displayName}</h3></div><StatusBadge status={selected.status} /></div>
          <dl className={styles.facts}><div><dt>Raison sociale</dt><dd>{selected.legalName || "Non renseignée"}</dd></div><div><dt>Identifiant</dt><dd className={styles.identifier}>{selected.id}</dd></div></dl>
          <div className={styles.block}><h4>Catégories</h4><ul>{selected.partnerTypes.map((type) => <li key={type.type}><span>{TYPES[type.type] ?? type.type}</span><small>{type.status === "ACTIVE" ? "Actif" : "Demandé"}</small></li>)}</ul></div>
          <div className={styles.block}>
            <div className={own.blockHead}>
              <h4>Responsables et gestionnaires</h4>
              {canEditManagers && <button type="button" className={own.addButton} onClick={() => setAddingManager(true)}><UserPlus size={15} aria-hidden="true" />Rattacher</button>}
            </div>
            {membersLoading ? <p className={shared.mutedText}>Chargement…</p>
              : membersError ? <p role="alert" className={styles.error}>{getApiErrorMessage(membersError, "Lecture des membres impossible.")}</p>
              : members?.items.length ? <ul className={own.managers}>{members.items.map((member) => {
                const name = member.name || member.phone || "Sans nom";
                const removable = canEditManagers && MANAGER_ROLES.includes(member.role);
                return <li key={member.userId} className={own.manager}>
                  <span className={form.avatar} aria-hidden="true">{initials(name)}</span>
                  <span className={own.managerMain}><strong>{name}</strong><small>{member.phone ?? "Sans téléphone"}</small></span>
                  <span className={member.role === "ORG_ADMIN" ? `${own.roleTag} ${own.roleTagLead}` : own.roleTag}>{MANAGER_ROLE_LABEL[member.role] ?? member.role}</span>
                  {removable && <button type="button" className={form.iconButton} aria-label={`Retirer ${name}`} title="Retirer de l’entreprise" disabled={removingId === member.userId} onClick={() => detach(selected, member)}><Trash2 size={16} /></button>}
                </li>;
              })}</ul>
              : <p className={own.emptyManagers}>Aucun responsable : rattachez la personne qui gérera l’espace de l’entreprise.</p>}
          </div>
          {selected.status === "PROSPECT" && <button type="button" className={shared.primaryButton} disabled={approving} onClick={() => activate(selected)}><CheckCircle2 size={16} aria-hidden="true" />{approving ? "Validation…" : "Valider cette entreprise"}</button>}
          <p className={styles.note}>Les modules Flotte et Affiliation seront ajoutés au portail séparément. Les responsables se connectent au portail partenaire avec leur téléphone et leur PIN Zwanga.</p>
        </aside>}
      </div>}
    </section>

    {creating && <CreateCompanyDialog
      onClose={() => setCreating(false)}
      onCreated={(company) => { setSearch(""); setStatusFilter("ALL"); setSelectedId(company.id); notify(`L’entreprise « ${company.displayName} » est créée et active.`, "success"); }}
    />}
    {addingManager && selected && <AddManagerDialog
      company={selected}
      memberIds={memberIds}
      onClose={() => setAddingManager(false)}
      onAdded={(text) => notify(text, "success")}
    />}
  </div>;
}
