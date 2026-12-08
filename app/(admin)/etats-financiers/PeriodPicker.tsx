"use client";

import {
  COMPARE_LABEL,
  PERIOD_KIND_LABEL,
  rangeLabel,
  selectableYears,
  type CompareMode,
  type DayRange,
  type PeriodKind,
  type StatementPeriod,
} from "@/lib/features/finance/statementPeriods";

import shared from "../styles/page.module.css";
import styles from "./statements.module.css";

const KINDS: PeriodKind[] = ["month", "quarter", "year", "custom"];
const COMPARES: CompareMode[] = ["previous", "lastYear", "none"];

/**
 * Choix de la période en deux gestes : la nature (mois, trimestre, année,
 * dates libres), puis laquelle. La valeur garde le format de l'URL.
 */
export function PeriodPicker({
  kind,
  value,
  compare,
  today,
  period,
  comparison,
  onKind,
  onValue,
  onCompare,
}: {
  kind: PeriodKind;
  value: string;
  compare: CompareMode;
  today: string;
  period: StatementPeriod | null;
  comparison: DayRange | null;
  onKind: (kind: PeriodKind) => void;
  onValue: (value: string) => void;
  onCompare: (mode: CompareMode) => void;
}) {
  const years = selectableYears(today);
  const [quarterYear, quarter] = kind === "quarter" ? value.split("-T") : ["", ""];
  const [from, to] = kind === "custom" ? value.split("_") : ["", ""];
  const currentYear = Number(today.slice(0, 4));
  const currentQuarter = Math.ceil(Number(today.slice(5, 7)) / 3);

  return (
    <section className={styles.picker} aria-label="Période des états">
      <div className={styles.chips} role="radiogroup" aria-label="Type de période">
        {KINDS.map((item) => (
          <button key={item} type="button" role="radio" aria-checked={kind === item} className={styles.chip} onClick={() => onKind(item)}>
            {PERIOD_KIND_LABEL[item]}
          </button>
        ))}
      </div>

      <div className={`${shared.toolbar} ${styles.controls}`}>
        {kind === "month" ? (
          <label className={shared.filterField}>
            <span className={shared.filterLabel}>Mois</span>
            <input type="month" value={value} max={today.slice(0, 7)} min={`${years[years.length - 1]}-01`} onChange={(event) => event.target.value && onValue(event.target.value)} />
          </label>
        ) : null}

        {kind === "quarter" ? (
          <>
            <label className={shared.filterField}>
              <span className={shared.filterLabel}>Trimestre</span>
              <select value={quarter} onChange={(event) => onValue(`${quarterYear}-T${event.target.value}`)}>
                {[1, 2, 3, 4].map((item) => (
                  <option key={item} value={item} disabled={Number(quarterYear) === currentYear && item > currentQuarter}>
                    {["T1 · janvier à mars", "T2 · avril à juin", "T3 · juillet à septembre", "T4 · octobre à décembre"][item - 1]}
                  </option>
                ))}
              </select>
            </label>
            <label className={shared.filterField}>
              <span className={shared.filterLabel}>Année</span>
              <select
                value={quarterYear}
                onChange={(event) => {
                  const year = Number(event.target.value);
                  onValue(`${year}-T${year === currentYear ? Math.min(Number(quarter), currentQuarter) : quarter}`);
                }}
              >
                {years.map((year) => <option key={year} value={year}>{year}</option>)}
              </select>
            </label>
          </>
        ) : null}

        {kind === "year" ? (
          <label className={shared.filterField}>
            <span className={shared.filterLabel}>Année</span>
            <select value={value} onChange={(event) => onValue(event.target.value)}>
              {years.map((year) => <option key={year} value={year}>{year}{year === currentYear ? " (en cours)" : ""}</option>)}
            </select>
          </label>
        ) : null}

        {kind === "custom" ? (
          <>
            <label className={shared.filterField}>
              <span className={shared.filterLabel}>Du</span>
              <input type="date" value={from} max={to || today} onChange={(event) => event.target.value && onValue(`${event.target.value}_${to}`)} />
            </label>
            <label className={shared.filterField}>
              <span className={shared.filterLabel}>Au (inclus)</span>
              <input type="date" value={to} min={from} max={today} onChange={(event) => event.target.value && onValue(`${from}_${event.target.value}`)} />
            </label>
          </>
        ) : null}

        <label className={shared.filterField}>
          <span className={shared.filterLabel}>Comparer avec</span>
          <select value={compare} onChange={(event) => onCompare(event.target.value as CompareMode)}>
            {COMPARES.map((item) => <option key={item} value={item}>{COMPARE_LABEL[item]}</option>)}
          </select>
        </label>
      </div>

      {period ? (
        <p className={styles.periodLine}>
          <strong>{period.label}</strong>
          {period.inProgress ? <span className={styles.inProgress}>Période en cours : chiffres arrêtés à aujourd’hui</span> : null}
          {comparison ? <span className={shared.mutedText}>Comparaison : {rangeLabel(comparison).replace(/^./, (letter) => letter.toLowerCase())}</span> : null}
        </p>
      ) : (
        <p role="alert" className={styles.alert}>
          Cette période n’est pas valide : elle doit commencer au plus tard aujourd’hui et couvrir au plus 366 jours, dates dans le bon ordre.
        </p>
      )}
    </section>
  );
}
