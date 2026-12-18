"use client";

import { useState } from "react";
import { Phone, Search, Target, Trash2, UserPlus } from "lucide-react";
import { useRemoveFieldAgentMutation, type FieldAgent, type FieldOrganization } from "@/lib/features/partners/fieldAgentsApi";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { SkeletonRows } from "@/app/components/ui/Skeleton";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import shared from "../styles/page.module.css";
import styles from "./field-agents.module.css";
import { FIELD_ROLES, ROLE_LABEL, formatNumber, initials, monthLabel } from "./utils";

type RoleFilter = "all" | "FIELD_AGENT" | "FIELD_SUPERVISOR";
type Props = {
  team: FieldOrganization;
  teamActive: boolean;
  members: FieldAgent[] | undefined;
  loading: boolean;
  error: unknown;
  period: string;
  /** Faux pour le responsable marketing : ni ajout ni retrait d'agent. */
  canAdminister: boolean;
  onAdd: () => void;
  onEditTargets: () => void;
};

const FILTERS: { value: RoleFilter; label: string }[] = [
  { value: "all", label: "Tous" },
  { value: "FIELD_AGENT", label: "Agents" },
  { value: "FIELD_SUPERVISOR", label: "Superviseurs" },
];

export default function MembersPanel({ team, teamActive, members, loading, error, period, canAdminister, onAdd, onEditTargets }: Props) {
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<RoleFilter>("all");
  const [removingId, setRemovingId] = useState("");
  const [removeAgent] = useRemoveFieldAgentMutation();

  const items = members ?? [];
  const needle = query.trim().toLowerCase();
  const visible = items.filter((member) =>
    (role === "all" || member.role === role) &&
    (!needle || `${member.name} ${member.phone ?? ""}`.toLowerCase().includes(needle)));
  const count = (value: RoleFilter) => value === "all" ? items.length : items.filter((member) => member.role === value).length;

  async function remove(member: FieldAgent) {
    const name = member.name || "Cet agent";
    const confirmed = await confirmAction({
      title: "Retirer de l'équipe ?",
      message: `${name} n'aura plus accès à « ${team.displayName} » sur le portail partenaire. Son compte Zwanga reste actif et il pourra être réintégré plus tard.`,
      confirmLabel: "Retirer",
      tone: "danger",
    });
    if (!confirmed) return;
    setRemovingId(member.userId);
    try {
      await removeAgent({ organizationId: team.id, userId: member.userId }).unwrap();
      notify(`${name} a été retiré de l'équipe.`, "success");
    } catch (failure) {
      notify(getApiErrorMessage(failure, "Retrait de l'agent impossible."), "error");
    } finally {
      setRemovingId("");
    }
  }

  if (error) return <p role="alert" className={styles.inlineAlert}>{getApiErrorMessage(error, "Chargement des membres impossible.")}</p>;

  if (!loading && members && !items.length) {
    return (
      <div className={styles.empty}>
        <span className={styles.emptyIcon}><UserPlus size={24} /></span>
        <h3>Aucun agent dans cette équipe</h3>
        <p className={shared.mutedText}>{canAdminister
          ? "Ajoutez un utilisateur Zwanga existant ou créez-lui un compte. Il se connectera au portail partenaire avec son téléphone et son PIN."
          : "Un administrateur ajoute les agents à l’équipe. Ils apparaîtront ici avec leurs objectifs."}</p>
        {teamActive && canAdminister && <button type="button" className={shared.primaryButton} onClick={onAdd}><UserPlus size={16} />Ajouter un premier agent</button>}
      </div>
    );
  }

  return (
    <div className={styles.panelBody}>
      <div className={styles.panelToolbar}>
        <div className={styles.segmented} role="group" aria-label="Filtrer par rôle">
          {FILTERS.map((filter) => (
            <button key={filter.value} type="button" aria-pressed={role === filter.value} className={role === filter.value ? styles.segmentActive : styles.segment} onClick={() => setRole(filter.value)}>
              {filter.label}<span className={styles.segmentCount}>{members ? count(filter.value) : "–"}</span>
            </button>
          ))}
        </div>
        <label className={`${styles.searchBox} ${styles.toolbarSearch}`}>
          <Search size={16} aria-hidden="true" />
          <span className="sr-only">Rechercher un membre</span>
          <input type="search" value={query} placeholder="Nom ou téléphone" onChange={(event) => setQuery(event.target.value)} />
        </label>
      </div>

      <div className={shared.tableWrapper}>
        <table className={`${shared.table} ${styles.table}`}>
          <thead>
            <tr><th>Membre</th><th>Rôle</th><th>Objectif · {monthLabel(period)}</th><th className={styles.alignRight}><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody>
            {!members && loading ? <SkeletonRows rows={4} columns={4} /> : visible.map((member) => {
              const isField = FIELD_ROLES.includes(member.role);
              return (
                <tr key={member.userId}>
                  <td>
                    <div className={styles.agentCell}>
                      <span className={styles.avatar} aria-hidden="true">{initials(member.name)}</span>
                      <span className={styles.agentName}>
                        <strong>{member.name || "Sans nom"}</strong>
                        {member.phone
                          ? <a className={styles.phoneLink} href={`tel:${member.phone}`}><Phone size={12} aria-hidden="true" />{member.phone}</a>
                          : <small className={styles.mutedCell}>Sans téléphone</small>}
                      </span>
                    </div>
                  </td>
                  <td><span className={`${styles.roleTag} ${styles[`role_${member.role}`] ?? ""}`}>{ROLE_LABEL[member.role] ?? member.role}</span></td>
                  <td>
                    {!isField ? <span className={styles.mutedCell}>—</span>
                      : member.target != null ? <span className={styles.goalValue}><Target size={14} aria-hidden="true" />{formatNumber(member.target)} <small>conducteurs</small></span>
                        : teamActive ? <button type="button" className={styles.linkButton} onClick={onEditTargets}>Définir l&apos;objectif</button>
                          : <span className={styles.mutedCell}>Non défini</span>}
                  </td>
                  <td className={styles.alignRight}>
                    {isField && canAdminister && (
                      <button type="button" className={styles.ghostDanger} disabled={removingId === member.userId} onClick={() => remove(member)} aria-label={`Retirer ${member.name} de l'équipe`}>
                        <Trash2 size={15} /><span>{removingId === member.userId ? "Retrait…" : "Retirer"}</span>
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {members && !visible.length && <p className={styles.tableEmpty}>Aucun membre ne correspond à ces filtres.</p>}
      </div>
    </div>
  );
}
