"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  BadgeCheck,
  Car,
  Download,
  Flag,
  Hourglass,
  Send,
  Smartphone,
  Ticket,
  UserPlus,
  Users,
  Zap,
} from "lucide-react";

import { StatTile, TileGrid, TilesSkeleton } from "@/app/components/stats/StatsKit";
import { countTrend, rateTrend } from "@/lib/features/analytics/analyticsModel";
import {
  dateFr,
  numberFr,
  percent,
  recent,
  type Period,
} from "@/lib/features/marketing/marketing";
import {
  useMarketingExportMutation,
  useMarketingOverviewQuery,
  useMarketingTripsExportMutation,
  useMarketingTripsQuery,
} from "@/lib/features/marketing/marketingApi";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { downloadBlob } from "@/lib/utils/downloadBlob";

import { Dates } from "./Dates";
import { QueryState } from "./Shared";
import { StoreSummary } from "./StoreSummary";
import s from "./marketing.module.css";
import t from "./live.module.css";

/* Une période, trois rapports : acquisition, trajets et stores. Chaque
   téléchargement passe par le serveur, qui l'inscrit au journal marketing. */

function ReportSection({
  icon,
  title,
  description,
  link,
  actions,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  link?: { href: string; label: string };
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={`${s.block} ${t.reportSection}`} aria-label={title}>
      <header className={t.reportHead}>
        <span className={t.reportIcon}>{icon}</span>
        <div>
          <h2>{title}</h2>
          <p className={s.muted}>{description}</p>
        </div>
        <div className={s.actions}>
          {link ? (
            <Link href={link.href} className={s.button}>
              {link.label}
              <ArrowUpRight size={15} aria-hidden />
            </Link>
          ) : null}
          {actions}
        </div>
      </header>
      {children}
    </section>
  );
}

function ExportButtons({
  onDownload,
  busy,
  disabled,
}: {
  onDownload: (format: "xls" | "pdf") => void;
  busy: boolean;
  disabled: boolean;
}) {
  return (
    <>
      {(["xls", "pdf"] as const).map((format) => (
        <button
          key={format}
          type="button"
          className={s.button}
          onClick={() => onDownload(format)}
          disabled={disabled || busy}
        >
          <Download size={15} aria-hidden />
          {format === "xls" ? "Excel" : "PDF"}
        </button>
      ))}
    </>
  );
}

