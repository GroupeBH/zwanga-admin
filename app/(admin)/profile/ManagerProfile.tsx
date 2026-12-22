"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Clock3,
  History,
  LayoutGrid,
  LockKeyhole,
  Mail,
  MessageSquareText,
  Phone,
  Settings,
  UserRound,
} from "lucide-react";

import type { User } from "@/lib/features/admin/types";
import { getAdminRoleLabel } from "@/lib/features/auth/adminRoles";
import { actionsBy, auditLabel, dateFr, momentFr, numberFr, type Budget } from "@/lib/features/marketing/marketing";
import { useMarketingAuditQuery, useMarketingBudgetQuery } from "@/lib/features/marketing/marketingApi";
import { useGetStoreStatusQuery } from "@/lib/features/stores/storesApi";
import { Skeleton, SkeletonText } from "@/app/components/ui/Skeleton";

import shared from "../styles/page.module.css";
import { formatDate, initialsOf, roleInfo } from "../settings/settingsModel";
import { RESERVED_TO_ADMINS, budgetGauge, managerWorkspaces } from "./profileModel";
import p from "./profile.module.css";

/* Les actions sont cherchées dans cette fenêtre du journal partagé : le texte
   le dit, pour ne pas laisser croire à un historique complet. */
const JOURNAL_WINDOW = 50;

const STATUS: Record<string, { label: string; tone: string }> = {
  active: { label: "Actif", tone: shared.badgeSuccess },
  inactive: { label: "Inactif", tone: shared.badgeDanger },
  suspended: { label: "Suspendu", tone: shared.badgeDanger },
  pending_kyc: { label: "En vérification", tone: shared.badgeWarning },
};

