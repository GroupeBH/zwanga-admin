"use client";

import { useEffect, useState } from "react";
import { skipToken } from "@reduxjs/toolkit/query/react";
import { FileSpreadsheet, FileText, Landmark, RefreshCw } from "lucide-react";

import {
  useExportFinancialStatementsMutation,
  useGetFinancialStatementsQuery,
  type FinancialStatementsQuery,
  type StatementExportFormat,
} from "@/lib/features/finance/financialStatementsApi";
import {
  comparisonRange,
  defaultPeriodValue,
  kinshasaToday,
  rangeLabel,
  resolvePeriod,
  type CompareMode,
  type PeriodKind,
} from "@/lib/features/finance/statementPeriods";
import { exportFileName } from "@/lib/features/finance/statementPresentation";
import { getApiErrorMessage, getApiErrorStatus, isMissingRouteError } from "@/lib/utils/apiErrors";
import { downloadBlob } from "@/lib/utils/downloadBlob";
import { useUrlState } from "@/lib/utils/useUrlState";
import { notify } from "@/app/components/ui/Feedback";
import { Skeleton, SkeletonCards } from "@/app/components/ui/Skeleton";

import shared from "../styles/page.module.css";
import styles from "./statements.module.css";
import { PeriodPicker } from "./PeriodPicker";
import { SegmentTable, StatementChecks, StatementSummary, StatementTable, type ColumnLabels } from "./StatementViews";

const TABS = [
  { id: "synthese", label: "Synthèse" },
  { id: "resultat", label: "Compte de résultat" },
  { id: "tresorerie", label: "Flux de trésorerie" },
  { id: "situation", label: "Situation de fin de période" },
  { id: "activites", label: "Par activité" },
] as const;
const KINDS: PeriodKind[] = ["month", "quarter", "year", "custom"];
const COMPARES: CompareMode[] = ["previous", "lastYear", "none"];
const FORMAT_LABEL: Record<StatementExportFormat, string> = { xls: "Excel", pdf: "PDF" };

const shortDay = (day: string) => rangeLabel({ from: day, to: day }).replace(/^Le /, "");

