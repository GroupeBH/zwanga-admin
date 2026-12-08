"use client";

import Link from "next/link";
import { AlertTriangle, ArrowRight, Info } from "lucide-react";

import type {
  FinancialStatements,
  SegmentRow,
  Statement,
  StatementAmount,
  StatementCheck,
  StatementLine,
} from "@/lib/features/finance/financialStatementsApi";
import {
  formatCdf,
  formatTokenCount,
  headlineFigures,
  isEmptyStatement,
  SOURCE_LINK,
  variation,
} from "@/lib/features/finance/statementPresentation";

import shared from "../styles/page.module.css";
import styles from "./statements.module.css";

export interface ColumnLabels {
  current: string;
  previous: string | null;
}

function Delta({ current, previous, nature }: { current: number | null; previous: number | null | undefined; nature: StatementLine["nature"] }) {
  const value = variation(current, previous, nature);
  if (!value) return <span className={styles.muted}>—</span>;
  return (
    <span className={`${styles.delta} ${styles[value.tone]}`} title={`Écart : ${formatCdf(value.delta)}`}>
      {value.label}
    </span>
  );
}

function LineLabel({ line }: { line: StatementLine }) {
  const link = line.source ? SOURCE_LINK[line.source] : null;
  return (
    <details className={styles.lineDetails}>
      <summary>
        <span>{line.label}</span>
        <Info size={14} aria-label="Comment ce montant est calculé" className={styles.infoIcon} />
      </summary>
      <p>{line.definition}</p>
      {link ? (
        <Link href={link.href} className={styles.sourceLink}>
          {link.label} <ArrowRight size={13} aria-hidden="true" />
        </Link>
      ) : null}
    </details>
  );
}

function LineCells({ line, columns }: { line: StatementLine; columns: ColumnLabels }) {
  return (
    <>
      <td className={styles.amount}>
        {formatCdf(line.current)}
        {line.tokens ? <span className={styles.sub}>{formatTokenCount(line.tokens.current)}</span> : null}
        {line.count ? <span className={styles.sub}>{line.count.toLocaleString("fr-FR")} opération{line.count > 1 ? "s" : ""}</span> : null}
      </td>
      {columns.previous !== null ? (
        <>
          <td className={styles.amount}>
            {formatCdf(line.previous)}
            {line.tokens?.previous !== null && line.tokens?.previous !== undefined ? <span className={styles.sub}>{formatTokenCount(line.tokens.previous)}</span> : null}
          </td>
          <td className={styles.amount}>
            <Delta current={line.current} previous={line.previous} nature={line.nature} />
          </td>
        </>
      ) : null}
    </>
  );
}

/** Un état sous forme de tableau : sections, sous-totaux, puis le solde. */
export function StatementTable({ statement, columns }: { statement: Statement; columns: ColumnLabels }) {
  const span = columns.previous !== null ? 4 : 2;
  return (
    <section className={shared.section} aria-labelledby={`title-${statement.id}`}>
      <div>
        <h2 id={`title-${statement.id}`}>{statement.title}</h2>
        <p className={shared.mutedText}>{statement.subtitle}</p>
      </div>
      {isEmptyStatement(statement) ? (
        <p className={styles.info}>Aucune opération enregistrée sur ces périodes : tous les postes sont à zéro.</p>
      ) : null}
      <div className={shared.tableWrapper}>
        <table className={styles.statement}>
          <thead>
            <tr>
              <th scope="col">Poste</th>
              <th scope="col" className={styles.amount}>{columns.current}</th>
              {columns.previous !== null ? (
                <>
                  <th scope="col" className={styles.amount}>{columns.previous}</th>
                  <th scope="col" className={styles.amount}>Écart</th>
                </>
              ) : null}
            </tr>
          </thead>
          {statement.sections.map((section) => (
            <tbody key={section.id}>
              <tr className={styles.sectionRow}>
                <th scope="colgroup" colSpan={span}>{section.label}</th>
              </tr>
              {section.lines.map((line) => (
                <tr key={line.id}>
                  <td><LineLabel line={line} /></td>
                  <LineCells line={line} columns={columns} />
                </tr>
              ))}
              <tr className={styles.totalRow}>
                <td><LineLabel line={section.total} /></td>
                <LineCells line={section.total} columns={columns} />
              </tr>
            </tbody>
          ))}
          {statement.result ? (
            <tbody>
              <tr className={styles.resultRow}>
                <td><LineLabel line={statement.result} /></td>
                <LineCells line={statement.result} columns={columns} />
              </tr>
            </tbody>
          ) : null}
        </table>
      </div>
    </section>
  );
}

const SEGMENT_COLUMNS: { key: keyof Pick<SegmentRow, "revenue" | "expenses" | "result" | "cashIn" | "cashOut">; label: string; nature: StatementLine["nature"] }[] = [
  { key: "revenue", label: "Produits", nature: "positive" },
  { key: "expenses", label: "Charges", nature: "negative" },
  { key: "result", label: "Résultat", nature: "positive" },
  { key: "cashIn", label: "Encaissé", nature: "positive" },
  { key: "cashOut", label: "Décaissé", nature: "neutral" },
];

function AmountCell({ amount, nature, compared }: { amount: StatementAmount; nature: StatementLine["nature"]; compared: boolean }) {
  return (
    <td className={styles.amount}>
      {formatCdf(amount.current)}
      {compared ? <span className={styles.sub}><Delta current={amount.current} previous={amount.previous} nature={nature} /></span> : null}
    </td>
  );
}

