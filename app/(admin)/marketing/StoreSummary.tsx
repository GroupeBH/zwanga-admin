"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Download, Info } from "lucide-react";

import { useGetStoreStatusQuery } from "@/lib/features/stores/storesApi";
import type { Period } from "@/lib/features/marketing/marketing";

import { StoreExport } from "../stores/StoreExport";
import { StoreGrowth } from "../stores/StoreGrowth";
import s from "./marketing.module.css";
import t from "./live.module.css";

/* Données des stores (Google Play, App Store) mises en clair pour le
   marketing : téléchargements, impressions, conversion et avis, avec la même
   vue que la rubrique Croissance de la page Stores. */

const STORE_MAX_DAYS = 93;

export function StoreSummary({ period }: { period: Period }) {
  const status = useGetStoreStatusQuery();
  const [exporting, setExporting] = useState(false);
  const days = Math.round((Date.parse(period.to) - Date.parse(period.from)) / 86400000) + 1;
  const permissions = status.data?.permissions ?? [];
  const canRead = permissions.includes("store.analytics.read");

  if (status.isLoading) return <p className={s.muted}>Chargement des stores…</p>;
  if (!status.data?.enabled || !canRead)
    return (
      <p className={t.footnote}>
        <Info size={14} aria-hidden />
        {!status.data?.enabled
          ? "Le module stores n’est pas activé sur ce serveur."
          : "Votre compte n’a pas accès aux statistiques des stores."}
      </p>
    );
  if (days > STORE_MAX_DAYS)
    return (
      <p className={t.footnote}>
        <Info size={14} aria-hidden />
        Les stores couvrent {STORE_MAX_DAYS} jours au plus : choisissez une période plus courte
        pour cette partie.
      </p>
    );

  return (
    <div className={t.storeSummary}>
      <StoreGrowth period={period} permissions={permissions} compact />

      <div className={s.row}>
        <p className={t.footnote}>
          <Info size={14} aria-hidden />
          Les stores publient leurs chiffres avec un à trois jours de décalage. Le détail par jour,
          les pays et les derniers avis sont dans la page Stores.
        </p>
        <div className={s.actions}>
          <Link href="/stores" className={s.button}>
            Ouvrir les stores
            <ArrowUpRight size={15} aria-hidden />
          </Link>
          {permissions.includes("store.reports.export") ? (
            <button type="button" className={s.button} onClick={() => setExporting(true)}>
              <Download size={15} aria-hidden />
              Exporter
            </button>
          ) : null}
        </div>
      </div>

      {exporting ? (
        <StoreExport
          permissions={permissions}
          period={{ ...period, valid: true }}
          onClose={() => setExporting(false)}
        />
      ) : null}
    </div>
  );
}
