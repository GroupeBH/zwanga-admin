"use client";

import { useEffect, useRef, useState } from "react";
import { BellOff, CheckCircle2, CircleAlert, Eye, Pencil, Plus, PlugZap, Power } from "lucide-react";

import {
  useGetStoreAlertsQuery,
  useGetStoreIntegrationsQuery,
  useGetStoreJobQuery,
  useGetStoreMetricCatalogQuery,
  useGetStoreResourceQuery,
  useStoreActionMutation,
  type StoreIntegration,
  type StoreJob,
  type StoreStatus,
} from "@/lib/features/stores/storesApi";
import { createRequestIntent, stateLabel } from "@/lib/features/mobileOperations/mobilePresentation";
import { CAPABILITY_LABEL, integrationAccessState } from "@/lib/features/stores/storeAvailability";
import { storeIssueMessage } from "@/lib/features/stores/storeWorkspace";
import { alertSeverity, STORE_PLATFORM_LABEL, STORE_TASK_LABEL } from "@/lib/features/stores/storeMonitoring";
import {
  ALERT_SEVERITY_LABEL,
  ALERT_TYPES,
  alertRuleProblem,
  auditLabel,
  CADENCE_LABEL,
  cadenceLabel,
  formatDateTime,
  metricLabel,
  metricName,
  PERMISSION_LABEL,
  STORE_PROFILE,
  type LabelTone,
} from "@/lib/features/stores/storeLabels";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { Skeleton } from "@/app/components/ui/Skeleton";

import Dialog from "../terrain-agents/Dialog";
import shared from "../styles/page.module.css";
import styles from "./stores.module.css";
import { StatusBadge } from "./StoreCharts";
import { Pagination } from "./StorePagination";
import { useAdminDirectory } from "./useAdminDirectory";

type Row = Record<string, unknown>;
const str = (value: unknown) => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "");
const rowsOf = (data: unknown): Row[] => (Array.isArray(data) ? data : ((data as { items?: Row[] })?.items ?? []));
const totalOf = (data: unknown) => (Array.isArray(data) ? data.length : ((data as { total?: number })?.total ?? 0));

/* ======================================================= Connexions */

const INTEGRATION_STATE: Record<string, [string, LabelTone]> = {
  connected: ["Connecté", "good"],
  partial: ["Accès partiels", "warning"],
  error: ["Erreur de connexion", "critical"],
  unchecked: ["Connexion à tester", "neutral"],
  unconfigured: ["Configuration incomplète", "warning"],
  disabled: ["Désactivé", "neutral"],
};
const AUTH_MODE: Record<string, string> = {
  aws_wif: "Fédération AWS vers Google (sans clé privée)",
  adc: "Identité Google du serveur",
  service_account: "Compte de service Google",
  apple_team_key: "Clé d’équipe Apple",
  invalid: "Mode invalide, à corriger sur le serveur",
};
const MIN_CADENCE: Record<string, number> = { reviews: 15, catalog: 15 };

