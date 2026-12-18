"use client";

import { useState } from "react";
import { useGetCreditRefundHistoryQuery } from "@/lib/features/creditRefunds/api";
import { refundError, refundFc } from "@/lib/features/creditRefunds/policy";
import shared from "../../styles/page.module.css";
import layout from "../../espaces-partenaires/partner-spaces.module.css";

export function RefundPager({
  after,
  next,
  busy,
  onPage,
}: {
  after?: string;
  next?: string | null;
  busy: boolean;
  onPage: (cursor?: string) => void;
}) {
  return (
    <div className={shared.pagination}>
      <span>
        25 éléments maximum par page · tri par identifiant, pas par date
      </span>
      <button
        type="button"
        className={shared.secondaryButton}
        disabled={busy || !after}
        onClick={() => onPage()}
      >
        Première page
      </button>
      <button
        type="button"
        className={shared.secondaryButton}
        disabled={busy || !next}
        onClick={() => next && onPage(next)}
      >
        Page suivante
      </button>
    </div>
  );
}
export function RefundHistory({ id }: { id: string }) {
  const [after, setAfter] = useState<string>();
  const query = useGetCreditRefundHistoryQuery(
    { id, after },
    { refetchOnMountOrArgChange: true },
  );
  const ready = !query.isFetching && !query.error && !!query.currentData;
  return (
    <section
      aria-label="Historique des propositions"
      aria-busy={query.isFetching}
    >
      <h3>Historique des propositions et décisions</h3>
      <p className={layout.note}>
        Les anciennes propositions restent consultables ; seule la proposition
        courante du dossier peut être arbitrée.
      </p>
      {query.error ? (
        <p role="alert" className={layout.error}>
          {refundError(query.error)}
        </p>
      ) : null}
      {query.isFetching ? (
        <p role="status">Chargement de l’historique…</p>
      ) : null}
      <button
        type="button"
        className={shared.secondaryButton}
        disabled={query.isFetching}
        onClick={() => query.refetch()}
      >
        Actualiser l’historique
      </button>
      {ready ? (
        query.currentData!.items.length ? (
          <div className={shared.tableWrapper}>
            <table className={shared.table}>
              <thead>
                <tr>
                  <th>Proposition / auteur</th>
                  <th>Montants proposés</th>
                  <th>Justification</th>
                  <th>Décision / auteur</th>
                </tr>
              </thead>
              <tbody>
                {query.currentData!.items.map((row) => (
                  <tr key={row.id}>
                    <td>
                      {row.id}
                      <br />
                      {row.proposedBy}
                      <br />
                      {new Date(row.createdAt).toLocaleString("fr-FR")}
                    </td>
                    <td>
                      Restitution : {refundFc(row.refundMinor)}
                      <br />
                      Dette : {refundFc(row.debtReliefMinor)}
                    </td>
                    <td>{row.reason}</td>
                    <td>
                      {row.decision === "approve"
                        ? "Approuvée, sans exécution"
                        : row.decision === "reject"
                          ? "Rejetée"
                          : "Sans décision"}
                      <br />
                      {row.decidedBy}
                      <br />
                      {row.decisionReason}
                      {row.decidedAt ? (
                        <>
                          <br />
                          {new Date(row.decidedAt).toLocaleString("fr-FR")}
                        </>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>Aucune proposition sur cette page.</p>
        )
      ) : null}
      <RefundPager
        after={after}
        next={query.currentData?.nextCursor}
        busy={!ready}
        onPage={setAfter}
      />
    </section>
  );
}
