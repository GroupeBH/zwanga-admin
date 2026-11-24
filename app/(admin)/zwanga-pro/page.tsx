"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import {
  useGetProAccessQuery,
  useGetProOverviewQuery,
  useGetProContractsQuery,
  useGetProApplicationsQuery,
  useGetProProductsQuery,
  useGetProContractQuery,
  useGetProApplicationQuery,
  useGetProReceiptsQuery,
  useReviewProApplicationMutation,
  useActivateProContractMutation,
  type ProReceipt,
} from "@/lib/features/assetCredits/proCreditApi";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import Dialog from "../terrain-agents/Dialog";
import shared from "../styles/page.module.css";
import styles from "../asset-credits/asset-credits.module.css";

const statuses: Record<string, string> = {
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
function fc(value: string) {
  const n = BigInt(value);
  return `${(n / 100n).toLocaleString("fr-FR")},${(n % 100n).toString().padStart(2, "0")} FC`;
}
function date(value: string) {
  return new Date(value).toLocaleDateString("fr-FR");
}
function Failure({ error }: { error: unknown }) {
  return error ? (
    <p className={styles.error} role="alert">
      {getApiErrorMessage(
        error,
        "Données indisponibles. Vérifiez les droits et le déploiement du module Zwanga Pro.",
      )}
    </p>
  ) : null;
}
function Pager({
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
function ApplicationDialog({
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
function ContractDialog({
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
export default function ZwangaProPage() {
  const [tab, setTab] = useState<"contracts" | "applications" | "catalogue">(
      "contracts",
    ),
    [after, setAfter] = useState<string>();
  const [selected, setSelected] = useState<{
    id: string;
    kind: "contract" | "application";
  } | null>(null);
  const access = useGetProAccessQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  const overview = useGetProOverviewQuery(undefined, {
    skip: !access.currentData?.overview,
  });
  const contracts = useGetProContractsQuery(after, {
      skip: tab !== "contracts",
    }),
    applications = useGetProApplicationsQuery(after, {
      skip: tab !== "applications",
    }),
    products = useGetProProductsQuery(after, { skip: tab !== "catalogue" });
  const current =
    tab === "contracts"
      ? contracts
      : tab === "applications"
        ? applications
        : products;
  function change(next: typeof tab) {
    setTab(next);
    setAfter(undefined);
  }
  return (
    <div className={shared.page}>
      <header className={shared.sectionHeader}>
        <div>
          <h1>Zwanga Pro</h1>
          <p>
            Documents, équipements et financements. Les crédits historiques
            restent séparés.
          </p>
        </div>
        <Link className={shared.secondaryButton} href="/asset-credits">
          Crédits matériels historiques
        </Link>
        <Link className={shared.secondaryButton} href="/zwanga-pro/catalogue">
          Gérer le catalogue et les tarifs
        </Link>
      </header>
      <Failure error={access.error || overview.error} />
      {overview.currentData && (
        <section className={shared.section}>
          <h2>Supervision comptable</h2>
          <div className={styles.summary}>
            <div>
              <span>Règlements à traiter</span>
              <strong>{overview.currentData.queue.pending}</strong>
            </div>
            <div>
              <span>En reprise</span>
              <strong>{overview.currentData.queue.retrying}</strong>
            </div>
            <div>
              <span>Plus ancienne attente</span>
              <strong>{overview.currentData.queue.oldestSeconds} s</strong>
            </div>
            <div>
              <span>Écarts (100 max.)</span>
              <strong>
                {overview.currentData.reconciliation.mismatches.length}
              </strong>
            </div>
          </div>
          <div className={shared.tableWrapper}>
            <table className={shared.table}>
              <thead>
                <tr>
                  <th>Créancier</th>
                  <th>État</th>
                  <th>Contrats</th>
                  <th>Financé</th>
                  <th>Réglé (paiements + remises)</th>
                  <th>Restant</th>
                </tr>
              </thead>
              <tbody>
                {overview.currentData.totals.map((t) => (
                  <tr key={`${t.creditorId}:${t.status}`}>
                    <td>{t.creditorId}</td>
                    <td>{statuses[t.status] || t.status}</td>
                    <td>{t.count}</td>
                    <td>{fc(t.principalMinor)}</td>
                    <td>{fc(t.paidMinor)}</td>
                    <td>{fc(t.remainingMinor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details>
            <summary>Dossiers en retard (100 premiers)</summary>
            {overview.currentData.overdue.map((r) => (
              <p key={r.id}>
                <button
                  className={styles.linkButton}
                  onClick={() => setSelected({ id: r.id, kind: "contract" })}
                >
                  {r.id}
                </button>{" "}
                : {r.overdueDays} jours
              </p>
            ))}
          </details>
        </section>
      )}
      <section className={shared.section}>
        <div className={shared.toolbar}>
          {(["contracts", "applications", "catalogue"] as const).map((t) => (
            <button
              key={t}
              className={
                tab === t ? shared.primaryButton : shared.secondaryButton
              }
              aria-pressed={tab === t}
              onClick={() => change(t)}
            >
              {t === "contracts"
                ? "Financements"
                : t === "applications"
                  ? "Demandes"
                  : "Catalogue"}
            </button>
          ))}
          <button
            className={shared.secondaryButton}
            disabled={current.isFetching}
            onClick={() => {
              void current.refetch();
              if (access.currentData?.overview) void overview.refetch();
            }}
          >
            Actualiser
          </button>
        </div>
        <Failure error={current.error} />
        {current.isFetching && <p role="status">Chargement…</p>}
        {current.currentData?.items.length === 0 && (
          <p>Aucun élément pour cette page.</p>
        )}
        {tab === "contracts" && contracts.currentData && (
          <div className={shared.tableWrapper}>
            <table className={shared.table}>
              <thead>
                <tr>
                  <th>Produit</th>
                  <th>État</th>
                  <th>Financé</th>
                  <th>Réglé (paiements + remises)</th>
                  <th>Détails</th>
                </tr>
              </thead>
              <tbody>
                {contracts.currentData.items.map((c) => (
                  <tr key={c.id}>
                    <td>{c.label}</td>
                    <td>{statuses[c.status] || c.status}</td>
                    <td>{fc(c.principalMinor)}</td>
                    <td>{fc(c.paidMinor)}</td>
                    <td>
                      <button
                        className={shared.secondaryButton}
                        onClick={() =>
                          setSelected({ id: c.id, kind: "contract" })
                        }
                      >
                        Consulter
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {tab === "applications" && applications.currentData && (
          <div className={shared.tableWrapper}>
            <table className={shared.table}>
              <thead>
                <tr>
                  <th>Conducteur</th>
                  <th>Date</th>
                  <th>État</th>
                  <th>Dossier</th>
                </tr>
              </thead>
              <tbody>
                {applications.currentData.items.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/users/${encodeURIComponent(r.driverId)}`}>
                        {r.driverId}
                      </Link>
                    </td>
                    <td>{date(r.createdAt)}</td>
                    <td>{statuses[r.status] || r.status}</td>
                    <td>
                      <button
                        className={shared.secondaryButton}
                        onClick={() =>
                          setSelected({ id: r.id, kind: "application" })
                        }
                      >
                        Examiner
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {tab === "catalogue" && products.currentData && (
          <>
            <p>
              Les nouvelles offres sont désactivées par défaut. Configuration et
              livraisons : API réservées aux agents habilités.
            </p>
            <div className={shared.tableWrapper}>
              <table className={shared.table}>
                <thead>
                  <tr>
                    <th>Produit</th>
                    <th>Prix</th>
                    <th>Frais</th>
                    <th>Stock</th>
                    <th>Disponible</th>
                  </tr>
                </thead>
                <tbody>
                  {products.currentData.items.map((p) => (
                    <tr key={p.id}>
                      <td>{p.name}</td>
                      <td>{fc(p.priceMinor)}</td>
                      <td>{fc(p.feeMinor)}</td>
                      <td>
                        {p.kind === "document"
                          ? "Sans objet"
                          : p.availableStock}
                      </td>
                      <td>{p.enabled ? "Oui" : "Non"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <Pager
          cursor={current.currentData?.nextCursor}
          busy={current.isFetching}
          onNext={setAfter}
          onReset={() => setAfter(undefined)}
        />
      </section>
      {selected?.kind === "application" && (
        <ApplicationDialog
          key={selected.id}
          id={selected.id}
          canReview={!!access.currentData?.review}
          onClose={() => setSelected(null)}
        />
      )}
      {selected?.kind === "contract" && (
        <ContractDialog
          key={selected.id}
          id={selected.id}
          canActivate={!!access.currentData?.activate}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
