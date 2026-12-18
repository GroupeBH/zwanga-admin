"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { CalendarClock, Copy, ExternalLink, MessageCircle, PackageX, Phone, UserRound } from "lucide-react";

import {
  ASSET_KIND_LABEL,
  CREDIT_STATUS_LABEL,
  formatFc,
  remainingMinor,
  useGetAssetCreditQuery,
} from "@/lib/features/assetCredits/assetCreditApi";
import {
  useApproveProRescheduleMutation,
  useGetProContractQuery,
  useProposeProRescheduleMutation,
  useUpdateProExecutionMutation,
  type ProDetail,
  type ProRescheduleProposal,
} from "@/lib/features/assetCredits/proCreditApi";
import {
  INSTALLMENT_STATE_LABEL,
  RECOVERY_STAGES,
  daysSince,
  installmentState,
  internationalDigits,
  overdueAmount,
  reminderMessage,
  reschedulePreview,
  type CreditSource,
  type InstallmentState,
  type RecoveryStage,
} from "@/lib/features/credit/recovery";
import { useGetUserDetailsQuery } from "@/lib/features/users/usersApi";
import { getApiErrorMessage, getApiErrorStatus } from "@/lib/utils/apiErrors";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { Skeleton } from "@/app/components/ui/Skeleton";

import Dialog from "../../terrain-agents/Dialog";
import shared from "../../styles/page.module.css";
import layout from "../../espaces-partenaires/partner-spaces.module.css";
import assetStyles from "../../asset-credits/asset-credits.module.css";
import styles from "./credits.module.css";
import { ContractDialog, statuses as PRO_STATUS } from "./ProDialogs";

export interface ProAccess {
  refundRead?: boolean;
  refundWrite?: boolean;
  overview: boolean;
  review: boolean;
  activate: boolean;
}

export interface PanelLate {
  daysLate: number;
  lateMinor: number | null;
  stage: RecoveryStage;
}

const shortDate = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("fr-FR") : "—");

/** Une erreur 4xx est définitive : un nouvel envoi recevra un nouvel identifiant d'opération. */
const definitive = (error: unknown) => [400, 401, 403, 404, 409, 422].includes(Number(getApiErrorStatus(error)));

/**
 * Identifiant d'opération conservé tant que le contenu envoyé ne change pas :
 * après une réponse incertaine, renvoyer la même chose ne crée pas un doublon.
 */
function useOperationId() {
  const current = useRef<{ key: string; id: string } | null>(null);
  return {
    for(payload: unknown) {
      const key = JSON.stringify(payload);
      if (current.current?.key !== key) current.current = { key, id: crypto.randomUUID() };
      return current.current.id;
    },
    reset() {
      current.current = null;
    },
  };
}

/* --- Panneau débiteur --------------------------------------------------- */

export function CreditPanel({
  driverId,
  contracts,
  late,
  access,
}: {
  driverId: string | null;
  contracts: { source: CreditSource; id: string; label?: string | null }[];
  late: PanelLate | null;
  access: ProAccess;
}) {
  const firstLabel = contracts.find((contract) => contract.label)?.label ?? null;
  return (
    <aside className={`${layout.details} ${styles.panel}`} aria-label="Dossier du débiteur">
      {driverId ? (
        <DebtorContact driverId={driverId} late={late} label={contracts.length === 1 ? firstLabel : null} />
      ) : (
        <p className={layout.note}>
          Le débiteur de ce contrat n’est pas indiqué par le serveur tant qu’il n’est pas en retard.
          Ouvrez le contrat complet pour le détail.
        </p>
      )}
      {late ? <StageGuide stage={late.stage} daysLate={late.daysLate} /> : null}
      <div className={styles.contracts}>
        <h4>{contracts.length > 1 ? `Contrats concernés (${contracts.length})` : "Contrat et échéancier"}</h4>
        {contracts.map((contract) =>
          contract.source === "team" ? (
            <TeamContract key={contract.id} id={contract.id} />
          ) : (
            <CatalogueContract key={contract.id} id={contract.id} access={access} />
          )
        )}
      </div>
    </aside>
  );
}

