"use client";

import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { BarChart3, CalendarDays, ClipboardList, MapPinned, Megaphone, Plus, ShieldCheck, Target, TrendingUp, UserCheck, UserPlus, Users } from "lucide-react";
import { isAdminRole, isMarketingManager } from "@/lib/features/auth/adminRoles";
import { useGetCurrentUserProfileQuery } from "@/lib/features/profile/profileApi";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { useCreateFieldOrganizationMutation, useGetFieldMembersQuery, useGetFieldOrganizationsQuery } from "@/lib/features/partners/fieldAgentsApi";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { Skeleton } from "@/app/components/ui/Skeleton";
import shared from "../styles/page.module.css";
import styles from "./field-agents.module.css";
import Dialog from "./Dialog";
import FieldAgentForm from "./FieldAgentForm";
import MembersPanel from "./MembersPanel";
import TargetsPanel from "./TargetsPanel";
import ZonesPanel from "./ZonesPanel";
import CardsPanel from "./CardsPanel";
import RequestsPanel from "./RequestsPanel";
import ReportsPanel from "./ReportsPanel";
import PerformancePanel from "./PerformancePanel";
import RankingPanel from "./RankingPanel";
import TeamSwitcher, { StatusPill } from "./TeamSwitcher";
import { FIELD_ROLES, currentMonth, formatNumber } from "./utils";

const shortMonth = (period: string) => {
  const [year, month] = period.split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", { month: "short", year: "numeric" }).format(new Date(year, month - 1, 1));
};

type Tab = "members" | "targets" | "zones" | "cards" | "requests" | "reports" | "performance" | "ranking";

