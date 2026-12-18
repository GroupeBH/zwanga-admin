"use client";

import Link from "next/link";
import { useState, type KeyboardEvent, type ReactNode } from "react";
import {
  Activity,
  ArrowLeft,
  Ban,
  CalendarDays,
  Check,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleX,
  Clock,
  Coins,
  Copy,
  Database,
  LayoutDashboard,
  Mail,
  Phone,
  RotateCcw,
  ShieldCheck,
  UserRound,
  Users,
} from "lucide-react";

import {
  useActivateUserMutation,
  useDeactivateUserMutation,
  useGetUserDetailsQuery,
  type UserHistoryKind,
} from "@/lib/features/users/usersApi";
import { useGetUserFinancialSummaryQuery } from "@/lib/features/users/userFinancialApi";
import { DRIVER_CATEGORY_LABEL, type User } from "@/lib/features/admin/types";
import { formatTokens } from "@/lib/features/finance/format";
import {
  GENDER_LABEL,
  USER_ROLE_LABEL,
  USER_STATUS_LABEL,
  USER_STATUS_TONE,
  accountJourney,
  formatAmount,
  formatDate,
  formatRelative,
  fullName,
  initials,
  labelOf,
  type StepState,
  type Tone,
} from "@/lib/features/users/userLabels";
import { useUrlState } from "@/lib/utils/useUrlState";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { confirmAction, notify } from "@/app/components/ui/Feedback";

import shared from "../styles/page.module.css";
import styles from "./UserDetails.module.css";
import UserActivity, { ToneBadge, isActivityView } from "./UserActivity";
import UserFinancialActions from "./UserFinancialActions";
import UserKycDecision from "./UserKycDecision";
import UserPhoneVerification from "./UserPhoneVerification";
import UserReferrals from "./UserReferrals";
import UserDriverCard from "./UserDriverCard";

/* Une rubrique par sujet : un administrateur non technique trouve ce qu'il
   cherche sans faire défiler dix blocs. L'onglet actif vit dans l'URL
   (?onglet=…) pour que le rechargement et un lien partagé l'ouvrent. */
const TABS = [
  { id: "apercu", label: "Vue d’ensemble", icon: LayoutDashboard },
  { id: "verifications", label: "Vérifications", icon: ShieldCheck },
  { id: "jetons", label: "Jetons", icon: Coins },
  { id: "parrainage", label: "Parrainage", icon: Users },
  { id: "carte", label: "Carte professionnelle", icon: UserRound },
  { id: "activite", label: "Activité", icon: Activity },
  { id: "technique", label: "Données techniques", icon: Database },
] as const;

type TabId = (typeof TABS)[number]["id"];

const isTab = (value: string): value is TabId => TABS.some((tab) => tab.id === value);

const STAFF_ROLES = new Set<User["role"]>(["admin", "super_admin", "marketer", "marketing_manager"]);