function DebtorContact({ driverId, late, label }: { driverId: string; late: PanelLate | null; label: string | null }) {
  const { currentData, isFetching, error } = useGetUserDetailsQuery(driverId);
  const user = currentData?.user;
  const name = user ? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || "Sans nom" : null;
  const digits = internationalDigits(user?.phone);
  const message = reminderMessage({
    firstName: user?.firstName,
    label,
    daysLate: late?.daysLate ?? 0,
    lateAmount: late?.lateMinor ? formatFc(late.lateMinor) : null,
  });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      notify("Message de rappel copié.", "success");
    } catch {
      notify("Copie impossible : sélectionnez le message et copiez-le à la main.", "error");
    }
  };

  return (
    <div className={styles.contact}>
      <div className={layout.detailsHeader}>
        <div>
          <small>Débiteur</small>
          <h3>{name ?? (isFetching ? "Chargement…" : `Conducteur ${driverId.slice(0, 8)}`)}</h3>
        </div>
        {late ? (
          <span className={`${shared.badge} ${late.stage.tone === "danger" ? shared.badgeDanger : shared.badgeWarning}`}>
            {late.daysLate ? `${late.daysLate} j de retard` : "Échéance du jour"}
          </span>
        ) : null}
      </div>
      {error ? <p className={layout.note}>Coordonnées indisponibles : ouvrez la fiche de la personne.</p> : null}
      {user ? (
        <p className={styles.contactLine}>
          <Phone size={14} aria-hidden="true" /> {user.phone || "Aucun téléphone"}
          {user.status === "suspended" || user.status === "inactive" ? (
            <span className={`${shared.badge} ${shared.badgeDanger}`}>
              Compte {user.status === "suspended" ? "suspendu" : "désactivé"} : ses trajets ne remboursent plus le crédit
            </span>
          ) : null}
        </p>
      ) : null}
      {late && late.lateMinor ? (
        <p className={styles.lateAmount}>
          Montant en retard : <strong>{formatFc(late.lateMinor)}</strong>
        </p>
      ) : null}
      <div className={styles.contactActions}>
        {user?.phone ? (
          <a className={shared.primaryButton} href={`tel:${user.phone.replace(/\s/g, "")}`}>
            <Phone size={16} aria-hidden="true" />
            Appeler
          </a>
        ) : null}
        {digits && late ? (
          <a
            className={shared.secondaryButton}
            href={`https://wa.me/${digits}?text=${encodeURIComponent(message)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle size={16} aria-hidden="true" />
            Rappel WhatsApp
          </a>
        ) : null}
        {late ? (
          <button type="button" className={shared.secondaryButton} onClick={copy}>
            <Copy size={16} aria-hidden="true" />
            Copier le rappel
          </button>
        ) : null}
        <Link className={shared.secondaryButton} href={`/users?fiche=${encodeURIComponent(driverId)}`}>
          <UserRound size={16} aria-hidden="true" />
          Fiche
        </Link>
      </div>
      {late ? (
        <details className={styles.message}>
          <summary>Voir le message de rappel</summary>
          <p>{message}</p>
        </details>
      ) : null}
    </div>
  );
}

function StageGuide({ stage, daysLate }: { stage: RecoveryStage; daysLate: number }) {
  return (
    <section className={styles.guide} aria-label="Démarche conseillée">
      <ol className={styles.ladder} aria-label="Paliers de relance">
        {RECOVERY_STAGES.map((item) => (
          <li key={item.id} className={item.id === stage.id ? styles.ladderCurrent : daysLate >= item.from ? styles.ladderPast : undefined}>
            <strong>{item.title}</strong>
            <small>{item.range}</small>
          </li>
        ))}
      </ol>
      <div>
        <h4>À faire maintenant : {stage.title.toLowerCase()}</h4>
        <p className={layout.note}>{stage.summary}</p>
      </div>
      <ol className={styles.steps}>
        {stage.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </section>
  );
}

/* --- Échéancier ---------------------------------------------------------- */

const STATE_TONE: Record<InstallmentState, string | undefined> = {
  paid: shared.badgeSuccess,
  partial: shared.badgeWarning,
  late: shared.badgeDanger,
  upcoming: undefined,
  undated: undefined,
};

export function ScheduleTable({
  rows,
}: {
  rows: { ordinal: number; dueAt: string | null; amountMinor: string | number; remainingMinor: string | number }[];
}) {
  const [expanded, setExpanded] = useState(false);
  const now = Date.now();
  const states = rows.map((row) => installmentState(row, now));
  // Par défaut : toutes les échéances en retard, puis les trois prochaines.
  let upcomingShown = 0;
  const visible = rows.filter((_, index) => {
    if (expanded) return true;
    if (states[index] === "late") return true;
    if (states[index] === "paid") return false;
    upcomingShown += 1;
    return upcomingShown <= 3;
  });
  const paidCount = states.filter((state) => state === "paid").length;
  return (
    <div className={styles.schedule}>
      <p className={styles.scheduleSummary}>
        <CalendarClock size={14} aria-hidden="true" /> {paidCount} échéance{paidCount > 1 ? "s" : ""} payée
        {paidCount > 1 ? "s" : ""} sur {rows.length}
      </p>
      <div className={shared.tableWrapper}>
        <table className={`${shared.table} ${styles.scheduleTable}`}>
          <thead>
            <tr>
              <th>N°</th>
              <th>Date</th>
              <th>Montant</th>
              <th>Reste</th>
              <th>État</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => {
              const state = installmentState(row, now);
              return (
                <tr key={row.ordinal}>
                  <td>{row.ordinal}</td>
                  <td>{row.dueAt ? shortDate(row.dueAt) : "À la remise"}</td>
                  <td>{formatFc(row.amountMinor)}</td>
                  <td>{formatFc(row.remainingMinor)}</td>
                  <td>
                    <span className={[shared.badge, STATE_TONE[state]].filter(Boolean).join(" ")}>
                      {INSTALLMENT_STATE_LABEL[state]}
                      {state === "late" && daysSince(row.dueAt, now) ? ` · ${daysSince(row.dueAt, now)} j` : ""}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > visible.length || expanded ? (
        <button type="button" className={assetStyles.linkButton} onClick={() => setExpanded((value) => !value)}>
          {expanded ? "Afficher seulement les retards et les prochaines échéances" : `Voir tout l’échéancier (${rows.length} échéances)`}
        </button>
      ) : null}
    </div>
  );
}

/* --- Offre de l'équipe (crédit matériel) --------------------------------- */

function TeamContract({ id }: { id: string }) {
  const { currentData: credit, error } = useGetAssetCreditQuery(id);
  if (error) return <p role="alert" className={layout.error}>{getApiErrorMessage(error, "Contrat indisponible.")}</p>;
  if (!credit) return <Skeleton height={160} radius="12px" />;
  const rows = credit.installments ?? [];
  const late = overdueAmount(rows);
  const rubric = credit.assetKind === "vehicle" ? "vehicules" : "equipements";
  return (
    <article className={styles.contract}>
      <header>
        <div>
          <small>{ASSET_KIND_LABEL[credit.assetKind] ?? "Bien"} · offre de l’équipe</small>
          <strong>{credit.label}</strong>
        </div>
        <span className={shared.badge}>{CREDIT_STATUS_LABEL[credit.status] ?? credit.status}</span>
      </header>
      <dl className={styles.amounts}>
        <div><dt>Total</dt><dd>{formatFc(credit.principalMinor)}</dd></div>
        <div><dt>Remboursé</dt><dd>{formatFc(credit.paidMinor)}</dd></div>
        <div><dt>Reste</dt><dd>{formatFc(remainingMinor(credit))}</dd></div>
        {late ? <div className={styles.amountLate}><dt>En retard</dt><dd>{formatFc(late)}</dd></div> : null}
      </dl>
      {rows.length ? (
        <ScheduleTable rows={rows} />
      ) : (
        <p className={layout.note}>Sans échéance à date fixe : le crédit se rembourse par retenue sur les trajets et versements volontaires.</p>
      )}
      <p className={layout.note}>
        Le rééchelonnement en ligne n’existe pas pour les offres de l’équipe : en cas d’accord, faire valider une nouvelle offre par le responsable crédit.
      </p>
      <Link className={shared.textLink} href={`/zwanga-services/${rubric}`}>
        Ouvrir dans {credit.assetKind === "vehicle" ? "Véhicules à crédit" : "Équipements"} <ExternalLink size={13} aria-hidden="true" />
      </Link>
    </article>
  );
}

/* --- Achat du catalogue (Zwanga Pro) ------------------------------------- */

function CatalogueContract({ id, access }: { id: string; access: ProAccess }) {
  const { currentData: contract, error } = useGetProContractQuery(id);
  const [dialog, setDialog] = useState<"reschedule" | "return" | "full" | null>(null);
  if (error) {
    return <p role="alert" className={layout.error}>{getApiErrorMessage(error, "Contrat indisponible : une habilitation Zwanga Pro est nécessaire.")}</p>;
  }
  if (!contract) return <Skeleton height={160} radius="12px" />;
  const late = overdueAmount(contract.installments);
  const proposals = contract.rescheduleProposals ?? [];
  const canPropose = contract.status === "active" && (access.overview || access.review);
  const canReturn = contract.deliveryState === "delivered" && ["accepted", "active", "settled"].includes(contract.status);
  return (
    <article className={styles.contract}>
      <header>
        <div>
          <small>Achat du catalogue · {PRO_STATUS[contract.deliveryState] ?? contract.deliveryState}</small>
          <strong>{contract.label}</strong>
        </div>
        <span className={shared.badge}>{PRO_STATUS[contract.status] ?? contract.status}</span>
      </header>
      <dl className={styles.amounts}>
        <div><dt>Financé</dt><dd>{formatFc(contract.principalMinor)}</dd></div>
        <div><dt>Réglé</dt><dd>{formatFc(contract.paidMinor)}</dd></div>
        <div><dt>Reste</dt><dd>{formatFc(contract.remainingMinor)}</dd></div>
        {late ? <div className={styles.amountLate}><dt>En retard</dt><dd>{formatFc(late)}</dd></div> : null}
      </dl>
      {contract.scheduleReviewRequired ? (
        <p role="alert" className={assetStyles.lateNotice}>
          Des remboursements ont été annulés après correction : l’échéancier doit être revu (proposer un nouvel échéancier).
        </p>
      ) : null}
      {contract.mandateRevokedAt ? (
        <p className={assetStyles.lateNotice}>La personne a révoqué son mandat de prélèvement le {shortDate(contract.mandateRevokedAt)}.</p>
      ) : null}
      {contract.installments.length ? <ScheduleTable rows={contract.installments} /> : <p className={layout.note}>Aucune échéance enregistrée.</p>}

      {proposals.length ? <Proposals proposals={proposals} canApprove={access.review} /> : null}

      <div className={styles.contractActions}>
        {canPropose ? (
          <button type="button" className={shared.secondaryButton} onClick={() => setDialog("reschedule")}>
            <CalendarClock size={16} aria-hidden="true" />
            Proposer un rééchelonnement
          </button>
        ) : null}
        {canReturn ? (
          <button type="button" className={shared.dangerButton} onClick={() => setDialog("return")}>
            <PackageX size={16} aria-hidden="true" />
            Constater la restitution du bien
          </button>
        ) : null}
        <button type="button" className={shared.secondaryButton} onClick={() => setDialog("full")}>
          Contrat complet et reçus
        </button>
      </div>

      {dialog === "reschedule" ? <RescheduleDialog contract={contract} onClose={() => setDialog(null)} /> : null}
      {dialog === "return" ? <ReturnDialog contract={contract} onClose={() => setDialog(null)} /> : null}
      {dialog === "full" ? <ContractDialog id={contract.id} canActivate={access.activate} onClose={() => setDialog(null)} /> : null}
    </article>
  );
}

function Proposals({ proposals, canApprove }: { proposals: ProRescheduleProposal[]; canApprove: boolean }) {
  const [approve, state] = useApproveProRescheduleMutation();
  const operation = useOperationId();
  const run = async (proposal: ProRescheduleProposal) => {
    const confirmed = await confirmAction({
      title: "Approuver ce rééchelonnement ?",
      message: `Le nouvel échéancier (${proposal.installments} ${proposal.period === "week" ? "semaines" : "mois"}) remplacera l’ancien. La personne l’a déjà accepté dans l’application.`,
      confirmLabel: "Approuver",
      tone: "default",
    });
    if (!confirmed) return;
    const mutationId = operation.for({ id: proposal.id });
    try {
      await approve({ rescheduleId: proposal.id, mutationId }).unwrap();
      operation.reset();
      notify("Rééchelonnement approuvé : le nouvel échéancier s’applique.", "success");
    } catch (error) {
      if (definitive(error)) operation.reset();
      notify(getApiErrorMessage(error, "Approbation non confirmée. Réessayez : la même opération sera vérifiée."), "error");
    }
  };
  return (
    <div className={styles.proposals}>
      <h5>Rééchelonnements proposés</h5>
      <ul>
        {proposals.map((proposal) => {
          const waitingDebtor = !proposal.consentedAt && !proposal.approvedAt;
          const waitingApproval = Boolean(proposal.consentedAt) && !proposal.approvedAt;
          return (
            <li key={proposal.id}>
              <div>
                <strong>
                  {proposal.installments} échéance{proposal.installments > 1 ? "s" : ""} par {proposal.period === "week" ? "semaine" : "mois"}
                </strong>
                <small>Proposé le {shortDate(proposal.createdAt)} · {proposal.reason}</small>
              </div>
              {proposal.approvedAt ? (
                <span className={`${shared.badge} ${shared.badgeSuccess}`}>Approuvé le {shortDate(proposal.approvedAt)}</span>
              ) : waitingDebtor ? (
                <span className={`${shared.badge} ${shared.badgeWarning}`}>En attente de l’accord de la personne</span>
              ) : waitingApproval && canApprove ? (
                <button type="button" className={shared.primaryButton} disabled={state.isLoading} onClick={() => void run(proposal)}>
                  Approuver
                </button>
              ) : (
                <span className={`${shared.badge} ${shared.badgeWarning}`}>Accepté, à approuver par un analyste</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function RescheduleDialog({ contract, onClose }: { contract: ProDetail; onClose: () => void }) {
  const [propose, { isLoading }] = useProposeProRescheduleMutation();
  const operation = useOperationId();
  const remaining = Number(contract.remainingMinor);
  const max = contract.snapshot.policy.rules?.maxInstallments ?? 120;
  const [count, setCount] = useState("");
  const [period, setPeriod] = useState<"week" | "month">("month");
  const [reason, setReason] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const installments = Number(count);
  const preview = reschedulePreview(remaining, installments);
  const valid = preview !== null && installments <= max && reason.trim().length >= 10;
  const unit = period === "week" ? "semaine" : "mois";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || isLoading) return;
    setFailure(null);
    const payload = { id: contract.id, installments, period, reason: reason.trim() };
    try {
      await propose({ ...payload, mutationId: operation.for(payload) }).unwrap();
      operation.reset();
      notify("Proposition envoyée : la personne doit l’accepter dans son application.", "success");
      onClose();
    } catch (error) {
      if (definitive(error)) operation.reset();
      setFailure(getApiErrorMessage(error, "Envoi non confirmé. Réessayez : la même proposition sera vérifiée, sans doublon."));
    }
  };

  return (
    <Dialog
      title="Proposer un rééchelonnement"
      busy={isLoading}
      onClose={onClose}
      description={`Étaler les ${formatFc(remaining)} restants sur un nouvel échéancier. La personne reçoit la proposition dans son application et doit l’accepter ; un analyste l’approuve ensuite ici.`}
    >
      <form className={assetStyles.form} onSubmit={submit}>
        {failure ? <p role="alert" className={layout.error}>{failure}</p> : null}
        <div className={assetStyles.grid}>
          <label className={assetStyles.field}>
            <span>Nombre d’échéances (1 à {max})</span>
            <input value={count} onChange={(event) => setCount(event.target.value)} inputMode="numeric" placeholder="Ex. : 6" />
          </label>
          <label className={assetStyles.field}>
            <span>Une échéance par</span>
            <select value={period} onChange={(event) => setPeriod(event.target.value as "week" | "month")}>
              <option value="month">Mois</option>
              <option value="week">Semaine</option>
            </select>
          </label>
        </div>
        {preview ? (
          <p className={assetStyles.notice}>
            {installments} échéance{installments > 1 ? "s" : ""} de {formatFc(preview.ordinary)} par {unit}
            {preview.last !== preview.ordinary ? `, la dernière de ${formatFc(preview.last)}` : ""}. Première échéance dans un{period === "week" ? "e semaine" : " mois"}.
          </p>
        ) : count ? (
          <p className={assetStyles.notice}>Indiquez un nombre d’échéances entre 1 et {max}.</p>
        ) : null}
        <label className={assetStyles.field}>
          <span>Motif (10 caractères minimum)</span>
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            maxLength={1000}
            placeholder="Ex. : baisse d’activité pendant 2 mois, accord trouvé par téléphone le 24/11."
          />
        </label>
        <p className={layout.note}>Le mandat de prélèvement de la personne doit couvrir la dernière échéance, sinon le serveur refusera l’approbation.</p>
        <div className={assetStyles.actions}>
          <button type="button" className={shared.secondaryButton} onClick={onClose} disabled={isLoading}>Annuler</button>
          <button type="submit" className={shared.primaryButton} disabled={!valid || isLoading}>
            {isLoading ? "Envoi…" : "Envoyer la proposition"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function ReturnDialog({ contract, onClose }: { contract: ProDetail; onClose: () => void }) {
  const [update, { isLoading }] = useUpdateProExecutionMutation();
  const operation = useOperationId();
  const [reason, setReason] = useState("");
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (reason.trim().length < 10 || isLoading) return;
    const confirmed = await confirmAction({
      title: "Constater la restitution ?",
      message: `Le bien « ${contract.label} » sera noté comme restitué. Les prélèvements automatiques s’arrêtent, mais les ${formatFc(contract.remainingMinor)} restants ne sont pas effacés.`,
      confirmLabel: "Constater la restitution",
      tone: "danger",
    });
    if (!confirmed) return;
    setFailure(null);
    const payload = { id: contract.id, status: "returned" as const, reason: reason.trim() };
    try {
      const result = await update({ ...payload, mutationId: operation.for(payload) }).unwrap();
      operation.reset();
      notify(
        result.financialReviewRequired
          ? "Restitution enregistrée. La comptabilité doit maintenant revoir le solde du contrat."
          : "Restitution enregistrée.",
        "success"
      );
      onClose();
    } catch (error) {
      if (definitive(error)) operation.reset();
      setFailure(getApiErrorMessage(error, "Enregistrement non confirmé. Réessayez : la même opération sera vérifiée."));
    }
  };

  return (
    <Dialog
      title="Constater la restitution du bien"
      compact
      busy={isLoading}
      onClose={onClose}
      description="À faire uniquement quand le bien est physiquement récupéré. Réservé aux agents habilités au stock ou au fournisseur."
    >
      <form className={assetStyles.form} onSubmit={submit}>
        {failure ? <p role="alert" className={layout.error}>{failure}</p> : null}
        <label className={assetStyles.field}>
          <span>Circonstances de la restitution (10 caractères minimum)</span>
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={4}
            maxLength={1000}
            placeholder="Ex. : bien rendu à l’agence Gombe le 24/11, état correct, bon de retour n° 0042."
          />
        </label>
        <div className={assetStyles.actions}>
          <button type="button" className={shared.secondaryButton} onClick={onClose} disabled={isLoading}>Annuler</button>
          <button type="submit" className={shared.dangerButton} disabled={reason.trim().length < 10 || isLoading}>
            {isLoading ? "Enregistrement…" : "Constater la restitution"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
