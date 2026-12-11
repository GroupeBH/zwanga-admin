"use client";
import { useState } from "react";
import { useProCaseActionMutation } from "@/lib/features/proServices/proServicesApi";
import { casePanelLabel, isClosingPanel } from "@/lib/features/proServices/caseWorkflow";
import {
  amount,
  labels,
  minor,
  type ServiceCase,
} from "@/lib/features/proServices/types";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import s from "./services.module.css";

const FAILED = "Opération non enregistrée. Réessayez avec la même référence.";
type Done = (message: string) => void;

/** Changes the status of a dossier, with the message the holder will read. */
export function StatusForm({ item, target, onDone, onCancel }: {
  item: ServiceCase; target: string; onDone: Done; onCancel: () => void;
}) {
  const [send, state] = useProCaseActionMutation();
  const [error, setError] = useState("");
  const closing = isClosingPanel(`status:${target}`);
  const needsMessage = target === "needs_info";
  return (
    <form
      className={s.form}
      onSubmit={async (event) => {
        event.preventDefault();
        setError("");
        const data = new FormData(event.currentTarget);
        try {
          await send({
            id: item.id,
            action: "status",
            body: { status: target, message: data.get("message") },
          }).unwrap();
          onDone(`Dossier passé à « ${labels[target] ?? target} ».`);
        } catch (reason) {
          setError(getApiErrorMessage(reason, FAILED));
        }
      }}
    >
      <p className={s.muted}>
        Le dossier passera de « {labels[item.status] ?? item.status} » à «{" "}
        {labels[target] ?? target} ».
        {closing && " Cette décision clôt le dossier."}
      </p>
      <label>
        {needsMessage
          ? "Informations à fournir par le demandeur"
          : "Message visible par le titulaire (facultatif)"}
        <textarea
          name="message"
          maxLength={2000}
          required={needsMessage}
          placeholder={
            needsMessage
              ? "Précisez les pièces ou informations manquantes."
              : closing
                ? "Expliquez le motif de cette décision."
                : undefined
          }
        />
        <span className={s.hint}>
          Ce message s’affiche dans le suivi du titulaire.
        </span>
      </label>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <div className={s.actions}>
        <button
          disabled={state.isLoading}
          className={closing ? `${s.button} ${s.danger}` : s.button}
        >
          {state.isLoading ? "Enregistrement…" : casePanelLabel(`status:${target}`, item)}
        </button>
        <button
          type="button"
          className={`${s.button} ${s.secondary}`}
          disabled={state.isLoading}
          onClick={onCancel}
        >
          Annuler
        </button>
      </div>
    </form>
  );
}

/** Links a web request to the verified account of its holder. */
export function OwnerForm({ item, onDone, onCancel }: {
  item: ServiceCase; onDone: Done; onCancel: () => void;
}) {
  const [send, state] = useProCaseActionMutation();
  const [error, setError] = useState("");
  return (
    <form
      className={s.form}
      onSubmit={async (event) => {
        event.preventDefault();
        setError("");
        const data = new FormData(event.currentTarget);
        try {
          await send({
            id: item.id,
            action: "owner",
            body: {
              ownerId: data.get("ownerId"),
              evidence: data.get("evidence"),
            },
          }).unwrap();
          onDone("Titulaire rattaché : il peut suivre et accepter le devis dans l’application.");
        } catch (reason) {
          setError(getApiErrorMessage(reason, FAILED));
        }
      }}
    >
      <p className={`${s.notice} ${s.noticeWarning}`}>
        Vérifiez l’identité du demandeur et son compte avant ce rattachement.
        Un numéro déclaré dans un formulaire ne suffit pas. Le titulaire
        acceptera lui-même le devis dans l’application.
      </p>
      <label>
        Identifiant du compte vérifié
        <input
          name="ownerId"
          required
          pattern="[0-9a-fA-F-]{36}"
          placeholder="00000000-0000-0000-0000-000000000000"
          autoComplete="off"
        />
        <span className={s.hint}>
          Identifiant de 36 caractères, à copier depuis la fiche du compte dans
          « Utilisateurs ».
        </span>
      </label>
      <label>
        Preuve de la vérification effectuée
        <textarea name="evidence" minLength={10} maxLength={2000} required />
      </label>
      <label className={s.check}>
        <input type="checkbox" required />
        J’ai vérifié que ce compte appartient au demandeur.
      </label>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <div className={s.actions}>
        <button disabled={state.isLoading} className={s.button}>
          {state.isLoading ? "Enregistrement…" : "Rattacher le titulaire"}
        </button>
        <button
          type="button"
          className={`${s.button} ${s.secondary}`}
          disabled={state.isLoading}
          onClick={onCancel}
        >
          Annuler
        </button>
      </div>
    </form>
  );
}

