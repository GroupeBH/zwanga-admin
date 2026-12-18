"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import {
  ExternalLink,
  FileText,
  KeyRound,
  Mail,
  Phone,
  Shield,
  ShieldCheck,
  ShoppingBag,
  TriangleAlert,
} from "lucide-react";

import type { User } from "@/lib/features/admin/types";
import { getAdminRoleLabel, isAdminRole, isSuperAdminRole } from "@/lib/features/auth/adminRoles";
import { useGetCurrentUserProfileQuery } from "@/lib/features/profile/profileApi";
import { useGetAdminAccountsQuery } from "@/lib/features/users/usersApi";
import { Skeleton } from "@/app/components/ui/Skeleton";

import shared from "../styles/page.module.css";
import AccountPanel from "./AccountPanel";
import TeamPanel from "./TeamPanel";
import { TEAM_QUERY, initialsOf, roleInfo } from "./settingsModel";
import styles from "./settings.module.css";

type TabKey = "account" | "team" | "legal";

/* L'onglet ouvert est repris dans l'adresse (#equipe…) : un lien ou un
   rechargement ramène au même endroit. */
const TABS: Record<TabKey, { label: string; hash: string }> = {
  account: { label: "Mon compte", hash: "compte" },
  team: { label: "Équipe", hash: "equipe" },
  legal: { label: "Documents légaux", hash: "documents" },
};

const LEGAL_DOCUMENTS = [
  {
    href: "/privacy",
    icon: Shield,
    title: "Politique de confidentialité",
    text: "Les données collectées par Zwanga et l’usage qui en est fait.",
  },
  {
    href: "/terms",
    icon: FileText,
    title: "Termes et conditions",
    text: "Les règles d’utilisation de l’application.",
  },
  {
    href: "/sales-policy",
    icon: ShoppingBag,
    title: "Politique de ventes et services",
    text: "Les conditions de vente des services proposés.",
  },
] as const;

const tabId = (key: TabKey) => `settings-tab-${key}`;
const panelId = (key: TabKey) => `settings-panel-${key}`;

