"use client";

import { useState } from "react";
import { useRefundCommand } from "@/lib/features/creditRefunds/useRefundCommand";
import {
  proposalAmounts,
  refundFc,
  validReason,
} from "@/lib/features/creditRefunds/policy";
import type {
  RefundDetail,
  RefundReview,
} from "@/lib/features/creditRefunds/types";
import shared from "../../styles/page.module.css";
import layout from "../../espaces-partenaires/partner-spaces.module.css";
import styles from "../../asset-credits/asset-credits.module.css";

function Result({ command }: { command: ReturnType<typeof useRefundCommand> }) {
  return (
    <>
      {command.error ? (
        <p role="alert" className={layout.error}>
          {command.error}
        </p>
      ) : null}
      {command.uncertain ? (
        <button
          type="button"
          className={shared.secondaryButton}
          disabled={command.busy}
          onClick={() => command.retry()}
        >
          Vérifier le même envoi
        </button>
      ) : null}
      {command.blocked ? (
        <p role="status">Actualisez le dossier avant toute nouvelle action.</p>
      ) : null}
    </>
  );
}

export function RefundActions({
  detail,
  disabled,
  onComplete,
  onBusy,
}: {
  detail: RefundDetail;
  disabled: boolean;
  onComplete: (result: RefundReview) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [refund, setRefund] = useState(""),
    [debt, setDebt] = useState("");
  const [reason, setReason] = useState(""),
    [decisionReason, setDecisionReason] = useState("");
  const { review, proposal, permissions } = detail;
  const scope = JSON.stringify([
    review.id,
    review.revision,
    detail.snapshot,
    detail.proposalStale,
    permissions,
  ]);
  const command = useRefundCommand({
    scope,
    onComplete,
    onBusy,
    allows: (intent) =>
      !disabled &&
      intent.id === review.id &&
      (intent.kind === "propose"
        ? permissions?.canPropose === true
        : intent.kind === "decide" &&
          (intent.decision === "approve"
            ? permissions?.canApprove === true && !detail.proposalStale
            : permissions?.canReject === true)),
  });
  const amounts = proposalAmounts(refund, debt, detail);
  const locked = disabled || command.frozen;
  return (
    <section aria-label="Actions de revue financière" aria-busy={command.busy}>
      <Result command={command} />
      {permissions?.canPropose ? (
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            if (!amounts || !validReason(reason) || locked) return;
            void command.execute(
              {
                kind: "propose",
                id: review.id,
                expectedRevision: review.revision,
                reason: reason.trim(),
                ...amounts,
              },
              `Proposer ${refundFc(amounts.refundMinor)} à restituer et ${refundFc(amounts.debtReliefMinor)} de réduction de dette ? Cette proposition remplace la précédente et exigera une nouvelle validation indépendante. Aucun solde ne sera modifié.`,
            );
          }}
        >
          <h3>
            {proposal ? "Remplacer la proposition" : "Proposer un arbitrage"}
          </h3>
          <fieldset className={styles.fieldset} disabled={locked}>
            <legend>Montants explicites en francs congolais</legend>
            <label className={styles.field}>
              Restitution proposée (FC)
              <input
                name="refundFc"
                inputMode="decimal"
                autoComplete="off"
                value={refund}
                maxLength={14}
                onChange={(e) => setRefund(e.target.value)}
                required
              />
            </label>
            <label className={styles.field}>
              Réduction de dette proposée (FC)
              <input
                name="debtFc"
                inputMode="decimal"
                autoComplete="off"
                value={debt}
                maxLength={14}
                onChange={(e) => setDebt(e.target.value)}
                required
              />
            </label>
            <p className={layout.note}>
              Saisissez 0 si aucune restitution ou réduction n’est proposée. Pas
              de notation exponentielle ni de séparateur de milliers ; pas
              minimal : 0,10 FC.
            </p>
            <label className={styles.field}>
              Justification de la proposition
              <textarea
                name="proposalReason"
                value={reason}
                minLength={10}
                maxLength={1000}
                rows={3}
                onChange={(e) => setReason(e.target.value)}
                required
              />
            </label>
            <button
              type="submit"
              className={shared.primaryButton}
              disabled={!amounts || !validReason(reason)}
            >
              Soumettre la proposition
            </button>
          </fieldset>
        </form>
      ) : (
        <p className={layout.note}>
          Aucune proposition autorisée pour ce compte sur ce dossier.
        </p>
      )}
      {proposal && review.status === "proposed" ? (
        <section>
          <h3>Seconde validation</h3>
          <p className={layout.note}>
            Le validateur doit être distinct du proposant, de l’auteur du
            retour/ouverture et du bénéficiaire. Les droits sont revérifiés côté
            serveur.
          </p>
          <fieldset className={styles.fieldset} disabled={locked}>
            <legend>Décider sur la proposition affichée</legend>
            <label className={styles.field}>
              Motif de la décision
              <textarea
                name="decisionReason"
                value={decisionReason}
                minLength={10}
                maxLength={1000}
                rows={3}
                onChange={(e) => setDecisionReason(e.target.value)}
              />
            </label>
            <div className={styles.actions}>
              {(["approve", "reject"] as const).map((decision) => (
                <button
                  key={decision}
                  type="button"
                  className={
                    decision === "approve"
                      ? shared.primaryButton
                      : shared.secondaryButton
                  }
                  disabled={
                    !validReason(decisionReason) ||
                    (decision === "approve"
                      ? !permissions?.canApprove || detail.proposalStale
                      : !permissions?.canReject)
                  }
                  onClick={() => {
                    if (!validReason(decisionReason) || locked) return;
                    void command.execute(
                      {
                        kind: "decide",
                        id: review.id,
                        expectedRevision: review.revision,
                        proposalId: proposal.id,
                        decision,
                        reason: decisionReason.trim(),
                      },
                      `${decision === "approve" ? "Approuver" : "Rejeter"} cette proposition : restitution ${refundFc(proposal.refundMinor)}, réduction de dette ${refundFc(proposal.debtReliefMinor)} ? Aucun remboursement, effacement de dette ou redémarrage du recouvrement ne sera exécuté.`,
                    );
                  }}
                >
                  {decision === "approve"
                    ? "Approuver sans exécuter"
                    : "Rejeter la proposition"}
                </button>
              ))}
            </div>
          </fieldset>
        </section>
      ) : null}
    </section>
  );
}