/** Records a payment that has already been made and checked. */
export function LedgerForm({ item, onDone, onCancel }: {
  item: ServiceCase; onDone: Done; onCancel: () => void;
}) {
  const [send, state] = useProCaseActionMutation();
  const [error, setError] = useState("");
  return (
    <form
      className={s.form}
      onSubmit={async (event) => {
        event.preventDefault();
        setError("");
        const data = new FormData(event.currentTarget);
        try {
          await send({
            id: item.id,
            action: "ledger",
            body: {
              kind: data.get("kind"),
              amountMinor: minor(String(data.get("amount"))),
              reference: data.get("reference"),
              evidence: data.get("evidence"),
            },
          }).unwrap();
          onDone("Versement enregistré dans l’historique du dossier.");
        } catch (reason) {
          setError(
            reason instanceof Error
              ? reason.message
              : getApiErrorMessage(reason, FAILED),
          );
        }
      }}
    >
      <p className={s.muted}>
        Une écriture constate un versement déjà effectué et vérifié. Ce module
        ne transfère pas d’argent et ne prélève pas les revenus du conducteur.
      </p>
      <div className={s.columns}>
        <label>
          Opération
          <select name="kind">
            <option value="deposit">Apport reçu</option>
            <option value="funding">Avance versée au prestataire</option>
            <option value="repayment">Remboursement reçu</option>
          </select>
        </label>
        <label>
          Montant en {item.quote?.currency}
          <input name="amount" inputMode="decimal" required placeholder="0,00" />
        </label>
      </div>
      <label>
        Référence unique du versement
        <input name="reference" minLength={6} maxLength={160} required />
      </label>
      <label>
        Justificatif / référence de preuve
        <textarea name="evidence" required minLength={10} maxLength={2000} />
      </label>
      <label className={s.check}>
        <input type="checkbox" required />
        J’ai contrôlé ce versement réellement effectué. Cette écriture sera
        conservée dans l’historique.
      </label>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <div className={s.actions}>
        <button disabled={state.isLoading} className={s.button}>
          {state.isLoading ? "Enregistrement…" : "Enregistrer le versement"}
        </button>
        <button
          type="button"
          className={`${s.button} ${s.secondary}`}
          disabled={state.isLoading}
          onClick={onCancel}
        >
          Annuler
        </button>
      </div>
    </form>
  );
}