export default function UserDetailsPage({ userId }: { userId: string }) {
  const [rawTab, setRawTab] = useUrlState<string>("onglet", "apercu");
  const tab: TabId = isTab(rawTab) ? rawTab : "apercu";
  const [rawView, setRawView] = useUrlState<string>("historique", "trips");
  const view: UserHistoryKind = isActivityView(rawView) ? rawView : "trips";
  // Un onglet déjà ouvert reste monté (caché) : un formulaire commencé n'est
  // pas perdu en passant d'une rubrique à l'autre.
  const [visited, setVisited] = useState<TabId[]>([]);

  const { currentData: data, isFetching, error, refetch } = useGetUserDetailsQuery(userId, {
    skip: !userId,
  });
  const summary = useGetUserFinancialSummaryQuery(userId, { skip: !userId });
  const [deactivateUser, { isLoading: isDeactivating }] = useDeactivateUserMutation();
  const [activateUser, { isLoading: isActivating }] = useActivateUserMutation();

  const openTab = (next: TabId) => {
    setVisited((previous) => (previous.includes(tab) ? previous : [...previous, tab]));
    setRawTab(next);
  };

  if (isFetching && !data) {
    return (
      <div className={shared.page}>
        <BackLink />
        <section className={shared.section} role="status">
          Chargement de la fiche…
        </section>
      </div>
    );
  }

  if (error || !data?.user || !data.stats) {
    return (
      <div className={shared.page}>
        <BackLink />
        <section className={shared.section} role="alert">
          <h2>Fiche indisponible</h2>
          <p className={shared.mutedText}>
            {error
              ? getApiErrorMessage(error, "Impossible de charger cette fiche pour le moment.")
              : "Cet utilisateur est introuvable. Il a peut-être été supprimé."}
          </p>
          <div className={shared.rowActions}>
            {error ? (
              <button type="button" className={shared.primaryButton} onClick={() => refetch()}>
                Réessayer
              </button>
            ) : null}
            <Link href="/users" className={shared.secondaryButton}>
              Retour à la liste
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const { user, stats } = data;
  const kycDocuments = data.kycDocuments ?? [];
  const journey = accountJourney(user, kycDocuments[0] ?? null);
  const name = fullName(user);
  const blocked = user.status === "suspended" || user.status === "inactive";
  const wallet = summary.data?.wallet;

  const toggleAccess = async () => {
    if (blocked) {
      const confirmed = await confirmAction({
        title: "Réactiver ce compte ?",
        message: `${name} pourra de nouveau se connecter à l’application.`,
        confirmLabel: "Réactiver le compte",
        tone: "default",
      });
      if (!confirmed) return;
      try {
        await activateUser(user.id).unwrap();
        notify("Compte réactivé.", "success");
      } catch (cause) {
        notify(getApiErrorMessage(cause, "Impossible de réactiver ce compte."), "error");
      }
      return;
    }
    const confirmed = await confirmAction({
      title: "Désactiver ce compte ?",
      message: `${name} ne pourra plus se connecter tant que le compte n’est pas réactivé. Vous pourrez le réactiver à tout moment depuis cette fiche.`,
      confirmLabel: "Désactiver le compte",
      tone: "danger",
    });
    if (!confirmed) return;
    try {
      await deactivateUser(user.id).unwrap();
      notify("Compte désactivé.", "success");
    } catch (cause) {
      notify(getApiErrorMessage(cause, "Impossible de désactiver ce compte."), "error");
    }
  };

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = TABS.findIndex((item) => item.id === tab);
    const moves: Record<string, number> = {
      ArrowRight: (index + 1) % TABS.length,
      ArrowLeft: (index - 1 + TABS.length) % TABS.length,
      Home: 0,
      End: TABS.length - 1,
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    const next = TABS[moves[event.key]].id;
    openTab(next);
    document.getElementById(`user-tab-${next}`)?.focus();
  };

  const panel = (id: TabId, content: ReactNode) =>
    tab === id || visited.includes(id) ? (
      <div
        key={id}
        id={`user-panel-${id}`}
        role="tabpanel"
        aria-labelledby={`user-tab-${id}`}
        hidden={tab !== id}
        className={styles.panel}
      >
        {content}
      </div>
    ) : null;

  const showActivity = (next: UserHistoryKind) => {
    setRawView(next);
    openTab("activite");
  };

  return (
    <div className={shared.page}>
      <BackLink />

      <section className={`${shared.section} ${styles.hero}`} aria-labelledby="user-name">
        <div className={styles.identity}>
          <Avatar user={user} />
          <div className={styles.identityBody}>
            <h1 id="user-name" className={styles.name}>
              {name}
            </h1>
            <div className={styles.tags}>
              <ToneBadge tone={USER_STATUS_TONE[user.status] ?? "neutral"}>
                {labelOf(USER_STATUS_LABEL, user.status)}
              </ToneBadge>
              {STAFF_ROLES.has(user.role) ? (
                <ToneBadge tone="neutral">{labelOf(USER_ROLE_LABEL, user.role)}</ToneBadge>
              ) : (
                <ToneBadge tone={journey.profile.tone}>{journey.profile.title}</ToneBadge>
              )}
              {user.driverCategory ? (
                <ToneBadge tone="neutral">
                  {DRIVER_CATEGORY_LABEL[user.driverCategory] ?? user.driverCategory}
                </ToneBadge>
              ) : null}
            </div>
            <ul className={styles.contact}>
              <li>
                <Phone size={15} aria-hidden="true" />
                <strong>{user.phone || "Pas de téléphone"}</strong>
                {user.phone ? <Verified ok={user.isPhoneVerified} /> : null}
              </li>
              <li>
                <Mail size={15} aria-hidden="true" />
                <strong>{user.email || "Pas d’email"}</strong>
                {user.email ? <Verified ok={user.isEmailVerified} /> : null}
              </li>
              <li>
                <CalendarDays size={15} aria-hidden="true" />
                Inscrit le {formatDate(user.createdAt, false)}
              </li>
              <li>
                <Clock size={15} aria-hidden="true" />
                {user.lastLoginAt
                  ? `Dernière connexion ${formatRelative(user.lastLoginAt)}`
                  : "Aucune connexion enregistrée"}
              </li>
            </ul>
          </div>
        </div>
        <div className={styles.heroActions}>
          {blocked ? (
            <button
              type="button"
              className={shared.primaryButton}
              onClick={toggleAccess}
              disabled={isActivating}
            >
              <RotateCcw size={16} aria-hidden="true" />
              {isActivating ? "Réactivation…" : "Réactiver le compte"}
            </button>
          ) : (
            <button
              type="button"
              className={shared.dangerButton}
              onClick={toggleAccess}
              disabled={isDeactivating}
            >
              <Ban size={16} aria-hidden="true" />
              {isDeactivating ? "Désactivation…" : "Désactiver le compte"}
            </button>
          )}
          <p className={styles.heroHint}>
            {blocked
              ? "Rend l’accès à l’application."
              : "Bloque la connexion de la personne. Réversible à tout moment."}
          </p>
        </div>
      </section>

      {blocked ? (
        <div className={`${styles.banner} ${styles.bannerDanger}`} role="note">
          <Ban size={18} aria-hidden="true" />
          <p>
            Ce compte est {user.status === "suspended" ? "suspendu" : "désactivé"} : la personne
            ne peut plus se connecter. Utilisez « Réactiver le compte » pour lui rendre l’accès.
          </p>
        </div>
      ) : null}

      <div role="tablist" aria-label="Rubriques de la fiche utilisateur" className={styles.tabs}>
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            id={`user-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={`user-panel-${id}`}
            tabIndex={tab === id ? 0 : -1}
            className={styles.tab}
            onClick={() => openTab(id)}
            onKeyDown={onTabKeyDown}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
            {id === "verifications" && journey.pendingActions > 0 ? (
              <span className={styles.tabCount} title="Décisions en attente">
                {journey.pendingActions}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {panel(
        "apercu",
        <div className={styles.overview}>
          <section className={shared.section} aria-labelledby="user-journey-title">
            <div>
              <h2 id="user-journey-title">Où en est ce compte ?</h2>
              <p className={styles.sectionIntro}>
                Les étapes encadrées en orange attendent une décision de votre part.
              </p>
            </div>
            <div className={styles.profileCard}>
              <ProfileIcon tone={journey.profile.tone} />
              <div>
                <strong>{journey.profile.title}</strong>
                <p>{journey.profile.detail}</p>
              </div>
            </div>
            <ol className={styles.steps}>
              {journey.steps.map((step) => (
                <li
                  key={step.id}
                  className={step.state === "todo" ? `${styles.step} ${styles.stepTodo}` : styles.step}
                >
                  <StepIcon state={step.state} />
                  <div>
                    <strong>{step.title}</strong>
                    <p>{step.detail}</p>
                  </div>
                  {step.action ? (
                    <button
                      type="button"
                      className={step.state === "todo" ? shared.primaryButton : shared.secondaryButton}
                      onClick={() => openTab("verifications")}
                    >
                      {step.action}
                    </button>
                  ) : null}
                </li>
              ))}
            </ol>
          </section>

          <section className={shared.section} aria-labelledby="user-info-title">
            <h2 id="user-info-title">Informations personnelles</h2>
            <PersonalInfo user={user} />
          </section>

          <section className={`${shared.section} ${styles.overviewWide}`} aria-labelledby="user-figures-title">
            <div>
              <h2 id="user-figures-title">Activité en chiffres</h2>
              <p className={styles.sectionIntro}>Cliquez sur un chiffre pour voir le détail.</p>
            </div>
            <div className={styles.metrics}>
              <Metric label="Trajets publiés" value={stats.trips} hint="comme conducteur" onClick={() => showActivity("trips")} />
              <Metric
                label="Réservations faites"
                value={stats.bookingsAsPassenger}
                hint="comme passager"
                onClick={() => showActivity("bookings-passenger")}
              />
              <Metric
                label="Réservations reçues"
                value={stats.bookingsAsDriver}
                hint="sur ses trajets"
                onClick={() => showActivity("bookings-driver")}
              />
              <Metric
                label="Demandes de trajet"
                value={stats.tripRequests ?? 0}
                hint="trajets recherchés"
                onClick={() => showActivity("requests")}
              />
              <Metric
                label="Paiements"
                value={stats.payments}
                hint={`dont ${formatAmount(stats.succeededPaymentsAmount)} réussis`}
                onClick={() => showActivity("payments")}
              />
              <Metric
                label="Solde de jetons"
                value={wallet ? formatTokens(wallet.balance) : summary.isLoading ? "…" : "—"}
                hint="voir le portefeuille"
                onClick={() => openTab("jetons")}
              />
            </div>
          </section>
        </div>
      )}

      {panel(
        "verifications",
        <>
          <UserPhoneVerification key={`${user.id}:${user.phone ?? ""}`} user={user} />
          <UserKycDecision userId={user.id} userName={name} documents={kycDocuments} />
        </>
      )}

      {panel("jetons", <UserFinancialActions user={user} view="wallet" />)}
      {panel("carte", user.role === "driver" ? <UserDriverCard userId={user.id} name={name} /> : <section className={shared.section}><p>Cette carte est réservée aux chauffeurs. Les cartes des agents se préparent dans « Agents de terrain ».</p></section>)}

      {panel(
        "parrainage",
        <>
          <UserFinancialActions user={user} view="referral" />
          <UserReferrals userId={user.id} />
        </>
      )}

      {panel(
        "activite",
        <UserActivity userId={user.id} stats={stats} view={view} onViewChange={setRawView} />
      )}

      {panel(
        "technique",
        <section className={shared.section} aria-labelledby="user-technical-title">
          <div>
            <h2 id="user-technical-title">Données techniques</h2>
            <p className={styles.sectionIntro}>
              Toutes les données enregistrées sur le compte, telles quelles. Utile pour l’équipe
              technique ou un signalement au support. Le mot de passe et les jetons de session ne
              sont jamais affichés.
            </p>
          </div>
          <AttributeTable record={user} />
        </section>
      )}
    </div>
  );
}

function BackLink() {
  return (
    <Link href="/users" className={styles.back}>
      <ArrowLeft size={16} aria-hidden="true" />
      Tous les utilisateurs
    </Link>
  );
}

function Avatar({ user }: { user: User }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className={styles.avatar} aria-hidden="true">
      {user.profilePicture && !broken ? (
        // Photo hébergée par l'application mobile : domaine variable, pas d'optimisation Next.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={user.profilePicture} alt="" onError={() => setBroken(true)} />
      ) : (
        initials(user)
      )}
    </div>
  );
}

function Verified({ ok }: { ok: boolean }) {
  return ok ? (
    <span className={styles.ok}>
      <CircleCheck size={13} aria-hidden="true" />
      vérifié
    </span>
  ) : (
    <span className={styles.notOk}>
      <CircleAlert size={13} aria-hidden="true" />
      non vérifié
    </span>
  );
}

const STEP_ICON: Record<StepState, { icon: typeof CircleCheck; className: string; label: string }> = {
  done: { icon: CircleCheck, className: styles.done, label: "Fait" },
  todo: { icon: CircleAlert, className: styles.todo, label: "À traiter" },
  waiting: { icon: CircleDashed, className: styles.waiting, label: "En attente de la personne" },
  blocked: { icon: CircleX, className: styles.blocked, label: "Bloqué" },
};

function StepIcon({ state }: { state: StepState }) {
  const { icon: Icon, className, label } = STEP_ICON[state];
  return (
    <span className={`${styles.stepIcon} ${className}`} title={label}>
      <Icon size={22} aria-label={label} />
    </span>
  );
}

function ProfileIcon({ tone }: { tone: Tone }) {
  if (tone === "success") return <CircleCheck size={22} className={styles.done} aria-hidden="true" />;
  if (tone === "warning") return <CircleAlert size={22} className={styles.todo} aria-hidden="true" />;
  return <UserRound size={22} className={styles.waiting} aria-hidden="true" />;
}

function Metric({
  label,
  value,
  hint,
  onClick,
}: {
  label: string;
  value: string | number;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className={styles.metric} onClick={onClick}>
      <span className={styles.metricLabel}>{label}</span>
      <strong className={styles.metricValue}>{value}</strong>
      <span className={styles.metricHint}>{hint} →</span>
    </button>
  );
}

function PersonalInfo({ user }: { user: User }) {
  const declaresDriving = user.isDriver || user.role === "driver";
  const lastLogin = formatRelative(user.lastLoginAt);
  return (
    <dl className={styles.infoList}>
      <dt>Nom complet</dt>
      <dd>{fullName(user)}</dd>

      <dt>Genre</dt>
      <dd>{user.gender ? labelOf(GENDER_LABEL, user.gender.toLowerCase()) : "Non renseigné"}</dd>

      <dt>Téléphone</dt>
      <dd>
        {user.phone || "Non renseigné"}
        {user.phone ? <Verified ok={user.isPhoneVerified} /> : null}
      </dd>

      <dt>Email</dt>
      <dd>
        {user.email || "Non renseigné"}
        {user.email ? <Verified ok={user.isEmailVerified} /> : null}
      </dd>

      <dt>Type de compte</dt>
      <dd>{labelOf(USER_ROLE_LABEL, user.role)}</dd>

      {declaresDriving ? (
        <>
          <dt>Activité déclarée</dt>
          <dd title="Déclarée par le conducteur, non certifiée">
            {user.driverCategory
              ? DRIVER_CATEGORY_LABEL[user.driverCategory] ?? user.driverCategory
              : "Non déclarée"}
          </dd>
        </>
      ) : null}

      <dt>Inscrit le</dt>
      <dd>{formatDate(user.createdAt)}</dd>

      <dt>Dernière connexion</dt>
      <dd>{lastLogin ? `${lastLogin} (${formatDate(user.lastLoginAt)})` : "Aucune connexion enregistrée"}</dd>

      {user.driverOnboardingRequestedAt ? (
        <>
          <dt>Inscription conducteur</dt>
          <dd>{formatDate(user.driverOnboardingRequestedAt)}</dd>
        </>
      ) : null}

      {user.driverActivatedAt ? (
        <>
          <dt>Conducteur activé le</dt>
          <dd>{formatDate(user.driverActivatedAt)}</dd>
        </>
      ) : null}

      {user.passwordChangeRequired ? (
        <>
          <dt>Mot de passe</dt>
          <dd>
            <ToneBadge tone="warning">À changer à la prochaine connexion</ToneBadge>
          </dd>
        </>
      ) : null}

      <dt>Identifiant</dt>
      <dd>
        <span className={styles.mono}>{user.id}</span>
        <CopyButton value={user.id} />
      </dd>
    </dl>
  );
}

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      notify("Copie impossible : sélectionnez le texte et copiez-le à la main.", "error");
    }
  };
  return (
    <button type="button" className={styles.iconButton} onClick={copy}>
      {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
      {copied ? "Copié" : "Copier"}
    </button>
  );
}

/* --- Données techniques : la table brute, gardée pour le support avancé. --- */

const ATTRIBUTE_LABELS: Record<string, string> = {
  id: "Identifiant",
  email: "Email",
  phone: "Téléphone",
  firstName: "Prénom",
  lastName: "Nom",
  gender: "Genre",
  profilePicture: "Photo de profil",
  hasPublishedTrip: "A déjà publié un trajet",
  role: "Rôle",
  status: "Statut",
  isEmailVerified: "Email vérifié",
  isPhoneVerified: "Téléphone vérifié",
  passwordChangeRequired: "Doit changer son mot de passe",
  isActive: "Compte actif",
  isDriver: "S’est déclaré conducteur",
  driverCategory: "Activité déclarée",
  driverOnboardingRequestedAt: "Demande conducteur",
  driverActivatedAt: "Activation conducteur",
  hasApprovedKyc: "KYC approuvé",
  hasActiveVehicle: "Véhicule actif",
  activeVehicleType: "Type du véhicule actif",
  isQualifiedDriver: "Conducteur opérationnel",
  lastLoginAt: "Dernière connexion",
  createdAt: "Créé le",
  updatedAt: "Mis à jour le",
};

const HIDDEN_ATTRIBUTE_KEYS = new Set([
  "user",
  "driver",
  "passenger",
  "trip",
  "bookings",
  "vehicle",
  "paymentTransaction",
  "driverOffers",
  "selectedDriver",
  "selectedVehicle",
  "password",
  "accessToken",
  "refreshToken",
  "fcmToken",
  "googleId",
  "appleId",
]);

const formatAttributeValue = (value: unknown): string => {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Oui" : "Non";
  if (Array.isArray(value) && value.every((item) => ["string", "number"].includes(typeof item))) {
    return value.length > 0 ? value.join(", ") : "—";
  }
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return "—";
    }
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) return formatDate(value);
  return String(value);
};

function AttributeTable({ record }: { record: object }) {
  const entries = Object.entries(record as Record<string, unknown>).filter(
    ([key]) => !HIDDEN_ATTRIBUTE_KEYS.has(key)
  );
  return (
    <div className={shared.tableWrapper}>
      <table className={shared.table} style={{ minWidth: 0 }}>
        <tbody>
          {entries.map(([key, value]) => (
            <tr key={key}>
              <th style={{ width: "38%", whiteSpace: "normal" }}>
                {ATTRIBUTE_LABELS[key] ?? key}
                <span className={styles.technicalKey}>{key}</span>
              </th>
              <td style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                {formatAttributeValue(value)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