/** Le résultat et la trésorerie ventilés par activité. */
export function SegmentTable({ segments, compared }: { segments: SegmentRow[]; compared: boolean }) {
  const rows = segments.filter((row) => SEGMENT_COLUMNS.some(({ key }) => row[key].current || row[key].previous));
  return (
    <section className={shared.section} aria-labelledby="title-segments">
      <div>
        <h2 id="title-segments">Détail par activité</h2>
        <p className={shared.mutedText}>
          Ce que chaque activité rapporte et coûte, et l’argent qu’elle fait entrer ou sortir. {compared ? "Sous chaque montant : l’écart avec la période de comparaison." : ""}
        </p>
      </div>
      {!rows.length ? (
        <p className={styles.info}>Aucune activité financière sur cette période.</p>
      ) : (
        <div className={shared.tableWrapper}>
          <table className={styles.statement}>
            <thead>
              <tr>
                <th scope="col">Activité</th>
                {SEGMENT_COLUMNS.map((column) => <th key={column.key} scope="col" className={styles.amount}>{column.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <th scope="row">{row.label}</th>
                  {SEGMENT_COLUMNS.map((column) => <AmountCell key={column.key} amount={row[column.key]} nature={column.nature} compared={compared} />)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className={styles.muted}>
        Le résultat d’une activité ne tient compte que de ce que la plateforme enregistre : salaires, loyers et autres frais de
        structure n’y figurent pas.
      </p>
    </section>
  );
}

/** Les chiffres clés : le solde de chaque état et ses grandes masses. */
export function StatementSummary({ data, columns, openTab }: { data: FinancialStatements; columns: ColumnLabels; openTab: (tab: string) => void }) {
  const tabs: Record<Statement["id"], string> = { income: "resultat", cashFlow: "tresorerie", position: "situation" };
  return (
    <div className={styles.summary}>
      {headlineFigures(data).map(({ statement, result, totals }) => (
        <section key={statement.id} className={styles.summaryCard} aria-labelledby={`summary-${statement.id}`}>
          <h2 id={`summary-${statement.id}`}>{statement.title}</h2>
          {result ? (
            <div className={styles.headline}>
              <span className={styles.muted}>{result.label}</span>
              <strong className={(result.current ?? 0) < 0 ? styles.negativeFigure : undefined}>{formatCdf(result.current)}</strong>
              {columns.previous !== null ? (
                <span className={styles.muted}>
                  <Delta current={result.current} previous={result.previous} nature={result.nature} /> par rapport à {formatCdf(result.previous)}
                </span>
              ) : null}
            </div>
          ) : null}
          <dl className={styles.figures}>
            {totals.map((line) => (
              <div key={line.id}>
                <dt>{line.label}</dt>
                <dd>
                  {formatCdf(line.current)}
                  {columns.previous !== null ? <Delta current={line.current} previous={line.previous} nature={line.nature} /> : null}
                </dd>
              </div>
            ))}
          </dl>
          <button type="button" className={styles.linkButton} onClick={() => openTab(tabs[statement.id])}>
            Voir le détail <ArrowRight size={14} aria-hidden="true" />
          </button>
        </section>
      ))}
    </div>
  );
}

/** « 12 opérations, 45 000 FC » : le volume concerné par un contrôle. */
export function checkDetail(check: StatementCheck) {
  const count = check.count ? `${check.count.toLocaleString("fr-FR")} opération${check.count > 1 ? "s" : ""}` : null;
  let amount: string | null = null;
  if (check.amount && check.currency && check.currency !== "CDF") amount = `${check.amount.toLocaleString("fr-FR")} ${check.currency}`;
  else if (check.amount) amount = formatCdf(check.amount);
  return [count, amount].filter(Boolean).join(", ");
}

/** Ce qui peut rendre un chiffre incomplet, dit avant les chiffres. */
export function StatementChecks({ checks, otherCurrencies }: Pick<FinancialStatements, "checks" | "otherCurrencies">) {
  const rank = (check: StatementCheck) => (check.severity === "warning" ? 0 : 1);
  const sorted = [...checks].sort((a, b) => rank(a) - rank(b));
  if (!sorted.length && !otherCurrencies.length) return null;
  const warnings = sorted.filter((check) => check.severity === "warning").length;
  return (
    <details className={`${styles.checks} ${warnings ? styles.checksWarning : ""}`} open={warnings > 0}>
      <summary>
        <AlertTriangle size={16} aria-hidden="true" />
        {warnings
          ? `${warnings} point${warnings > 1 ? "s" : ""} à connaître avant d’utiliser ces chiffres`
          : "Remarques sur les données"}
      </summary>
      <ul>
        {sorted.map((check) => {
          const detail = checkDetail(check);
          return (
            <li key={check.code} className={check.severity === "warning" ? styles.checkWarning : undefined}>
              {check.message}
              {detail ? ` (${detail})` : ""}
            </li>
          );
        })}
        {otherCurrencies.map((item) => (
          <li key={item.currency}>
            {item.count.toLocaleString("fr-FR")} opération{item.count > 1 ? "s" : ""} en {item.currency}, non converties et donc absentes des
            états : {item.cashIn.toLocaleString("fr-FR")} {item.currency} encaissés, {item.cashOut.toLocaleString("fr-FR")} {item.currency} décaissés.
          </li>
        ))}
      </ul>
    </details>
  );
}
