"use client";

import { useState } from "react";
import Link from "next/link";
import { Activity as LiveIcon, FileBarChart } from "lucide-react";
import { useGetCurrentUserProfileQuery } from "@/lib/features/profile/profileApi";
import { canAccessMarketing, isSuperAdminRole } from "@/lib/features/auth/adminRoles";
import { recent } from "@/lib/features/marketing/marketing";
import { useUrlState } from "@/lib/utils/useUrlState";
import { OverviewPanel } from "./OverviewPanel";
import { Territory } from "./Territory";
import { AudiencePanel } from "./AudiencePanel";
import { Promotions } from "./Promotions";
import { Activity } from "./Activity";
import { Dates } from "./Dates";
import s from "./marketing.module.css";

const tabs = [
  ["synthese", "Vue d’ensemble"],
  ["terrain", "Zones et agents"],
  ["audiences", "Audiences"],
  ["promotions", "Promotions"],
  ["journal", "Budget et journal"],
] as const;

export default function MarketingPage() {
  const { data } = useGetCurrentUserProfileQuery();
  const [view, setView] = useUrlState<string>("vue", "synthese");
  const [period, setPeriod] = useState(() => recent(30));
  const tab = tabs.find(([key]) => key === view)?.[0] ?? "synthese";
  if (!data || !canAccessMarketing(data.user.role) || data.user.passwordChangeRequired) return null;
  const superAdmin = isSuperAdminRole(data.user.role);
  return (
    <div className={s.page}>
      <header className={s.row}>
        <div className={s.titleBlock}>
          <h1>Pilotage marketing</h1>
          <nav className={s.quickLinks} aria-label="Autres vues marketing">
            <Link href="/marketing/trajets">
              <LiveIcon size={15} aria-hidden />
              Trajets en direct
            </Link>
            <Link href="/marketing/rapports">
              <FileBarChart size={15} aria-hidden />
              Rapports
            </Link>
          </nav>
        </div>
        {(tab === "synthese" || tab === "terrain") && <Dates value={period} change={setPeriod} />}
      </header>
      <nav aria-label="Espace marketing" className={s.tabs}>
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setView(key)}
            aria-current={key === tab ? "page" : undefined}
          >
            {label}
          </button>
        ))}
      </nav>
      {tab === "synthese" && <OverviewPanel period={period} />}
      {tab === "terrain" && <Territory period={period} />}
      {tab === "audiences" && <AudiencePanel />}
      {tab === "promotions" && <Promotions actor={data.user.id} superAdmin={superAdmin} />}
      {tab === "journal" && <Activity superAdmin={superAdmin} />}
    </div>
  );
}