export default function TerrainAgentsPage() {
  const { data: profile, isLoading: loadingProfile } = useGetCurrentUserProfileQuery();
  const role = profile?.user.role;
  const unlocked = !profile?.user.passwordChangeRequired;
  // Le responsable marketing pilote les équipes (objectifs, zones, suivi) ; les admins gèrent aussi les comptes, cartes et primes.
  const canManage = (isAdminRole(role) || isMarketingManager(role)) && unlocked;
  const canAdminister = isAdminRole(role) && unlocked;
  const { data: organizations, isLoading: loadingTeams, error: teamsError } = useGetFieldOrganizationsQuery(undefined, { skip: !canManage });
  const teams = useMemo(() => (organizations?.items ?? []).filter((item) => item.partnerTypes.some((type) => type.type === "FIELD_MARKETING")), [organizations]);
  const [selectedId, setSelectedId] = useState("");
  const [tab, setTab] = useState<Tab>("members");
  const [period, setPeriod] = useState(currentMonth);
  const [dialog, setDialog] = useState<"team" | "agent" | null>(null);
  const [agentBusy, setAgentBusy] = useState(false);
  const [targetsDirty, setTargetsDirty] = useState(false);

  const team = teams.find((item) => item.id === selectedId) ?? teams[0];
  const teamActive = team?.status === "ACTIVE";
  const { currentData: members, isFetching: loadingMembers, error: membersError } = useGetFieldMembersQuery(
    { organizationId: team?.id ?? "", period }, { skip: !canManage || !team },
  );

  const fieldMembers = (members?.items ?? []).filter((member) => FIELD_ROLES.includes(member.role));
  const stats = {
    agents: fieldMembers.filter((member) => member.role === "FIELD_AGENT").length,
    supervisors: fieldMembers.filter((member) => member.role === "FIELD_SUPERVISOR").length,
    goal: fieldMembers.reduce((sum, member) => sum + (member.target ?? 0), 0),
    defined: fieldMembers.filter((member) => member.target != null).length,
  };

  async function leaveTargets() {
    return !targetsDirty || confirmAction({ title: "Abandonner les modifications ?", message: "Des objectifs modifiés ne sont pas enregistrés.", confirmLabel: "Abandonner", tone: "danger" });
  }

  async function selectTeam(id: string) {
    if (id === team?.id || !(await leaveTargets())) return;
    setSelectedId(id);
    setPeriod(currentMonth());
  }

  async function selectTab(next: Tab) {
    if (next === tab || (tab === "targets" && !(await leaveTargets()))) return;
    setTab(next);
  }

  if (loadingProfile) {
    return <div className={shared.page}><Skeleton height={32} width={260} /><Skeleton height={140} radius="var(--radius-lg)" /></div>;
  }

  if (!canManage) {
    return (
      <div className={shared.page}>
        <h1>Agents de terrain</h1>
        <section className={`${shared.section} ${styles.empty}`}>
          <span className={styles.emptyIcon}><ShieldCheck size={24} /></span>
          <h2>Accès réservé</h2>
          <p className={shared.mutedText}>{profile?.user.passwordChangeRequired
            ? "Changez d'abord votre mot de passe pour gérer les équipes terrain."
            : "Cette page est réservée aux administrateurs Zwanga et au responsable marketing."}</p>
        </section>
      </div>
    );
  }

  const tabs: { id: Tab; label: string; short: string; icon: ReactNode; count?: number }[] = [
    { id: "members", label: "Membres", short: "Membres", icon: <Users size={16} />, count: members?.items.length },
    { id: "targets", label: "Objectifs mensuels", short: "Objectifs", icon: <Target size={16} /> },
    { id: "zones", label: "Zones", short: "Zones", icon: <MapPinned size={16} /> },
    { id: "cards", label: "Cartes d’agent", short: "Cartes", icon: <ShieldCheck size={16} /> },
    { id: "requests", label: "Demandes", short: "Demandes", icon: <ClipboardList size={16} /> },
    { id: "reports", label: "Rapports", short: "Rapports", icon: <ClipboardList size={16} /> },
    { id: "ranking", label: "Classement et bonus", short: "Classement", icon: <TrendingUp size={16} /> },
    { id: "performance", label: "Performances", short: "Perf.", icon: <BarChart3 size={16} /> },
  ];

  return (
    <div className={shared.page}>
      <header className={styles.pageHead}>
        <div>
          <h1>Agents de terrain</h1>
          <p className={shared.mutedText}>{canAdminister
            ? "Gérez les équipes qui recrutent des conducteurs sur le terrain, leurs accès au portail partenaire et leurs objectifs."
            : "Suivez les équipes qui recrutent des conducteurs sur le terrain, fixez leurs objectifs et leurs zones. L’ajout d’agents, les cartes et les bonus restent gérés par l’administration."}</p>
        </div>
      </header>

      {teamsError && <p role="alert" className={styles.inlineAlert}>{getApiErrorMessage(teamsError, "Chargement des équipes impossible.")}</p>}

      {loadingTeams ? (
        <Skeleton height={168} radius="var(--radius-lg)" />
      ) : !team ? (
        !teamsError && (
          <section className={`${shared.section} ${styles.empty}`}>
            <span className={styles.emptyIcon}><Megaphone size={24} /></span>
            <h2>{canAdminister ? "Créez votre première équipe terrain" : "Aucune équipe terrain pour l’instant"}</h2>
            <p className={shared.mutedText}>{canAdminister
              ? "Une équipe regroupe des agents qui recrutent sur une même zone (par exemple une commune de Kinshasa). Vous y ajouterez ensuite les agents et leurs objectifs mensuels."
              : "Un administrateur crée les équipes et y ajoute les agents. Vous pourrez ensuite fixer leurs objectifs et leurs zones ici."}</p>
            {canAdminister && <button type="button" className={shared.primaryButton} onClick={() => setDialog("team")}><Plus size={16} />Créer une équipe</button>}
          </section>
        )
      ) : <>
        <section className={styles.teamCard} aria-label="Équipe sélectionnée">
          <div className={styles.teamCardTop}>
            <TeamSwitcher teams={teams} current={team} onSelect={selectTeam} onCreate={canAdminister ? () => setDialog("team") : undefined} />
            <div className={styles.teamCardMeta}>
              <StatusPill status={team.status} />
              {team.createdAt && <span className={styles.metaText}><CalendarDays size={14} aria-hidden="true" />Créée le {new Date(team.createdAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</span>}
            </div>
            {canAdminister && <button type="button" className={`${shared.primaryButton} ${styles.addButton}`} disabled={!teamActive} title={teamActive ? undefined : "L'équipe doit être active pour accueillir des agents"} onClick={() => setDialog("agent")}>
              <UserPlus size={16} />Ajouter un agent
            </button>}
          </div>
          <dl className={styles.teamStats}>
            <Stat icon={<Users size={16} />} label="Agents" value={members ? formatNumber(stats.agents) : null} />
            <Stat icon={<UserCheck size={16} />} label="Superviseurs" value={members ? formatNumber(stats.supervisors) : null} />
            <Stat icon={<Target size={16} />} label={`Objectif · ${shortMonth(period)}`} value={members ? <>{formatNumber(stats.goal)}<small> conducteurs</small></> : null} />
            <Stat
              icon={<TrendingUp size={16} />}
              label="Objectifs définis"
              value={members ? <>{stats.defined}<small> / {fieldMembers.length}</small></> : null}
              tone={members && fieldMembers.length && stats.defined < fieldMembers.length ? "warning" : undefined}
              action={members && fieldMembers.length && stats.defined < fieldMembers.length && teamActive ? { label: "Compléter", onClick: () => selectTab("targets") } : undefined}
            />
          </dl>
        </section>

        {!teamActive && <p className={styles.warningNote}>Équipe « {team.displayName} » non active : l&apos;ajout d&apos;agents et la saisie d&apos;objectifs sont bloqués.</p>}

        <section className={styles.panel}>
          <div className={styles.tabs} role="tablist" aria-label="Rubriques de l'équipe">
            {tabs.map((item) => (
              <button key={item.id} type="button" role="tab" id={`tab-${item.id}`} aria-controls={`panel-${item.id}`} aria-selected={tab === item.id} className={tab === item.id ? styles.tabActive : styles.tab} onClick={() => selectTab(item.id)}>
                {item.icon}<span className={styles.tabLong}>{item.label}</span><span className={styles.tabShort}>{item.short}</span>
                {item.count !== undefined && <span className={styles.tabCount}>{item.count}</span>}
              </button>
            ))}
          </div>
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
            {tab === "members" && (
              <MembersPanel team={team} teamActive={teamActive} members={members?.items} loading={loadingMembers} error={membersError} period={period}
                canAdminister={canAdminister} onAdd={() => setDialog("agent")} onEditTargets={() => selectTab("targets")} />
            )}
            {tab === "targets" && (
              <TargetsPanel key={`${team.id}:${period}`} organizationId={team.id} teamActive={teamActive} members={members?.items} loading={loadingMembers} error={membersError}
                period={period} onPeriodChange={setPeriod} onDirtyChange={setTargetsDirty} />
            )}
            {tab === "zones" && <ZonesPanel organizationId={team.id} members={members?.items ?? []} editable={teamActive} />}
            {tab === "cards" && <CardsPanel key={team.id} organizationId={team.id} members={members?.items ?? []} readOnly={!canAdminister} />}
            {tab === "requests" && <RequestsPanel key={team.id} organizationId={team.id} readOnly={!canAdminister} />}
            {tab === "reports" && <ReportsPanel organizationId={team.id} members={members?.items ?? []} history={canAdminister} />}
            {tab === "ranking" && <RankingPanel />}
            {tab === "performance" && <PerformancePanel organizationId={team.id} />}
          </div>
        </section>
      </>}

      {dialog === "team" && canAdminister && <CreateTeamDialog onClose={() => setDialog(null)} onCreated={(id) => { setSelectedId(id); setPeriod(currentMonth()); setTab("members"); setDialog(null); }} />}

      {dialog === "agent" && team && canAdminister && (
        <Dialog title="Ajouter un agent" description={<>À l&apos;équipe « {team.displayName} »</>} busy={agentBusy} onClose={() => setDialog(null)}>
          <FieldAgentForm
            organizationId={team.id}
            memberIds={(members?.items ?? []).map((member) => member.userId)}
            onFeedback={(feedback) => { if (feedback) notify(feedback.text, feedback.tone); }}
            onBusyChange={setAgentBusy}
            onDone={() => { setDialog(null); setTab("members"); }}
            onCancel={() => setDialog(null)}
          />
        </Dialog>
      )}
    </div>
  );
}

function Stat({ icon, label, value, tone, action }: { icon: ReactNode; label: string; value: ReactNode | null; tone?: "warning"; action?: { label: string; onClick: () => void } }) {
  return (
    <div className={`${styles.stat} ${tone === "warning" ? styles.statWarning : ""}`}>
      <dt>{icon}{label}</dt>
      <dd>
        {value === null ? <Skeleton height={26} width={64} /> : <span className={styles.statValue}>{value}</span>}
        {action && <button type="button" className={styles.linkButton} onClick={action.onClick}>{action.label}</button>}
      </dd>
    </div>
  );
}


function CreateTeamDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [createOrganization, { isLoading }] = useCreateFieldOrganizationMutation();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isLoading) return;
    setError("");
    try {
      const result = await createOrganization({ displayName: name.trim() }).unwrap();
      notify(`Équipe « ${result.displayName} » créée.`, "success");
      onCreated(result.id);
    } catch (failure) {
      setError(getApiErrorMessage(failure, "Création de l'équipe impossible."));
    }
  }

  return (
    <Dialog title="Nouvelle équipe terrain" description="Elle est active dès sa création ; vous pourrez y ajouter des agents tout de suite." compact busy={isLoading} onClose={onClose}>
      <form className={styles.form} onSubmit={submit}>
        <label className={styles.field}>Nom de l&apos;équipe
          <input value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={160} placeholder="Ex. Équipe Gombe" disabled={isLoading} required autoFocus />
          <span className={styles.hint}>Utilisez la zone couverte pour la retrouver facilement.</span>
        </label>
        {error && <p role="alert" className={styles.inlineAlert}>{error}</p>}
        <div className={styles.dialogActions}>
          <button type="button" className={shared.secondaryButton} disabled={isLoading} onClick={onClose}>Annuler</button>
          <button type="submit" className={shared.primaryButton} disabled={isLoading || name.trim().length < 2}>{isLoading ? "Création…" : "Créer l'équipe"}</button>
        </div>
      </form>
    </Dialog>
  );
}
