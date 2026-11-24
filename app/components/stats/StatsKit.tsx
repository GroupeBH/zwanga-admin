"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, CalendarRange, Minus, RefreshCw } from "lucide-react";
import { getApiErrorStatus } from "@/lib/utils/apiErrors";
import {
  PERIOD_PRESETS,
  presetRange,
  rangeError,
  type DateRange,
  type PeriodPreset,
  type Trend,
} from "@/lib/features/analytics/analyticsModel";
import styles from "./StatsKit.module.css";

/* Briques communes aux pages Analytics, Évaluations et Promotions. */

export interface PeriodState {
  preset: PeriodPreset;
  range: DateRange;
}

export function usePeriod(initial: Exclude<PeriodPreset, "custom"> = "30d") {
  return useState<PeriodState>(() => ({
    preset: initial,
    range: presetRange(PERIOD_PRESETS.find((p) => p.key === initial)!.days),
  }));
}

/** Périodes rapides en UTC, plus une période libre de 366 jours au plus (limite serveur). */
export function PeriodPicker({ value, onChange }: { value: PeriodState; onChange: (next: PeriodState) => void }) {
  const [customOpen, setCustomOpen] = useState(value.preset === "custom");
  const [draft, setDraft] = useState<DateRange>(value.range);
  const [error, setError] = useState<string | null>(null);

  const apply = (event: FormEvent) => {
    event.preventDefault();
    const problem = rangeError(draft);
    setError(problem);
    if (!problem) onChange({ preset: "custom", range: draft });
  };

  return (
    <div className={styles.period}>
      <div className={styles.presets} role="group" aria-label="Période analysée">
        {PERIOD_PRESETS.map((preset) => (
          <button
            key={preset.key}
            type="button"
            aria-pressed={value.preset === preset.key}
            className={value.preset === preset.key ? styles.presetActive : styles.preset}
            onClick={() => {
              setCustomOpen(false);
              setError(null);
              onChange({ preset: preset.key, range: presetRange(preset.days) });
            }}
          >
            {preset.label}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={value.preset === "custom"}
          aria-expanded={customOpen}
          className={value.preset === "custom" ? styles.presetActive : styles.preset}
          onClick={() => {
            setDraft(value.range);
            setCustomOpen((open) => !open);
          }}
        >
          <CalendarRange size={15} aria-hidden="true" />
          Dates
        </button>
      </div>
      {customOpen && (
        <form className={styles.custom} onSubmit={apply} noValidate>
          <label className={styles.dateField}>
            <span>Du</span>
            <input type="date" value={draft.from} max={draft.to || undefined} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
          </label>
          <label className={styles.dateField}>
            <span>Au (inclus)</span>
            <input type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
          </label>
          <button type="submit" className={styles.apply}>Afficher</button>
          {error && <p className={styles.error} role="alert">{error}</p>}
        </form>
      )}
    </div>
  );
}

/** Chiffre clé, avec l'évolution par rapport à la période précédente de même durée. */
export function StatTile({
  label,
  value,
  hint,
  trend,
  goodWhen = "up",
  icon,
}: {
  label: string;
  value: string;
  hint?: ReactNode;
  trend?: Trend;
  /** Sens favorable : une hausse des annulations n'est pas une bonne nouvelle. */
  goodWhen?: "up" | "down" | "neutral";
  icon?: ReactNode;
}) {
  const tone =
    !trend || trend.direction === "flat" || goodWhen === "neutral"
      ? styles.trendFlat
      : (trend.direction === "up") === (goodWhen === "up")
        ? styles.trendGood
        : styles.trendBad;
  const Arrow = !trend || trend.direction === "flat" ? Minus : trend.direction === "up" ? ArrowUpRight : ArrowDownRight;
  return (
    <div className={styles.tile}>
      <span className={styles.tileLabel}>
        {icon}
        {label}
      </span>
      <strong className={styles.tileValue}>{value}</strong>
      {trend && (
        <span className={`${styles.trend} ${tone}`}>
          <Arrow size={14} aria-hidden="true" />
          {trend.label}
          <span className={styles.trendHint}>vs période précédente</span>
        </span>
      )}
      {hint && <span className={styles.tileHint}>{hint}</span>}
    </div>
  );
}

export function TileGrid({ children }: { children: ReactNode }) {
  return <div className={styles.tiles}>{children}</div>;
}

/** Erreur d'une route de statistiques : 404 = backend antérieur au 6 novembre. */
export function StatsError({ error, onRetry, what = "ces statistiques" }: { error: unknown; onRetry?: () => void; what?: string }) {
  const status = getApiErrorStatus(error);
  const message =
    status === 404
      ? `Le serveur Zwanga ne fournit pas encore ${what} : la mise à jour « statistiques serveur » du backend doit être déployée.`
      : status === 403
        ? `Votre rôle ne permet pas de consulter ${what}.`
        : status === 429
          ? "Trop de demandes en une minute. Patientez quelques secondes puis réessayez."
          : status === 400
            ? "Période refusée par le serveur (366 jours au plus)."
            : `Impossible de charger ${what} pour le moment.`;
  return (
    <div className={styles.errorBox} role="alert">
      <p>{message}</p>
      {onRetry && status !== 404 && status !== 403 && (
        <button type="button" className={styles.retry} onClick={onRetry}>
          <RefreshCw size={15} aria-hidden="true" />
          Réessayer
        </button>
      )}
    </div>
  );
}

/** Note du serveur sur la définition d'un indicateur, en clair. */
export function Definition({ children }: { children: ReactNode }) {
  return <p className={styles.definition}>{children}</p>;
}

/** Squelette de tuiles pendant le premier chargement. */
export function TilesSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className={styles.tiles} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`${styles.tile} ${styles.skeleton}`} />
      ))}
    </div>
  );
}

/** Téléchargement d'un CSV construit à partir de lignes déjà échappées. */
export function downloadCsv(lines: string[], filename: string) {
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