export default function ManagerProfile({ user }: { readonly user: User }) {
  const locked = Boolean(user.passwordChangeRequired);
  const stores = useGetStoreStatusQuery(undefined, { skip: locked });
  const workspaces = managerWorkspaces(user.role, stores.data?.permissions ?? []);
  const info = roleInfo(user.role);
  const RoleIcon = info?.icon ?? UserRound;
  const name = `${user.firstName} ${user.lastName}`.trim();

  return (
    <div className={shared.page}>
      <section className={p.hero} aria-labelledby="profile-name">
        <span className={p.avatar} aria-hidden="true">
          {user.profilePicture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.profilePicture} alt="" />
          ) : (
            initialsOf(user.firstName, user.lastName)
          )}
        </span>

        <div className={p.identity}>
          <p className={p.eyebrow}>Mon profil</p>
          <div className={p.nameRow}>
            <h1 id="profile-name">{name}</h1>
            <span className={p.rolePill}>
              <RoleIcon size={13} aria-hidden="true" />
              {info?.label ?? getAdminRoleLabel(user.role)}
            </span>
          </div>
          <p className={p.meta}>
            <span>
              <Phone size={14} aria-hidden="true" />
              {user.phone}
            </span>
            {user.email ? (
              <span>
                <Mail size={14} aria-hidden="true" />
                {user.email}
              </span>
            ) : null}
          </p>
          {info ? <p className={p.scope}>{info.scope}</p> : null}
        </div>

        <div className={p.heroAside}>
          <Link href="/settings" className={shared.secondaryButton}>
            <Settings size={16} aria-hidden="true" />
            Gérer mon compte
          </Link>
          <span className={p.lastLogin}>
            <Clock3 size={13} aria-hidden="true" />
            Dernière connexion : {formatDate(user.lastLoginAt)}
          </span>
        </div>
      </section>

      <div className={p.layout}>
        <div className={p.column}>
          <section className={p.panel} aria-labelledby="profile-workspaces">
            <PanelHead id="profile-workspaces" icon={LayoutGrid} title="Mes espaces de travail">
              Les écrans ouverts à votre rôle, dans l’ordre du menu.
            </PanelHead>
            <ul className={p.workspaces}>
              {workspaces.map(({ href, label, icon: Icon, description }) => (
                <li key={href}>
                  <Link href={href} className={p.workspace}>
                    <span className={p.workspaceIcon} aria-hidden="true">
                      <Icon size={18} />
                    </span>
                    <span className={p.workspaceText}>
                      <strong>{label}</strong>
                      {description ? <span>{description}</span> : null}
                    </span>
                    <ArrowUpRight className={p.workspaceArrow} size={16} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <RecentActions userId={user.id} skip={locked} />
        </div>

        <aside className={p.column} aria-label="Mon compte et mes limites">
          <SmsAllowance skip={locked} />
          <AccountState user={user} />

          <section className={p.panel} aria-labelledby="profile-reserved">
            <PanelHead id="profile-reserved" icon={LockKeyhole} title="Réservé aux administrateurs" tone="muted">
              À demander à un administrateur si besoin.
            </PanelHead>
            <ul className={p.reserved}>
              {RESERVED_TO_ADMINS.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}

function PanelHead({
  id,
  icon: Icon,
  title,
  tone,
  action,
  children,
}: {
  readonly id: string;
  readonly icon: typeof UserRound;
  readonly title: string;
  readonly tone?: "muted";
  readonly action?: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <header className={p.panelHead}>
      <span className={p.panelIcon} data-tone={tone} aria-hidden="true">
        <Icon size={17} />
      </span>
      <div className={p.panelTitle}>
        <h2 id={id}>{title}</h2>
        {children ? <p>{children}</p> : null}
      </div>
      {action}
    </header>
  );
}

function SmsAllowance({ skip }: { readonly skip: boolean }) {
  const query = useMarketingBudgetQuery(undefined, { skip, refetchOnMountOrArgChange: true });
  const budget = query.currentData;

  return (
    <section className={p.panel} aria-labelledby="profile-sms" aria-busy={query.isFetching && !budget}>
      <PanelHead id="profile-sms" icon={MessageSquareText} title="Plafond SMS du jour" />
      {!budget ? (
        query.error || skip ? (
          <p className={p.empty}>Plafond indisponible pour le moment.</p>
        ) : (
          <SkeletonText lines={3} />
        )
      ) : budget.dailyCredits <= 0 ? (
        <p className={p.empty}>
          Aucun crédit SMS attribué pour l’instant. Un super admin fixe le plafond quotidien.
        </p>
      ) : (
        <SmsGauge budget={budget} />
      )}
    </section>
  );
}

function SmsGauge({ budget }: { readonly budget: Budget }) {
  const { usedPercent, tone } = budgetGauge(budget);
  return (
    <>
      <p className={p.figure}>
        <strong>{numberFr(budget.remaining)}</strong>
        <span>crédits restants le {dateFr(budget.day, true)}</span>
      </p>
      <div className={p.meter} data-tone={tone} aria-hidden="true">
        <span style={{ width: `${usedPercent}%` }} />
      </div>
      <p className={p.meterLegend}>
        {numberFr(budget.used)} consommés sur {numberFr(budget.dailyCredits)}
      </p>
      {budget.remaining <= 0 ? (
        <p className={p.alert} role="status">
          Les nouveaux envois et tests SMS sont bloqués pour aujourd’hui.
        </p>
      ) : null}
      <p className={p.footnote}>Plafond partagé entre les responsables marketing. Les tests SMS en consomment aussi.</p>
    </>
  );
}

function AccountState({ user }: { readonly user: User }) {
  const status = STATUS[user.status] ?? { label: user.status, tone: "" };
  const rows: ReadonlyArray<readonly [string, string, string]> = [
    ["Statut", status.label, status.tone],
    user.passwordChangeRequired
      ? ["Mot de passe", "Temporaire", shared.badgeWarning]
      : ["Mot de passe", "Personnel", shared.badgeSuccess],
    user.isPhoneVerified
      ? ["Téléphone", "Vérifié", shared.badgeSuccess]
      : ["Téléphone", "Non vérifié", shared.badgeWarning],
    !user.email
      ? ["E-mail", "Aucune adresse", ""]
      : user.isEmailVerified
        ? ["E-mail", "Vérifié", shared.badgeSuccess]
        : ["E-mail", "Non vérifié", shared.badgeWarning],
  ];

  return (
    <section className={p.panel} aria-labelledby="profile-account">
      <PanelHead id="profile-account" icon={UserRound} title="Mon compte">
        Membre depuis le {dateFr(user.createdAt, true)}
      </PanelHead>
      <dl className={p.facts}>
        {rows.map(([label, value, tone]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <span className={`${shared.badge} ${tone}`}>{value}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function RecentActions({ userId, skip }: { readonly userId: string; readonly skip: boolean }) {
  const query = useMarketingAuditQuery(
    { page: 1, limit: JOURNAL_WINDOW },
    { skip, refetchOnMountOrArgChange: true },
  );
  const items = query.currentData ? actionsBy(query.currentData.items, userId) : null;

  return (
    <section className={p.panel} aria-labelledby="profile-actions" aria-busy={query.isFetching && !items}>
      <PanelHead
        id="profile-actions"
        icon={History}
        title="Mes dernières actions"
        action={
          <Link href="/marketing?vue=journal" className={p.panelLink}>
            Tout le journal
            <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
        }
      >
        Vos actions parmi les {JOURNAL_WINDOW} dernières du journal marketing.
      </PanelHead>
      {!items ? (
        query.error || skip ? (
          <p className={p.empty}>Journal indisponible pour le moment.</p>
        ) : (
          <div className={p.actionsLoading}>
            {[0, 1, 2].map((key) => (
              <Skeleton key={key} height={18} />
            ))}
          </div>
        )
      ) : !items.length ? (
        <p className={p.empty}>Aucune action de votre part parmi les plus récentes.</p>
      ) : (
        <ol className={p.actions}>
          {items.map((item) => (
            <li key={item.id}>
              <span className={p.actionDot} aria-hidden="true" />
              <span className={p.actionLabel}>{auditLabel(item.action)}</span>
              <time dateTime={item.createdAt}>{momentFr(item.createdAt)}</time>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
