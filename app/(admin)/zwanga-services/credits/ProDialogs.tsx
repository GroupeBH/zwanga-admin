"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  useGetProContractQuery,
  useGetProApplicationQuery,
  useGetProReceiptsQuery,
  useReviewProApplicationMutation,
  useActivateProContractMutation,
  type ProReceipt,
} from "@/lib/features/assetCredits/proCreditApi";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import Dialog from "../../terrain-agents/Dialog";
import shared from "../../styles/page.module.css";
import styles from "../../asset-credits/asset-credits.module.css";

/* Fenêtres des achats du catalogue (Zwanga Pro), reprises de l'ancienne page
   /zwanga-pro : examen d'une demande et contrat complet (reçus, activation). */

export const statuses: Record<string, string> = {
  submitted: "À examiner",
  offered: "Offre à accepter",
  accepted: "Accepté",
  active: "Actif",
  settled: "Soldé",
  closed: "Clôturé",
  pending: "En attente",
  processing: "En traitement",
  delivered: "Remis",
  rejected: "Refusé",
  returned: "Retourné",
};
export function fc(value: string) {
  const n = BigInt(value);
  return `${(n / 100n).toLocaleString("fr-FR")},${(n % 100n).toString().padStart(2, "0")} FC`;
}
export function date(value: string) {
  return new Date(value).toLocaleDateString("fr-FR");
}
export function Failure({ error }: { error: unknown }) {
  return error ? (
    <p className={styles.error} role="alert">
      {getApiErrorMessage(
        error,
        "Données indisponibles. Vérifiez les droits et le déploiement du module Zwanga Pro.",
      )}
    </p>
  ) : null;
}
export function Pager({
  cursor,
  busy,
  onNext,
  onReset,
}: {
  cursor?: string | null;
  busy: boolean;
  onNext: (id: string) => void;
  onReset: () => void;
}) {
  return (
    <div className={shared.pagination}>
      <button
        className={shared.secondaryButton}
        disabled={busy}
        onClick={onReset}
      >
        Première page
      </button>
      <button
        className={shared.secondaryButton}
        disabled={!cursor || busy}
        onClick={() => cursor && onNext(cursor)}
      >
        Suivante
      </button>
    </div>
  );
}
function downloadReceipt(receipt: ProReceipt) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(receipt, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `recu-zwanga-pro-${receipt.id}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function ApplicationDialog({
  id,
  canReview,
  onClose,
}: {
  id: string;
  canReview: boolean;
  onClose: () => void;
}) {
  const result = useGetProApplicationQuery(id),
    [review, state] = useReviewProApplicationMutation();
  const [reason, setReason] = useState(""),
    [approve, setApprove] = useState(true),
    [frozen, setFrozen] = useState(false);
  const pending = useRef<{
      id: string;
      mutationId: string;
      approve: boolean;
      reason: string;
    } | null>(null),
    lock = useRef(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    pending.current ??= {
      id,
      mutationId: crypto.randomUUID(),
      approve,
      reason,
    };
    setFrozen(true);
    try {
      await review(pending.current).unwrap();
      onClose();
    } catch {
      /* A retry reuses the same operation, including after a timeout. */
    } finally {
      lock.current = false;
    }
  }
  const d = result.currentData;
  return (
    <Dialog
      title="Examiner la demande Zwanga Pro"
      busy={state.isLoading}
      onClose={onClose}
    >
      <Failure error={result.error || state.error} />
      {result.isFetching && <p>Chargement…</p>}
      {d && (
        <>
          <h3>{d.proApplication.snapshot.product.name}</h3>
          {d.proApplication.snapshot.purchase ? <p>
            Prix convenu : {fc(d.proApplication.snapshot.purchase.totalMinor)} · {d.proApplication.snapshot.purchase.mode === 'cash' ? 'Comptant' : `${d.proApplication.snapshot.purchase.installments} ${d.proApplication.snapshot.purchase.period === 'week' ? 'semaines' : 'mois'}`}.
            Avant remise : {fc(d.proApplication.snapshot.purchase.beforeDeliveryMinor)}.
          </p> : <p>Prix : {fc(d.proApplication.snapshot.product.priceMinor)} · Frais : {fc(d.proApplication.snapshot.product.feeMinor)}</p>}
          <p>
            Éligibilité :{" "}
            {d.proApplication.evaluation.eligible ? "Recevable" : "À revoir"}.{" "}
            {d.proApplication.evaluation.reasons.join(", ")}
          </p>
          <p className={styles.notes}>{d.notes}</p>
          <details>
            <summary>Conditions contractuelles</summary>
            <p className={styles.terms}>
              {d.proApplication.snapshot.policy.terms}
            </p>
          </details>
          <p>
            {d.proApplication.evidence.length} justificatif(s) associé(s),
            consultables par l’API sécurisée dédiée.
          </p>
          {canReview && d.status === "submitted" && (
            <form className={styles.form} onSubmit={submit}>
              <fieldset className={styles.fieldset} disabled={frozen}>
                <label className={styles.field}>
                  Décision
                  <select
                    value={approve ? "yes" : "no"}
                    onChange={(e) => setApprove(e.target.value === "yes")}
                  >
                    <option value="yes">Approuver l’offre</option>
                    <option value="no">Refuser la demande</option>
                  </select>
                </label>
                <label className={styles.field}>
                  Motif
                  <textarea
                    required
                    minLength={6}
                    maxLength={1000}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
              </fieldset>
              {frozen && state.isError && (
                <p role="status">
                  Résultat non confirmé. Réessayer renvoie la même opération.
                </p>
              )}
              <button
                className={shared.primaryButton}
                disabled={state.isLoading || reason.trim().length < 6}
              >
                {frozen ? "Vérifier le même envoi" : "Confirmer la décision"}
              </button>
            </form>
          )}
        </>
      )}
    </Dialog>
  );
}
export function ContractDialog({
  id,
  canActivate,
  onClose,
}: {
  id: string;
  canActivate: boolean;
  onClose: () => void;
}) {
  const detail = useGetProContractQuery(id),
    [after, setAfter] = useState<string>();
  const receipts = useGetProReceiptsQuery({ id, after }),
    [activate, state] = useActivateProContractMutation();
  const mutation = useRef<string | null>(null),
    lock = useRef(false);
  async function start() {
    if (lock.current) return;
    lock.current = true;
    mutation.current ??= crypto.randomUUID();
    try {
      await activate({ id, mutationId: mutation.current }).unwrap();
    } catch {
      /* Error displayed below. */
    } finally {
      lock.current = false;
    }
  }
  const d = detail.currentData;
  return (
    <Dialog
      title="Financement Zwanga Pro"
      busy={state.isLoading}
      onClose={onClose}
    >
      <Failure error={detail.error || state.error} />
      {detail.isFetching && <p>Chargement…</p>}
      {d && (
        <>
          <h3>{d.label}</h3>
          <p>
            {statuses[d.status] || d.status} · Livraison :{" "}
            {statuses[d.deliveryState] || d.deliveryState}
          </p>
          <p>
            Financé : {fc(d.principalMinor)} · Remboursé : {fc(d.paidMinor)} ·
            Restant : {fc(d.remainingMinor)}
          </p>
          {d.discountMinor && d.discountMinor !== '0' && <p>Remise commerciale : {fc(d.discountMinor)} (pas un encaissement).</p>}
          <p>
            Acompte reçu : {fc(d.depositPaidMinor)} / {fc(d.depositMinor)} ·
            Mandat :{" "}
            {d.snapshot.purchase?.mode === 'cash' ? 'sans prélèvement (achat comptant)' : d.mandateRevokedAt
              ? "révoqué"
              : d.mandateUntil
                ? `valable jusqu’au ${date(d.mandateUntil)}`
                : "non accepté"}
          </p>
          <details>
            <summary>Contrat et financeur</summary>
            <p>Créancier : {d.snapshot.product.creditorId}</p>
            <p className={styles.terms}>{d.snapshot.policy.terms}</p>
            <p className={styles.notes}>Empreinte : {d.termsHash}</p>
          </details>
          <div className={shared.tableWrapper}>
            <table className={shared.table}>
              <thead>
                <tr>
                  <th>Échéance</th>
                  <th>Montant</th>
                  <th>Restant</th>
                  <th>Retard</th>
                </tr>
              </thead>
              <tbody>
                {d.installments.map((i) => (
                  <tr key={i.ordinal}>
                    <td>{date(i.dueAt)}</td>
                    <td>{fc(i.amountMinor)}</td>
                    <td>{fc(i.remainingMinor)}</td>
                    <td>{i.overdueDays} j</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {canActivate && d.status === "accepted" && (
            <>
              <p>
                Activer après contrôle de l’acompte, du mandat et de la remise.
                Le serveur revérifie ces conditions.
              </p>
              <button
                className={shared.primaryButton}
                disabled={state.isLoading}
                onClick={start}
              >
                {state.isError
                  ? "Vérifier la même activation"
                  : "Activer le financement"}
              </button>
            </>
          )}
          <h3>Écritures et reçus</h3>
          <Failure error={receipts.error} />
          {receipts.currentData && (
            <>
              <div className={shared.tableWrapper}>
                <table className={shared.table}>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Nature</th>
                      <th>Montant</th>
                      <th>État</th>
                      <th>Reçu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {receipts.currentData.items.map((r) => (
                      <tr key={r.id}>
                        <td>{date(r.createdAt)}</td>
                        <td>{r.purpose}</td>
                        <td>{fc(r.amountMinor)}</td>
                        <td>{r.status}</td>
                        <td>
                          <button
                            className={shared.secondaryButton}
                            onClick={() => downloadReceipt(r)}
                          >
                            Télécharger
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager
                cursor={receipts.currentData.nextCursor}
                busy={receipts.isFetching}
                onNext={setAfter}
                onReset={() => setAfter(undefined)}
              />
            </>
          )}
        </>
      )}
    </Dialog>
  );
}