export function ReportsHub() {
  const [period, setPeriod] = useState<Period>(() => recent(30));
  const [error, setError] = useState("");
  const days = Math.round((Date.parse(period.to) - Date.parse(period.from)) / 86400000) + 1;
  const overviewFilters = { ...period, interval: days > 92 ? ("week" as const) : ("day" as const) };

  const overview = useMarketingOverviewQuery(overviewFilters, { refetchOnMountOrArgChange: 60 });
  const trips = useMarketingTripsQuery(period, { refetchOnMountOrArgChange: 60 });
  const [exportMarketing, marketingExport] = useMarketingExportMutation();
  const [exportTrips, tripsExport] = useMarketingTripsExportMutation();

  const marketing = overview.currentData;
  const tripData = trips.currentData;

  async function download(kind: "marketing" | "trajets", format: "xls" | "pdf") {
    setError("");
    try {
      const blob =
        kind === "marketing"
          ? await exportMarketing({ ...overviewFilters, format }).unwrap()
          : await exportTrips({ ...period, format }).unwrap();
      downloadBlob(blob, `zwanga-${kind}-${period.from}-${period.to}.${format}`);
    } catch (caught) {
      setError(getApiErrorMessage(caught, "Échec du téléchargement du rapport."));
    }
  }

  return (
    <div className={s.page}>
      <header className={s.row}>
        <div className={s.titleBlock}>
          <Link href="/marketing" className={t.back}>
            <ArrowLeft size={14} aria-hidden />
            Pilotage marketing
          </Link>
          <h1>Rapports</h1>
          <p className={s.muted}>
            Du {dateFr(period.from, true)} au {dateFr(period.to, true)}, comparé à la période
            précédente de même durée. Chaque téléchargement est inscrit au journal.
          </p>
        </div>
        <Dates value={period} change={setPeriod} />
      </header>

      {error ? (
        <p role="alert" className={s.notice}>
          {error}
        </p>
      ) : null}

      <ReportSection
        icon={<UserPlus size={18} aria-hidden />}
        title="Acquisition et activation"
        description="Inscriptions, premiers trajets et comptes actifs."
        link={{ href: "/marketing", label: "Détail" }}
        actions={
          <ExportButtons
            onDownload={(format) => void download("marketing", format)}
            busy={marketingExport.isLoading}
            disabled={!marketing}
          />
        }
      >
        {overview.isLoading ? (
          <TilesSkeleton count={4} />
        ) : !marketing ? (
          <QueryState query={overview} />
        ) : (
          <TileGrid>
            <StatTile
              label="Inscriptions"
              value={numberFr(marketing.current.registrations)}
              trend={countTrend(marketing.current.registrations, marketing.previous.registrations)}
              hint={`${numberFr(marketing.current.drivers)} conducteurs · ${numberFr(marketing.current.passengers)} passagers`}
              icon={<UserPlus size={16} aria-hidden />}
            />
            <StatTile
              label="Premiers trajets"
              value={numberFr(marketing.current.firstTrips)}
              trend={countTrend(marketing.current.firstTrips, marketing.previous.firstTrips)}
              hint="Inscrits de la période ayant terminé un trajet"
              icon={<Zap size={16} aria-hidden />}
            />
            <StatTile
              label="Comptes actifs"
              value={numberFr(marketing.current.activeRiders)}
              trend={countTrend(marketing.current.activeRiders, marketing.previous.activeRiders)}
              hint="Ont terminé au moins un trajet"
              icon={<Users size={16} aria-hidden />}
            />
            <StatTile
              label="Conversion des vérifiés"
              value={percent(marketing.current.verifiedConversionPercent)}
              trend={rateTrend(
                marketing.current.verifiedConversionPercent,
                marketing.previous.verifiedConversionPercent
              )}
              hint="Téléphone vérifié puis premier trajet"
              icon={<BadgeCheck size={16} aria-hidden />}
            />
          </TileGrid>
        )}
      </ReportSection>

      <ReportSection
        icon={<Car size={18} aria-hidden />}
        title="Trajets"
        description="Offre publiée, trajets réalisés, demandes et réservations."
        link={{ href: "/marketing/trajets", label: "En direct" }}
        actions={
          <ExportButtons
            onDownload={(format) => void download("trajets", format)}
            busy={tripsExport.isLoading}
            disabled={!tripData}
          />
        }
      >
        {trips.isLoading ? (
          <TilesSkeleton count={5} />
        ) : !tripData ? (
          <QueryState query={trips} />
        ) : (
          <TileGrid>
            <StatTile
              label="Trajets publiés"
              value={numberFr(tripData.current.published)}
              trend={countTrend(tripData.current.published, tripData.previous.published)}
              icon={<Send size={16} aria-hidden />}
            />
            <StatTile
              label="Trajets terminés"
              value={numberFr(tripData.current.completed)}
              trend={countTrend(tripData.current.completed, tripData.previous.completed)}
              icon={<Flag size={16} aria-hidden />}
            />
            <StatTile
              label="Menés à terme"
              value={percent(tripData.current.completionPercent)}
              trend={rateTrend(tripData.current.completionPercent, tripData.previous.completionPercent)}
              hint={`${percent(tripData.current.cancellationPercent)} annulés`}
              icon={<BadgeCheck size={16} aria-hidden />}
            />
            <StatTile
              label="Demandes de passagers"
              value={numberFr(tripData.current.requests)}
              trend={countTrend(tripData.current.requests, tripData.previous.requests)}
              icon={<Hourglass size={16} aria-hidden />}
            />
            <StatTile
              label="Réservations"
              value={numberFr(tripData.current.bookings)}
              trend={countTrend(tripData.current.bookings, tripData.previous.bookings)}
              hint={`${numberFr(tripData.current.bookedSeats)} places confirmées`}
              icon={<Ticket size={16} aria-hidden />}
            />
          </TileGrid>
        )}
      </ReportSection>

      <ReportSection
        icon={<Smartphone size={18} aria-hidden />}
        title="Stores"
        description="Google Play et App Store : installations, impressions, conversion de la fiche et avis."
      >
        <StoreSummary period={period} />
      </ReportSection>
    </div>
  );
}