function Integration({ item, status, refresh }: { item: StoreIntegration; status: StoreStatus; refresh: () => unknown }) {
  const [action, state] = useStoreActionMutation();
  const [cadence, setCadence] = useState<Record<string, number>>({});
  const [jobId, setJobId] = useState("");
  const [polling, setPolling] = useState(false);
  const intent = useRef(createRequestIntent());
  const pending = useRef(false);
  const canReadJobs = status.permissions.includes("store.sync.read");
  const job = useGetStoreJobQuery(jobId, { skip: !jobId || !canReadJobs, pollingInterval: polling ? 2000 : 0, skipPollingIfUnfocused: true });
  const finished = job.currentData && !["pending", "queued", "running"].includes(job.currentData.state);
  useEffect(() => {
    if (finished && polling) {
      setPolling(false);
      refresh();
    }
  }, [finished, polling, refresh]);

  const access = integrationAccessState(item);
  const [label, tone] = INTEGRATION_STATE[access] ?? [access, "neutral"];
  const mode = status.platforms.find((p) => p.platform === item.platform)?.authMode;
  const changed = Object.entries(cadence).filter(([task, value]) => value !== item.schedule[task]);
  const invalidCadence = changed.some(([task, value]) => !Number.isInteger(value) || value < (MIN_CADENCE[task] ?? 60) || value > 10080);

  const test = async () => {
    if (pending.current) return;
    pending.current = true;
    try {
      const result = (await action({ path: `integrations/${item.platform}/test`, body: { requestId: intent.current.id("connection") } }).unwrap()) as StoreJob;
      intent.current.complete("connection");
      setJobId(result.id);
      setPolling(canReadJobs);
      notify("Test lancé. Le résultat s’affiche ici dans quelques secondes.", "info");
    } catch (error) {
      notify(getApiErrorMessage(error, "Test non confirmé. Réessayer réutilise la même demande."), "error");
    } finally {
      pending.current = false;
    }
  };
  const toggle = async () => {
    const confirmed = await confirmAction({
      title: `${item.enabled ? "Désactiver" : "Activer"} la connexion ${STORE_PLATFORM_LABEL[item.platform]} ?`,
      message: item.enabled ? "Plus aucun import ne sera fait pour ce store tant qu’elle restera désactivée." : "Les imports reprendront selon la fréquence réglée.",
      confirmLabel: item.enabled ? "Désactiver" : "Activer",
      tone: item.enabled ? "danger" : undefined,
    });
    if (!confirmed) return;
    try {
      await action({ path: `integrations/${item.platform}`, method: "PATCH", body: { enabled: !item.enabled } }).unwrap();
      notify(item.enabled ? "Connexion désactivée." : "Connexion activée.", "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "Modification refusée."), "error");
    }
  };
  const saveCadence = async () => {
    try {
      await action({
        path: `integrations/${item.platform}`,
        method: "PATCH",
        body: Object.fromEntries(changed.map(([task, value]) => [task + "Minutes", value])),
      }).unwrap();
      setCadence({});
      notify("Fréquences enregistrées.", "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "Fréquences refusées."), "error");
    }
  };

  return (
    <article className={styles.panel}>
      <div className={styles.panelHead}>
        <div>
          <h2>{STORE_PLATFORM_LABEL[item.platform]}</h2>
          <p className={styles.muted}>Application {item.appId || "non configurée"}</p>
        </div>
        <StatusBadge tone={tone}>{label}</StatusBadge>
      </div>
      <dl className={styles.facts}>
        <div><dt>Dernier test</dt><dd>{formatDateTime(item.checkedAt) || "Jamais"}</dd></div>
        <div><dt>Dernier import</dt><dd>{formatDateTime(item.lastSync) || "Jamais"}</dd></div>
        <div><dt>Prochain passage automatique</dt><dd>{status.scheduled ? formatDateTime(item.nextSchedulerCheck) || "—" : "Imports automatiques arrêtés"}</dd></div>
        {mode ? <div><dt>Authentification</dt><dd>{AUTH_MODE[mode] ?? mode}</dd></div> : null}
      </dl>
      {item.errorCode ? <p role="alert" className={styles.alert}>{storeIssueMessage(item.errorCode)}</p> : null}
      {item.missingVariables.length ? (
        <p className={styles.warning}>
          Réglages à compléter sur le serveur : {item.missingVariables.join(", ")}. Aucune clé ne se saisit dans cette interface.
        </p>
      ) : null}
      {jobId ? (
        <p role="status" className={styles.info}>
          Test de connexion : {job.currentData ? stateLabel(job.currentData.state) : "en attente"}
          {job.currentData?.errorCode ? ` · ${storeIssueMessage(job.currentData.errorCode)}` : ""}
          {job.error ? " · résultat illisible, consultez l’onglet Imports." : ""}
        </p>
      ) : null}

      {Object.keys(item.capabilities ?? {}).length ? (
        <div>
          <h3>Ce que Zwanga peut lire</h3>
          <ul className={styles.checkList}>
            {Object.entries(item.capabilities ?? {}).map(([name, result]) => (
              <li key={name}>
                {result.available ? <CheckCircle2 size={16} className={styles.ok} aria-hidden="true" /> : <CircleAlert size={16} className={styles.ko} aria-hidden="true" />}
                <span>
                  {CAPABILITY_LABEL[name] ?? name}
                  {result.available ? "" : ` : ${result.errorCode ? storeIssueMessage(result.errorCode) : "accès à vérifier"}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className={styles.actions}>
        <button type="button" className={shared.primaryButton} disabled={state.isLoading || polling || !item.enabled || !!item.missingVariables.length} onClick={() => void test()}>
          <PlugZap size={14} aria-hidden="true" />
          {polling ? "Test en cours…" : "Tester la connexion"}
        </button>
        <button type="button" className={shared.secondaryButton} disabled={state.isLoading} onClick={() => void toggle()}>
          <Power size={14} aria-hidden="true" />
          {item.enabled ? "Désactiver" : "Activer"}
        </button>
      </div>

      <details className={styles.more}>
        <summary>Fréquence des imports automatiques</summary>
        <div className={styles.formGrid}>
          {Object.entries(item.schedule).map(([task, minutes]) => {
            const value = cadence[task] ?? minutes;
            return (
              <label key={task} className={styles.field}>
                <span>{CADENCE_LABEL[task] ?? STORE_TASK_LABEL[task] ?? task}</span>
                <input type="number" min={MIN_CADENCE[task] ?? 60} max={10080} step={5} value={value}
                  onChange={(event) => setCadence({ ...cadence, [task]: Number(event.target.value) })} />
                <small>En minutes : {cadenceLabel(value)} (minimum {MIN_CADENCE[task] ?? 60}).</small>
              </label>
            );
          })}
        </div>
        <div className={styles.actions}>
          <button type="button" className={shared.secondaryButton} disabled={state.isLoading || !changed.length || invalidCadence} onClick={() => void saveCadence()}>
            Enregistrer les fréquences
          </button>
          {invalidCadence ? <span className={styles.muted}>Une fréquence est hors limites (au plus 10 080 minutes, soit 7 jours).</span> : null}
        </div>
      </details>
      <p className={styles.muted}>
        Un test réussi prouve la lecture, pas le droit de publier : les autorisations se donnent aussi dans les consoles Google
        Play et App Store Connect.
      </p>
    </article>
  );
}

export function StoreConfiguration({ status }: { status: StoreStatus; permissions: string[] }) {
  const query = useGetStoreIntegrationsQuery(undefined, { pollingInterval: 15000, skipPollingIfUnfocused: true });
  const features = [
    { label: "Imports automatiques", on: status.scheduled },
    { label: "Publication des réponses aux avis", on: status.features?.reviewReplies === true },
    { label: "Lecture des versions Google Play", on: status.features?.googleTemporaryEdits === true },
  ];
  return (
    <>
      {query.error ? (
        <p role="alert" className={styles.alert}>{getApiErrorMessage(query.error, "Connexions indisponibles.")}</p>
      ) : !query.data ? (
        <Skeleton height={240} radius="var(--radius-lg)" />
      ) : (
        <div className={styles.cards}>
          {query.data.map((item) => <Integration key={item.platform} item={item} status={status} refresh={query.refetch} />)}
        </div>
      )}
      <section className={styles.panel}>
        <h2>Fonctions activées sur le serveur</h2>
        <ul className={styles.checkList}>
          {features.map((feature) => (
            <li key={feature.label}>
              {feature.on ? <CheckCircle2 size={16} className={styles.ok} aria-hidden="true" /> : <BellOff size={16} className={styles.ko} aria-hidden="true" />}
              <span>{feature.label} : {feature.on ? "activée" : "désactivée ou non annoncée"}</span>
            </li>
          ))}
        </ul>
        <p className={styles.muted}>Ces réglages et les identifiants restent dans la configuration du backend : aucun secret n’est demandé ni affiché ici.</p>
      </section>
    </>
  );
}

/* ======================================================== Accès */

export function StoreAccess({ permissions }: { permissions: string[] }) {
  const [page, setPage] = useState(1);
  const query = useGetStoreResourceQuery({ resource: "access", page });
  const team = useAdminDirectory(true);
  const [editing, setEditing] = useState<{ userId: string; profile: string; permissions: string[] } | null>(null);
  const items = rowsOf(query.data);
  const profiles = (!Array.isArray(query.data) && query.data?.profiles) || {};

  return (
    <section className={styles.panel}>
      <div className={styles.panelHead}>
        <div>
          <h2>Accès de l’équipe</h2>
          <p className={styles.muted}>
            Le rôle général du compte ne change pas. Un administrateur sans profil ici garde la lecture seule ; un marketeur
            doit recevoir un profil pour voir cet espace. Le Super Admin a toujours tous les droits.
          </p>
        </div>
        <button type="button" className={shared.primaryButton} onClick={() => setEditing({ userId: "", profile: "reader", permissions: [] })}>
          <Plus size={16} aria-hidden="true" />
          Donner un accès
        </button>
      </div>
      {query.error ? (
        <p role="alert" className={styles.alert}>{getApiErrorMessage(query.error, "Liste des accès indisponible.")}</p>
      ) : !query.data ? (
        <Skeleton height={200} radius="var(--radius-md)" />
      ) : !items.length ? (
        <p className={styles.empty}>Aucun accès particulier : chacun garde les droits de son rôle.</p>
      ) : (
        <>
          <div className={shared.tableWrapper}>
            <table className={shared.table}>
              <thead>
                <tr>
                  <th>Membre</th>
                  <th>Profil</th>
                  <th>Peut</th>
                  <th>Modifié le</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((row) => {
                  const granted = Array.isArray(row.permissions) ? row.permissions.filter((p): p is string => typeof p === "string") : [];
                  const profile = str(row.profile);
                  return (
                    <tr key={str(row.userId)}>
                      <td>{team.name(row.userId)}</td>
                      <td>{!granted.length ? "Aucun accès" : STORE_PROFILE[profile]?.label ?? profile}</td>
                      <td title={granted.map((p) => PERMISSION_LABEL[p] ?? p).join("\n")}>
                        {granted.length ? `${granted.length} action${granted.length > 1 ? "s" : ""}` : "—"}
                        <span className={styles.cellSub}>{granted.slice(0, 2).map((p) => PERMISSION_LABEL[p] ?? p).join(", ")}{granted.length > 2 ? "…" : ""}</span>
                      </td>
                      <td>{formatDateTime(row.updatedAt) || "—"}</td>
                      <td>
                        <button type="button" className={shared.secondaryButton}
                          onClick={() => setEditing({ userId: str(row.userId), profile: granted.length ? profile : "revoke", permissions: granted.filter((p) => permissions.includes(p)) })}>
                          <Pencil size={14} aria-hidden="true" />
                          Modifier
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination total={totalOf(query.data)} page={page} limit={25} onPage={setPage} unit="membre" />
        </>
      )}
      {editing ? <AccessDialog initial={editing} profiles={profiles} permissions={permissions} team={team} onClose={() => setEditing(null)} /> : null}
    </section>
  );
}

function AccessDialog({ initial, profiles, permissions, team, onClose }: {
  initial: { userId: string; profile: string; permissions: string[] };
  profiles: Record<string, string[]>;
  permissions: string[];
  team: ReturnType<typeof useAdminDirectory>;
  onClose: () => void;
}) {
  const [userId, setUserId] = useState(initial.userId);
  const [profile, setProfile] = useState(initial.profile);
  const [custom, setCustom] = useState<string[]>(initial.permissions);
  const [action, state] = useStoreActionMutation();
  const included = profile === "custom" ? custom : profile === "revoke" ? [] : profiles[profile] ?? [];
  const choices = [...Object.keys(STORE_PROFILE).filter((id) => id !== "custom" && (profiles[id] || !Object.keys(profiles).length)), "custom", "revoke"];

  const save = async () => {
    if (!userId.trim()) return;
    const who = team.name(userId) || "ce membre";
    const confirmed = await confirmAction({
      title: profile === "revoke" ? `Retirer les accès Stores de ${who} ?` : `Appliquer le profil « ${STORE_PROFILE[profile]?.label ?? profile} » à ${who} ?`,
      message: "Le changement prend effet à sa prochaine action dans l’administration.",
      confirmLabel: "Appliquer",
      tone: profile === "revoke" ? "danger" : undefined,
    });
    if (!confirmed) return;
    try {
      await action({
        path: `access/${encodeURIComponent(userId.trim())}`,
        method: "PUT",
        body: { profile: profile === "revoke" ? "custom" : profile, ...(profile === "custom" ? { permissions: custom } : profile === "revoke" ? { permissions: [] } : {}) },
      }).unwrap();
      notify("Accès mis à jour.", "success");
      onClose();
    } catch (error) {
      notify(getApiErrorMessage(error, "Modification des accès refusée."), "error");
    }
  };

  return (
    <Dialog title={initial.userId ? `Accès de ${team.name(initial.userId)}` : "Donner un accès"} busy={state.isLoading} onClose={onClose}>
      <div className={styles.workflow}>
        {initial.userId ? null : team.available ? (
          <label className={styles.field}>
            <span>Membre de l’équipe</span>
            <select value={userId} onChange={(event) => setUserId(event.target.value)}>
              <option value="">Choisir…</option>
              {team.options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
            </select>
          </label>
        ) : (
          <label className={styles.field}>
            <span>Identifiant du compte</span>
            <input value={userId} onChange={(event) => setUserId(event.target.value)} placeholder="Identifiant administrateur" />
            <small>La liste des membres n’est pas disponible pour ce compte.</small>
          </label>
        )}
        <fieldset className={styles.options}>
          <legend>Profil</legend>
          {choices.map((id) => (
            <label key={id} className={`${styles.option} ${profile === id ? styles.optionActive : ""}`}>
              <input type="radio" name="profile" checked={profile === id} onChange={() => setProfile(id)} />
              <strong>{id === "revoke" ? "Aucun accès" : STORE_PROFILE[id]?.label ?? id}</strong>
              <small>{id === "revoke" ? "Retire tous les droits de cet espace." : STORE_PROFILE[id]?.description}</small>
            </label>
          ))}
        </fieldset>
        {profile === "custom" ? (
          <fieldset className={styles.options} style={{ display: "block" }}>
            <legend>Actions autorisées</legend>
            <div className={styles.permissionGrid}>
              {permissions.map((permission) => (
                <label key={permission} className={styles.checkbox}>
                  <input type="checkbox" checked={custom.includes(permission)}
                    onChange={(event) => setCustom(event.target.checked ? [...custom, permission] : custom.filter((p) => p !== permission))} />
                  {PERMISSION_LABEL[permission] ?? permission}
                </label>
              ))}
            </div>
            <p className={styles.muted}>Pour valider une campagne mobile : « Voir les campagnes » et « Approuver des campagnes ». L’auteur d’une campagne ne peut pas l’approuver lui-même.</p>
          </fieldset>
        ) : included.length ? (
          <p className={styles.muted}>Ce profil permet : {included.map((p) => (PERMISSION_LABEL[p] ?? p).toLowerCase()).join(", ")}.</p>
        ) : null}
        <div className={styles.actions}>
          <button type="button" className={shared.secondaryButton} onClick={onClose} disabled={state.isLoading}>Annuler</button>
          <button type="button" className={profile === "revoke" ? shared.dangerButton : shared.primaryButton} disabled={state.isLoading || !userId.trim()} onClick={() => void save()}>
            {state.isLoading ? "Enregistrement…" : "Appliquer"}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/* ======================================================== Journal */

export function StoreAudit({ permissions }: { permissions: string[] }) {
  const [page, setPage] = useState(1);
  const query = useGetStoreResourceQuery({ resource: "audit-logs", page });
  const team = useAdminDirectory(permissions.includes("store.access.manage"));
  const items = rowsOf(query.data);
  const subject = (value: unknown) => {
    const id = str(value);
    return STORE_PLATFORM_LABEL[id] ?? team.known(id) ?? (id.length > 12 ? `${id.slice(0, 8)}…` : id);
  };
  return (
    <section className={styles.panel}>
      <div>
        <h2>Journal des actions</h2>
        <p className={styles.muted}>Chaque modification faite dans cet espace, la plus récente en premier.</p>
      </div>
      {query.error ? (
        <p role="alert" className={styles.alert}>{getApiErrorMessage(query.error, "Journal indisponible.")}</p>
      ) : !query.data ? (
        <Skeleton height={260} radius="var(--radius-md)" />
      ) : !items.length ? (
        <p className={styles.empty}>Aucune action enregistrée.</p>
      ) : (
        <>
          <div className={shared.tableWrapper}>
            <table className={shared.table}>
              <thead>
                <tr>
                  <th>Quand</th>
                  <th>Qui</th>
                  <th>Action</th>
                  <th>Sur</th>
                  <th>Détail</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr key={str(row.id)}>
                    <td>{formatDateTime(row.createdAt) || "—"}</td>
                    <td>{row.actorId ? team.name(row.actorId) : "Système"}</td>
                    <td>{auditLabel(str(row.action))}</td>
                    <td>{subject(row.subjectId)}</td>
                    <td>
                      {row.details && Object.keys(row.details as object).length ? (
                        <details className={styles.technical}>
                          <summary>Voir</summary>
                          <pre>{JSON.stringify(row.details, null, 2)}</pre>
                        </details>
                      ) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination total={totalOf(query.data)} page={page} limit={25} onPage={setPage} unit="action" />
        </>
      )}
    </section>
  );
}

/* ======================================================== Alertes */

const SEVERITY_TONE: Record<string, LabelTone> = { critical: "critical", warning: "warning", info: "neutral" };

export function StoreAlerts({ permissions }: { permissions: string[] }) {
  const can = (permission: string) => permissions.includes(permission);
  const current = useGetStoreAlertsQuery(undefined, { pollingInterval: 30000, skipPollingIfUnfocused: true });
  const [eventsPage, setEventsPage] = useState(1);
  const events = useGetStoreResourceQuery({ resource: "alerts/events", page: eventsPage });
  const rules = useGetStoreResourceQuery({ resource: "alerts/rules" }, { skip: !can("store.alerts.manage") });
  const team = useAdminDirectory(can("store.access.manage"));
  const [action, state] = useStoreActionMutation();
  const [creating, setCreating] = useState(false);
  const emailConfigured = !Array.isArray(events.data) && (events.data as { emailConfigured?: boolean } | undefined)?.emailConfigured;

  const acknowledge = async (id: string) => {
    try {
      await action({ path: `alerts/events/${id}/acknowledge` }).unwrap();
      notify("Alerte marquée comme vue.", "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "Impossible de marquer l’alerte."), "error");
    }
  };
  const toggleRule = async (row: Row) => {
    if (row.enabled) {
      const confirmed = await confirmAction({ title: `Désactiver la règle « ${str(row.name)} » ?`, message: "Plus personne ne sera prévenu par cette règle.", confirmLabel: "Désactiver", tone: "danger" });
      if (!confirmed) return;
    }
    try {
      await action({ path: `alerts/rules/${str(row.id)}`, method: "PATCH", body: { enabled: !row.enabled } }).unwrap();
      notify(row.enabled ? "Règle désactivée." : "Règle activée.", "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "Modification refusée."), "error");
    }
  };

  const active = current.data?.items ?? [];
  const history = rowsOf(events.data);
  return (
    <>
      <section className={styles.panel}>
        <h2>Problèmes en cours</h2>
        {current.error ? (
          <p role="alert" className={styles.alert}>{getApiErrorMessage(current.error, "Diagnostics indisponibles.")}</p>
        ) : !current.data ? (
          <Skeleton height={80} radius="var(--radius-md)" />
        ) : !active.length ? (
          <p className={styles.info}><CheckCircle2 size={16} className={styles.ok} aria-hidden="true" /> Aucun problème en cours.</p>
        ) : (
          <ul className={styles.sourceList}>
            {active.map((alert) => (
              <li key={alert.id}>
                <div>
                  <strong>{STORE_TASK_LABEL[alert.task] ?? alert.task}</strong>
                  <span className={styles.cellSub}>{STORE_PLATFORM_LABEL[alert.platform]}</span>
                </div>
                <p>{storeIssueMessage(alert.code)}</p>
                <StatusBadge tone={SEVERITY_TONE[alertSeverity(alert.severity)] ?? "neutral"}>{ALERT_SEVERITY_LABEL[alertSeverity(alert.severity)] ?? alert.severity}</StatusBadge>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.panel}>
        <div>
          <h2>Alertes envoyées à l’équipe</h2>
          <p className={styles.muted}>
            Les notifications déclenchées par les règles ci-dessous.
            {emailConfigured === false ? " L’envoi par e-mail n’est pas configuré sur le serveur : les alertes restent visibles ici." : ""}
          </p>
        </div>
        {events.error ? (
          <p role="alert" className={styles.alert}>{getApiErrorMessage(events.error, "Alertes indisponibles.")}</p>
        ) : !events.data ? (
          <Skeleton height={160} radius="var(--radius-md)" />
        ) : !history.length ? (
          <p className={styles.empty}>Aucune alerte envoyée pour le moment.</p>
        ) : (
          <>
            <ul className={styles.sourceList}>
              {history.map((row) => (
                <li key={str(row.id)}>
                  <div>
                    <StatusBadge tone={SEVERITY_TONE[str(row.severity)] ?? "neutral"}>{ALERT_SEVERITY_LABEL[str(row.severity)] ?? str(row.severity)}</StatusBadge>
                    <span className={styles.cellSub}>{STORE_PLATFORM_LABEL[str(row.platform)] ?? ""} · {formatDateTime(row.createdAt)}</span>
                  </div>
                  <p>{str(row.message) || storeIssueMessage(str(row.code))}</p>
                  <div className={styles.sourceActions}>
                    {row.acknowledgedAt ? (
                      <span className={styles.muted}>Vue{row.acknowledgedBy ? ` par ${team.name(row.acknowledgedBy)}` : ""} le {formatDateTime(row.acknowledgedAt)}</span>
                    ) : (
                      <button type="button" className={shared.secondaryButton} disabled={state.isLoading} onClick={() => void acknowledge(str(row.id))}>
                        <Eye size={14} aria-hidden="true" />
                        Marquer comme vue
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <Pagination total={totalOf(events.data)} page={eventsPage} limit={25} onPage={setEventsPage} unit="alerte" />
          </>
        )}
      </section>

      {can("store.alerts.manage") ? (
        <section className={styles.panel}>
          <div className={styles.panelHead}>
            <div>
              <h2>Règles d’alerte</h2>
              <p className={styles.muted}>Quand prévenir l’équipe, et qui prévenir.</p>
            </div>
            <button type="button" className={shared.primaryButton} onClick={() => setCreating(true)}>
              <Plus size={16} aria-hidden="true" />
              Nouvelle règle
            </button>
          </div>
          {rules.error ? (
            <p role="alert" className={styles.alert}>{getApiErrorMessage(rules.error, "Règles indisponibles.")}</p>
          ) : !rules.data ? (
            <Skeleton height={120} radius="var(--radius-md)" />
          ) : !rowsOf(rules.data).length ? (
            <p className={styles.empty}>Aucune règle : personne n’est prévenu automatiquement.</p>
          ) : (
            <div className={shared.tableWrapper}>
              <table className={shared.table}>
                <thead>
                  <tr>
                    <th>Règle</th>
                    <th>Quand</th>
                    <th>Store</th>
                    <th>Prévenir</th>
                    <th>État</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rowsOf(rules.data).map((row) => {
                    const type = ALERT_TYPES[str(row.type)];
                    const recipients = Array.isArray(row.recipients) ? row.recipients : [];
                    const threshold = row.threshold == null ? "" : ` · seuil ${str(row.threshold)}${type?.percent ? " %" : ""}`;
                    return (
                      <tr key={str(row.id)}>
                        <td>
                          <strong>{str(row.name)}</strong>
                          <span className={styles.cellSub}>{ALERT_SEVERITY_LABEL[str(row.severity)] ?? str(row.severity)}</span>
                        </td>
                        <td>
                          {type?.label ?? str(row.type)}
                          <span className={styles.cellSub}>{row.metric ? metricLabel(str(row.metric)) : ""}{threshold}</span>
                        </td>
                        <td>{STORE_PLATFORM_LABEL[str(row.platform)] ?? "Tous"}</td>
                        <td>
                          {recipients.length ? recipients.map((id) => team.name(id)).join(", ") : "Personne"}
                          {row.email ? <span className={styles.cellSub}>aussi par e-mail</span> : null}
                        </td>
                        <td><StatusBadge tone={row.enabled ? "good" : "neutral"}>{row.enabled ? "Active" : "Désactivée"}</StatusBadge></td>
                        <td>
                          <button type="button" className={shared.secondaryButton} disabled={state.isLoading} onClick={() => void toggleRule(row)}>
                            {row.enabled ? "Désactiver" : "Activer"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {creating ? <RuleDialog team={team} onClose={() => setCreating(false)} /> : null}
        </section>
      ) : null}
    </>
  );
}

function RuleDialog({ team, onClose }: { team: ReturnType<typeof useAdminDirectory>; onClose: () => void }) {
  const catalog = useGetStoreMetricCatalogQuery();
  const [action, state] = useStoreActionMutation();
  const [rule, setRule] = useState({ name: "", type: "sync_failed", platform: "", metric: "", threshold: "", severity: "warning" });
  const [recipients, setRecipients] = useState<string[]>([]);
  const [manualRecipients, setManualRecipients] = useState("");
  const [email, setEmail] = useState(false);
  const [windowMinutes, setWindowMinutes] = useState(60);
  const [confirmationMinutes, setConfirmationMinutes] = useState(5);
  const type = ALERT_TYPES[rule.type];
  const problem = alertRuleProblem(rule);
  const set = (key: keyof typeof rule) => (value: string) => setRule((previous) => ({ ...previous, [key]: value }));
  const list = team.available ? recipients : manualRecipients.split(",").map((value) => value.trim()).filter(Boolean);

  const save = async () => {
    if (problem) return;
    try {
      await action({
        path: "alerts/rules",
        body: {
          name: rule.name.trim(),
          type: rule.type,
          ...(rule.platform ? { platform: rule.platform } : {}),
          ...(type?.metric && rule.metric ? { metric: rule.metric } : {}),
          ...(rule.threshold.trim() !== "" ? { threshold: Number(rule.threshold.replace(",", ".")) } : {}),
          severity: rule.severity,
          enabled: true,
          recipients: list,
          email,
          ...(type?.mobile ? { windowMinutes, confirmationMinutes } : {}),
        },
      }).unwrap();
      notify("Règle créée.", "success");
      onClose();
    } catch (error) {
      notify(getApiErrorMessage(error, "Règle refusée."), "error");
    }
  };

  return (
    <Dialog title="Nouvelle règle d’alerte" busy={state.isLoading} onClose={onClose}>
      <div className={styles.workflow}>
        <label className={styles.field}>
          <span>Nom de la règle</span>
          <input value={rule.name} maxLength={100} placeholder="Ex. : Avis à 1 étoile" onChange={(event) => set("name")(event.target.value)} />
        </label>
        <label className={styles.field}>
          <span>Prévenir quand…</span>
          <select value={rule.type} onChange={(event) => setRule((previous) => ({ ...previous, type: event.target.value, threshold: "", metric: "" }))}>
            {Object.entries(ALERT_TYPES).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
          </select>
        </label>
        <div className={styles.formGrid}>
          {type?.metric ? (
            <label className={styles.field}>
              <span>Indicateur</span>
              <select value={rule.metric} onChange={(event) => set("metric")(event.target.value)}>
                <option value="">Choisir…</option>
                {(catalog.data ?? [])
                  .filter((metric) => !rule.platform || metric.id.startsWith(rule.platform + "."))
                  .map((metric) => <option key={metric.id} value={metric.id}>{metricLabel(metric.id) || metricName(metric.id)}</option>)}
              </select>
            </label>
          ) : null}
          {type?.threshold ? (
            <label className={styles.field}>
              <span>{type.threshold}</span>
              <input inputMode="decimal" value={rule.threshold} onChange={(event) => set("threshold")(event.target.value)} />
            </label>
          ) : null}
          <label className={styles.field}>
            <span>Store</span>
            <select value={rule.platform} disabled={rule.type === "mobile_registration_drop_percent"} onChange={(event) => set("platform")(event.target.value)}>
              <option value="">Tous</option>
              <option value="google">Google Play</option>
              <option value="apple">App Store</option>
            </select>
          </label>
          <label className={styles.field}>
            <span>Importance</span>
            <select value={rule.severity} onChange={(event) => set("severity")(event.target.value)}>
              {Object.entries(ALERT_SEVERITY_LABEL).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
          </label>
          {type?.mobile ? (
            <>
              <label className={styles.field}>
                <span>Période observée (minutes)</span>
                <input type="number" min={5} max={10080} value={windowMinutes} onChange={(event) => setWindowMinutes(Number(event.target.value))} />
              </label>
              <label className={styles.field}>
                <span>Attendre avant de prévenir (minutes)</span>
                <input type="number" min={0} max={1440} value={confirmationMinutes} onChange={(event) => setConfirmationMinutes(Number(event.target.value))} />
                <small>Évite d’alerter pour un pic passager.</small>
              </label>
            </>
          ) : null}
        </div>
        {team.available ? (
          <fieldset className={styles.options} style={{ display: "block" }}>
            <legend>Qui prévenir</legend>
            <div className={styles.permissionGrid}>
              {team.options.map((option) => (
                <label key={option.id} className={styles.checkbox}>
                  <input type="checkbox" checked={recipients.includes(option.id)}
                    onChange={(event) => setRecipients(event.target.checked ? [...recipients, option.id] : recipients.filter((id) => id !== option.id))} />
                  {option.name}
                </label>
              ))}
            </div>
            <small className={styles.muted}>Chaque personne doit avoir le droit de voir les alertes Stores.</small>
          </fieldset>
        ) : (
          <label className={styles.field}>
            <span>Identifiants des personnes à prévenir</span>
            <input value={manualRecipients} placeholder="Séparés par des virgules" onChange={(event) => setManualRecipients(event.target.value)} />
          </label>
        )}
        <label className={styles.checkbox}>
          <input type="checkbox" checked={email} onChange={(event) => setEmail(event.target.checked)} />
          Prévenir aussi par e-mail (si l’envoi d’e-mails est configuré sur le serveur)
        </label>
        {problem ? <p className={styles.warning}>{problem}</p> : null}
        <div className={styles.actions}>
          <button type="button" className={shared.secondaryButton} onClick={onClose} disabled={state.isLoading}>Annuler</button>
          <button type="button" className={shared.primaryButton} disabled={state.isLoading || !!problem} onClick={() => void save()}>
            {state.isLoading ? "Enregistrement…" : "Créer la règle"}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