export default function FinancialStatementsWorkspace() {
  // Aujourd'hui est lu après montage : le rendu serveur et le premier rendu client restent identiques.
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => setToday(kinshasaToday()), []);

  const [rawKind, setKind] = useUrlState<string>("periode", "month");
  const [rawValue, setValue] = useUrlState<string>("valeur", "");
  const [rawCompare, setCompare] = useUrlState<string>("comparer", "previous");
  const [rawTab, setTab] = useUrlState<string>("vue", "synthese");
  const kind = (KINDS as string[]).includes(rawKind) ? (rawKind as PeriodKind) : "month";
  const compare = (COMPARES as string[]).includes(rawCompare) ? (rawCompare as CompareMode) : "previous";
  const tab = TABS.some((item) => item.id === rawTab) ? rawTab : "synthese";

  const value = today ? rawValue || defaultPeriodValue(kind, today) : "";
  const period = today ? resolvePeriod(kind, value, today) : null;
  const comparison = period ? comparisonRange(period, compare) : null;
  const query: FinancialStatementsQuery | null = period
    ? { from: period.from, to: period.to, ...(comparison ? { compareFrom: comparison.from, compareTo: comparison.to } : {}) }
    : null;

  const result = useGetFinancialStatementsQuery(query ?? skipToken);
  const [exportStatements, exporting] = useExportFinancialStatementsMutation();
  const [format, setFormat] = useState<StatementExportFormat | null>(null);
  const data = result.currentData;

  const download = async (next: StatementExportFormat) => {
    if (!query || !period) return;
    setFormat(next);
    try {
      const blob = await exportStatements({ ...query, format: next }).unwrap();
      downloadBlob(blob, exportFileName(period.from, period.to, next));
      notify(`États financiers téléchargés en ${FORMAT_LABEL[next]}.`, "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "Le fichier n’a pas pu être préparé. Réessayez dans un instant."), "error");
    } finally {
      setFormat(null);
    }
  };

  const columns: ColumnLabels = { current: period?.label ?? "Période", previous: comparison ? rangeLabel(comparison) : null };
  const positionColumns: ColumnLabels = {
    current: period ? `Au ${shortDay(period.to)}` : "Fin de période",
    previous: comparison ? `Au ${shortDay(comparison.to)}` : null,
  };
  const missing = isMissingRouteError(result.error);
  const forbidden = getApiErrorStatus(result.error) === 403;
  const canExport = !!data && !result.isFetching && !exporting.isLoading;

  return (
    <div className={shared.page}>
      <header className={styles.header}>
        <div>
          <h1>États financiers</h1>
          <p className={shared.mutedText}>
            Compte de résultat, trésorerie et situation de Zwanga sur la période choisie, calculés à partir des opérations
            enregistrées dans la plateforme.
          </p>
        </div>
        <div className={styles.headerActions}>
          {(["xls", "pdf"] as const).map((item) => (
            <button key={item} type="button" className={shared.secondaryButton} disabled={!canExport} onClick={() => void download(item)}>
              {item === "xls" ? <FileSpreadsheet size={16} aria-hidden="true" /> : <FileText size={16} aria-hidden="true" />}
              {format === item ? "Préparation…" : `Télécharger en ${FORMAT_LABEL[item]}`}
            </button>
          ))}
        </div>
      </header>

      {today ? (
        <PeriodPicker
          kind={kind}
          value={value}
          compare={compare}
          today={today}
          period={period}
          comparison={comparison}
          onKind={(next) => {
            setKind(next);
            setValue("");
          }}
          onValue={setValue}
          onCompare={setCompare}
        />
      ) : (
        <Skeleton height={150} radius="var(--radius-lg)" />
      )}

      {missing || forbidden ? (
        <section className={shared.section}>
          <Landmark size={24} aria-hidden="true" />
          <h2>{missing ? "Fonction pas encore disponible" : "Accès réservé"}</h2>
          <p className={shared.mutedText}>
            {missing
              ? "Le serveur Zwanga ne calcule pas encore les états financiers : la mise à jour du backend doit d’abord être déployée."
              : "Les états financiers sont réservés aux administrateurs habilités à consulter les finances de Zwanga."}
          </p>
        </section>
      ) : result.error ? (
        <div role="alert" className={styles.alert}>
          {getApiErrorMessage(result.error, "Les états financiers n’ont pas pu être calculés pour le moment.")}{" "}
          <button type="button" className={shared.secondaryButton} disabled={result.isFetching} onClick={() => void result.refetch()}>
            <RefreshCw size={14} aria-hidden="true" /> Réessayer
          </button>
        </div>
      ) : !period ? null : !data ? (
        <div aria-busy="true">
          <span className="sr-only" role="status">Calcul des états financiers…</span>
          <SkeletonCards count={3} height={220} />
        </div>
      ) : (
        <>
          <StatementChecks checks={data.checks} otherCurrencies={data.otherCurrencies} />

          <div className={styles.tabs} role="tablist" aria-label="États financiers">
            {TABS.map((item) => (
              <button key={item.id} type="button" role="tab" id={`tab-${item.id}`} aria-selected={tab === item.id} aria-controls="statement-panel" onClick={() => setTab(item.id)}>
                {item.label}
              </button>
            ))}
          </div>

          <div id="statement-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} aria-busy={result.isFetching}>
            {tab === "synthese" ? <StatementSummary data={data} columns={columns} openTab={setTab} /> : null}
            {tab === "resultat" ? <StatementTable statement={data.statements.income} columns={columns} /> : null}
            {tab === "tresorerie" ? <StatementTable statement={data.statements.cashFlow} columns={columns} /> : null}
            {tab === "situation" ? <StatementTable statement={data.statements.position} columns={positionColumns} /> : null}
            {tab === "activites" ? <SegmentTable segments={data.segments} compared={!!comparison} /> : null}
          </div>

          <p className={styles.disclaimer}>
            États de gestion établis à partir des données de la plateforme, en francs congolais, jours de Kinshasa. Ils aident
            au pilotage et au travail du comptable mais ne remplacent pas les états financiers certifiés (SYSCOHADA) : les
            frais hors plateforme (salaires, loyers, frais bancaires…) n’y figurent pas. Calculés le{" "}
            {new Date(data.generatedAt).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Kinshasa" })}
            {data.tokenValueCdf ? `, 1 jeton = ${data.tokenValueCdf.toLocaleString("fr-FR")} FC` : ""}.
          </p>
        </>
      )}
    </div>
  );
}
