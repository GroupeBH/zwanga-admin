"use client";

import { useState } from "react";
import { useGetCreditRefundDetailQuery } from "@/lib/features/creditRefunds/api";
import {
  REVIEW_LABELS,
  refundError,
  refundFc,
} from "@/lib/features/creditRefunds/policy";
import { RefundActions } from "./RefundActions";
import { RefundHistory } from "./RefundHistory";
import shared from "../../styles/page.module.css";
import layout from "../../espaces-partenaires/partner-spaces.module.css";

export function RefundDetail({
  id,
  canWrite,
}: {
  id: string;
  canWrite: boolean;
}) {
  const query = useGetCreditRefundDetailQuery(id, {
    refetchOnMountOrArgChange: true,
    refetchOnFocus: true,
  });
  const [generation, setGeneration] = useState(0),
    [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const detail = query.currentData;
  const ready = !!detail && !query.isFetching && !query.error;
  const refresh = () => {
    setGeneration((n) => n + 1);
    void query.refetch();
  };
  return (
    <section
      className={shared.section}
      aria-label="Détail de la revue"
      aria-busy={query.isFetching || busy}
    >
      <div className={shared.sectionHeader}>
        <h2>Dossier {id}</h2>
        <button
          type="button"
          className={shared.secondaryButton}
          disabled={query.isFetching || busy}
          onClick={refresh}
        >
          Actualiser le dossier
        </button>
      </div>
      {notice ? <p role="status">{notice}</p> : null}
      {query.error ? (
        <p role="alert" className={layout.error}>
          {refundError(query.error)}
        </p>
      ) : null}
      {query.isFetching ? <p role="status">Chargement du dossier…</p> : null}
      {detail && !query.error ? (
        <>
          <p>
            <strong>
              {REVIEW_LABELS[detail.review.status] ?? "État inconnu"}
            </strong>{" "}
            · révision {detail.review.revision}
          </p>
          <p>Contrat : {detail.review.creditId}</p>
          <p>
            Ouvert par : {detail.review.openedBy} ·{" "}
            {new Date(detail.review.createdAt).toLocaleString("fr-FR")}
          </p>
          <p>Motif initial : {detail.review.reason}</p>
          <dl className={layout.facts}>
            <div>
              <dt>Restitution maximale à proposer</dt>
              <dd>{refundFc(detail.snapshot.borrowerPaidMinor)}</dd>
            </div>
            <div>
              <dt>Dette restante</dt>
              <dd>{refundFc(detail.snapshot.remainingMinor)}</dd>
            </div>
            <div>
              <dt>Acompte encaissé</dt>
              <dd>{refundFc(detail.snapshot.depositPaidMinor)}</dd>
            </div>
            <div>
              <dt>Total imputé au crédit</dt>
              <dd>{refundFc(detail.snapshot.paidMinor)}</dd>
            </div>
          </dl>
          <p className={layout.note}>
            Le plafond exclut les subventions et remises ; il ne garantit pas un
            remboursement en argent. La provenance et le moyen de restitution
            devront être vérifiés lors de l’exécution.
          </p>
          {detail.proposal ? (
            <section>
              <h3>Proposition courante</h3>
              <p>
                {detail.proposal.id} · par {detail.proposal.proposedBy}
              </p>
              <p>
                Restitution :{" "}
                <strong>{refundFc(detail.proposal.refundMinor)}</strong> ·
                réduction de dette :{" "}
                <strong>{refundFc(detail.proposal.debtReliefMinor)}</strong>
              </p>
              <p>{detail.proposal.reason}</p>
              {detail.decision ? (
                <p>
                  Décision :{" "}
                  {detail.decision.decision === "approve"
                    ? "approbation sans exécution"
                    : "rejet"}{" "}
                  · par {detail.decision.decidedBy}
                  <br />
                  {detail.decision.reason}
                </p>
              ) : null}
            </section>
          ) : null}
          {detail.proposalStale ? (
            <p role="alert" className={layout.error}>
              Les données financières ont changé depuis cette proposition. Une
              nouvelle proposition est requise avant approbation.
            </p>
          ) : null}
          <p className={layout.note}>
            Aucun remboursement, effacement de dette, virement ou redémarrage du
            recouvrement n’est exécuté par cet écran.
          </p>
          <RefundActions
            key={`${id}:${generation}:${detail.review.revision}`}
            detail={detail}
            disabled={!ready || !canWrite}
            onBusy={setBusy}
            onComplete={() => {
              setNotice(
                "Opération de revue enregistrée. Aucun mouvement financier exécuté.",
              );
              refresh();
            }}
          />
          {ready ? <RefundHistory key={id} id={id} /> : null}
        </>
      ) : null}
    </section>
  );
}