export default function SettingsPage() {
  const { data: profile } = useGetCurrentUserProfileQuery();
  const user = profile?.user;
  const isSuperAdmin = isSuperAdminRole(user?.role);
  const isAdmin = isAdminRole(user?.role);
  const locked = Boolean(user?.passwordChangeRequired);

  const { data: team } = useGetAdminAccountsQuery(TEAM_QUERY, { skip: !isSuperAdmin || locked });

  const tabs: TabKey[] = isAdmin ? ["account", "team", "legal"] : ["account", "legal"];
  const [tab, setTab] = useState<TabKey>("account");
  const activeTab = tabs.includes(tab) ? tab : "account";

  useEffect(() => {
    const fromHash = (Object.keys(TABS) as TabKey[]).find(
      (key) => window.location.hash === `#${TABS[key].hash}`
    );
    if (fromHash) setTab(fromHash);
  }, []);

  const selectTab = (key: TabKey, focus = false) => {
    setTab(key);
    window.history.replaceState(null, "", `#${TABS[key].hash}`);
    if (focus) document.getElementById(tabId(key))?.focus();
  };

  const handleTabKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.indexOf(activeTab);
    const next =
      event.key === "ArrowRight" ? tabs[(index + 1) % tabs.length]
      : event.key === "ArrowLeft" ? tabs[(index - 1 + tabs.length) % tabs.length]
      : event.key === "Home" ? tabs[0]
      : event.key === "End" ? tabs[tabs.length - 1]
      : null;
    if (!next) return;
    event.preventDefault();
    selectTab(next, true);
  };

  if (!user) {
    return (
      <div className={shared.page}>
        <section className={styles.hero} aria-busy="true" aria-label="Chargement du profil">
          <Skeleton width={64} height={64} radius="50%" />
          <div className={styles.heroSkeleton}>
            <Skeleton width="40%" height={20} />
            <Skeleton width="60%" />
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className={shared.page}>
      <ProfileHero user={user} />

      {locked ? (
        <div className={styles.banner} role="status">
          <TriangleAlert size={20} aria-hidden="true" />
          <div>
            <strong>Vous utilisez encore un mot de passe temporaire</strong>
            <p>Changez-le dans Mon compte, puis reconnectez-vous pour accéder à votre espace.</p>
          </div>
        </div>
      ) : null}

      <div className={`${shared.subTabs} ${styles.tabs}`} role="tablist" aria-label="Rubriques des paramètres" onKeyDown={handleTabKey}>
        {tabs.map((key) => {
          const selected = key === activeTab;
          return (
            <button
              key={key}
              id={tabId(key)}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={panelId(key)}
              tabIndex={selected ? 0 : -1}
              className={selected ? shared.subTabActive : shared.subTab}
              onClick={() => selectTab(key)}
            >
              {TABS[key].label}
              {key === "team" && team ? <span className={styles.tabCount}>{team.total}</span> : null}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={panelId(activeTab)} aria-labelledby={tabId(activeTab)}>
        {activeTab === "account" ? (
          <AccountPanel user={user} />
        ) : activeTab === "team" ? (
          <TeamPanel
            currentUserId={user.id}
            isSuperAdmin={isSuperAdmin}
            locked={locked}
            onGoToAccount={() => selectTab("account", true)}
          />
        ) : (
          <LegalDocuments />
        )}
      </div>
    </div>
  );
}

function ProfileHero({ user }: { readonly user: User }) {
  const info = roleInfo(user.role);
  const RoleIcon = info?.icon;
  const isSuperAdmin = isSuperAdminRole(user.role);

  return (
    <section
      className={`${styles.hero} ${isSuperAdmin ? styles.heroSuper : ""}`}
      aria-label="Mon identité"
    >
      <span className={styles.avatar} aria-hidden="true">
        {user.profilePicture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.profilePicture} alt="" />
        ) : (
          initialsOf(user.firstName, user.lastName)
        )}
      </span>

      <div className={styles.heroIdentity}>
        <div className={styles.heroName}>
          <h2>
            {user.firstName} {user.lastName}
          </h2>
          <span className={styles.rolePill} data-tone={info?.tone}>
            {RoleIcon ? <RoleIcon size={13} aria-hidden="true" /> : null}
            {info?.label ?? getAdminRoleLabel(user.role)}
          </span>
        </div>
        <p className={styles.heroMeta}>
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
        {info ? <p className={styles.heroScope}>{info.scope}</p> : null}
      </div>

      <div className={styles.heroAside}>
        {user.passwordChangeRequired ? (
          <span className={`${shared.badge} ${shared.badgeWarning}`}>
            <KeyRound size={13} aria-hidden="true" />
            Mot de passe temporaire
          </span>
        ) : (
          <span className={`${shared.badge} ${shared.badgeSuccess}`}>
            <ShieldCheck size={13} aria-hidden="true" />
            Mot de passe personnel défini
          </span>
        )}
      </div>
    </section>
  );
}

function LegalDocuments() {
  return (
    <section className={shared.section} aria-labelledby="settings-legal-title">
      <div className={shared.sectionHeader}>
        <div>
          <h2 id="settings-legal-title">Documents et conformité</h2>
          <p className={shared.mutedText}>
            Les pages légales visibles par le public. Elles s’ouvrent dans un nouvel onglet.
          </p>
        </div>
      </div>

      <div className={styles.docGrid}>
        {LEGAL_DOCUMENTS.map(({ href, icon: Icon, title, text }) => (
          <Link key={href} className={styles.docCard} href={href} target="_blank" rel="noopener noreferrer">
            <span className={styles.blockIcon}>
              <Icon size={18} aria-hidden="true" />
            </span>
            <strong>{title}</strong>
            <p>{text}</p>
            <span className={styles.docOpen}>
              Ouvrir
              <ExternalLink size={13} aria-hidden="true" />
              <span className="sr-only"> (nouvel onglet)</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