export function OpenRefundReview({
  id,
  disabled,
  onComplete,
  onBusy,
}: {
  id: string;
  disabled: boolean;
  onComplete: (result: RefundReview) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [reason, setReason] = useState("");
  const command = useRefundCommand({
    scope: id,
    allows: (intent) => !disabled && intent.kind === "open" && intent.id === id,
    onComplete,
    onBusy,
  });
  return (
    <form
      className={styles.form}
      aria-busy={command.busy}
      onSubmit={(event) => {
        event.preventDefault();
        if (disabled || command.frozen || !validReason(reason)) return;
        void command.execute(
          { kind: "open", id, reason: reason.trim() },
          `Ouvrir une revue pour le contrat ${id} ? Aucun mouvement financier ne sera exécuté.`,
        );
      }}
    >
      <h3>Ouvrir le dossier de revue</h3>
      <p>Contrat : {id}</p>
      <Result command={command} />
      <fieldset
        className={styles.fieldset}
        disabled={disabled || command.frozen}
      >
        <legend>Reprise d’un ancien retour ou refus</legend>
        <label className={styles.field}>
          Motif de l’ouverture
          <textarea
            name="openReason"
            value={reason}
            minLength={10}
            maxLength={1000}
            rows={3}
            onChange={(e) => setReason(e.target.value)}
            required
          />
        </label>
        <button
          type="submit"
          className={shared.primaryButton}
          disabled={!validReason(reason)}
        >
          Ouvrir la revue
        </button>
      </fieldset>
    </form>
  );
}