/** Balance of the dossier and every recorded payment. */
export function FinanceSummary({ item, badgeClass, onRecord }: {
  item: ServiceCase; badgeClass: string; onRecord: () => void;
}) {
  const currency = item.quote?.currency;
  return (
    <section className={s.block} aria-label="Suivi financier">
      <div className={s.blockHead}>
        <h3>Suivi financier</h3>
        <div className={s.actions}>
          {item.finances.settled && <span className={badgeClass}>Soldé</span>}
          <button
            type="button"
            className={`${s.button} ${s.secondary} ${s.small}`}
            onClick={onRecord}
          >
            Enregistrer un versement
          </button>
        </div>
      </div>
      <div className={s.tiles}>
        <div className={s.tile}>
          <small>Apport reçu</small>
          <strong>{amount(item.finances.depositPaidMinor, currency)}</strong>
        </div>
        <div className={s.tile}>
          <small>Avance versée</small>
          <strong>{amount(item.finances.fundedMinor, currency)}</strong>
        </div>
        <div className={s.tile}>
          <small>Remboursé</small>
          <strong>{amount(item.finances.repaidMinor, currency)}</strong>
        </div>
        <div className={`${s.tile} ${s.tileStrong}`}>
          <small>Solde dû</small>
          <strong>{amount(item.finances.balanceMinor, currency)}</strong>
        </div>
      </div>
      {item.ledger.length ? (
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>Date</th>
                <th>Opération</th>
                <th>Référence</th>
                <th className={s.amount}>Montant</th>
              </tr>
            </thead>
            <tbody>
              {item.ledger.map((entry) => (
                <tr key={entry.id}>
                  <td>
                    {entry.createdAt
                      ? new Date(entry.createdAt).toLocaleDateString("fr-FR")
                      : "—"}
                  </td>
                  <td>{labels[entry.kind] ?? entry.kind}</td>
                  <td>{entry.reference}</td>
                  <td className={s.amount}>
                    {amount(entry.amountMinor, entry.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className={s.muted}>Aucun versement enregistré pour l’instant.</p>
      )}
    </section>
  );
}

/** Custody of the originals: what is expected, held, to return or returned. */
export function CustodyRegister({ item, badgeClass, onDone }: {
  item: ServiceCase; badgeClass: (status: string) => string; onDone: Done;
}) {
  const [send, state] = useProCaseActionMutation();
  const [error, setError] = useState("");
  return (
    <section className={s.block} aria-label="Registre des originaux">
      <h3>Registre des originaux</h3>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {item.documents.map((doc) => (
        <div key={doc.id} className={s.custody}>
          <div className={s.summary}>
            <strong>{doc.label}</strong>
            <span className={badgeClass(doc.status)}>
              {labels[doc.status] ?? doc.status}
            </span>
          </div>
          {(doc.storageLocation || doc.receipt || doc.returnReceipt) && (
            <p className={s.muted}>
              {[
                doc.storageLocation && `Lieu : ${doc.storageLocation}`,
                doc.receipt && `Reçu : ${doc.receipt}`,
                doc.returnReceipt && `Restitution : ${doc.returnReceipt}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
          {["expected", "release_ready"].includes(doc.status) && (
            <form
              className={s.form}
              onSubmit={async (event) => {
                event.preventDefault();
                setError("");
                const data = new FormData(event.currentTarget);
                const receiving = doc.status === "expected";
                try {
                  await send({
                    id: item.id,
                    action: `documents/${doc.id}`,
                    body: {
                      action: receiving ? "receive" : "return",
                      receipt: data.get("receipt"),
                      storageLocation: data.get("storageLocation") ?? undefined,
                    },
                  }).unwrap();
                  onDone(
                    receiving
                      ? `Garde enregistrée : ${doc.label}.`
                      : `Restitution confirmée : ${doc.label}.`,
                  );
                } catch (reason) {
                  setError(getApiErrorMessage(reason, FAILED));
                }
              }}
            >
              <div className={doc.status === "expected" ? s.columns : undefined}>
                {doc.status === "expected" && (
                  <label>
                    Lieu sécurisé de conservation
                    <input name="storageLocation" required maxLength={160} />
                  </label>
                )}
                <label>
                  Référence du reçu signé de{" "}
                  {doc.status === "expected" ? "remise" : "restitution"}
                  <input name="receipt" minLength={3} maxLength={300} required />
                </label>
              </div>
              <div className={s.actions}>
                <button
                  disabled={state.isLoading}
                  className={`${s.button} ${s.small}`}
                >
                  {doc.status === "expected"
                    ? "Enregistrer la garde"
                    : "Confirmer la restitution physique"}
                </button>
              </div>
            </form>
          )}
        </div>
      ))}
    </section>
  );
}
