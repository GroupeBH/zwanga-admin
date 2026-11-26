"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { CarFront, HandCoins, PackageCheck, Plus, RefreshCw, Search, ShieldCheck, Smartphone } from "lucide-react";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { Skeleton } from "@/app/components/ui/Skeleton";
import {
  ASSET_KIND_LABEL, CREDIT_STATUS_LABEL, ENTRY_KIND_LABEL, REQUEST_STATUS_LABEL, formatFc, parseCreditRate, remainingMinor,
  useActivateAssetCreditMutation, useGetAssetCreditAccessQuery, useGetAssetCreditQuery, useGetAssetCreditRequestsQuery,
  useGetAssetCreditsQuery, useGetDriverPublicProfileQuery, useOfferAssetCreditMutation, useGetAssetProductsQuery,
  type AssetCredit, type AssetCreditStatus, type AssetKind, type OfferAssetCreditPayload,
} from "@/lib/features/assetCredits/assetCreditApi";
import { useGetUsersQuery } from "@/lib/features/users/usersApi";
import { getApiErrorMessage, isMissingRouteError } from "@/lib/utils/apiErrors";
import Dialog from "../terrain-agents/Dialog";
import shared from "../styles/page.module.css";
import layout from "../espaces-partenaires/partner-spaces.module.css";
import styles from "./asset-credits.module.css";
import { prepareCreditCost } from '@/lib/credit-cost';
import { ContractCosts } from '@/lib/features/assetCredits/ContractCosts';
import { useGetProProductsQuery, type ProPage, type ProProduct } from "@/lib/features/assetCredits/proCreditApi";
import { teamLateContract } from "@/lib/features/credit/recovery";

/* Un même espace de travail pour deux rubriques de Zwanga Services : les
   équipements (téléphones, casques, traceurs, matériel de livraison) et les
   véhicules. Chaque rubrique ne montre que ses biens. */
export type AssetScope = "equipment" | "vehicle";

const SCOPE: Record<AssetScope, { title: string; description: string; kinds: AssetKind[]; catalogueKinds: string[]; empty: string }> = {
  equipment: {
    title: "Équipements à crédit",
    description: "Téléphones, casques, traceurs GPS et matériel de livraison financés pour les conducteurs : candidatures, offres, remise du matériel et remboursements.",
    kinds: ["phone", "helmet", "gps_tracker", "delivery_equipment", "equipment"],
    catalogueKinds: ["phone", "equipment"],
    empty: "Aucun équipement financé pour le moment.",
  },
  vehicle: {
    title: "Véhicules à crédit",
    description: "Voitures, motos et tricycles financés pour les conducteurs : candidatures, offres, remise du véhicule et remboursements.",
    kinds: ["vehicle"],
    catalogueKinds: ["vehicle"],
    empty: "Aucun véhicule financé pour le moment.",
  },
};

const SERVER_PENDING = "Le serveur Zwanga ne propose pas encore le crédit matériel : la mise à jour « crédit matériel » du backend doit d’abord être déployée.";
const TERMS_MIN = 50;
const STATUS_TONE: Record<AssetCreditStatus, string> = {
  offered: shared.badgeWarning, accepted: shared.badgeWarning, active: shared.badgeSuccess, settled: shared.badgeSuccess, declined: shared.badgeDanger, cancelled: shared.badgeDanger,
};
const date = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("fr-FR") : "—");
const errorText = (failure: unknown, fallback: string) => (isMissingRouteError(failure) ? SERVER_PENDING : getApiErrorMessage(failure, fallback));

export function DriverName({ id, withLink = true }: { id: string; withLink?: boolean }) {
  const { data, isError } = useGetDriverPublicProfileQuery(id);
  const name = [data?.firstName, data?.lastName].filter(Boolean).join(" ");
  const label = name || (isError ? `Conducteur ${id.slice(0, 8)}` : "…");
  return withLink ? <Link href={`/users/${id}`} className={layout.nameButton}>{label}</Link> : <>{label}</>;
}

function termsTemplate(label: string, amountMinor: number | null, policyText: string, rate: number | null) {
  return [
    `Bien financé : ${label.trim() || "…"}. Préciser son état, les accessoires et les conditions de remise.`,
    `Total à rembourser au titre du contrat : ${amountMinor ? formatFc(amountMinor) : "… FC"}.`,
    `Taux de remboursement de ce contrat : ${rate === null ? "…" : rate / 100} % des revenus éligibles, en plus de la commission Zwanga et des autres crédits.`,
    `Remboursement : ${policyText}`,
    "Le détail du prix, des frais et des échéances minimums éventuelles est affiché avec cette offre. Les retenues sur les trajets et les versements depuis le solde comptent dans ces minimums. Aucun prélèvement automatique à date fixe.",
  ].join("\n");
}

function OfferDialog({ driver, policyText, onClose, kinds = Object.keys(ASSET_KIND_LABEL) as AssetKind[] }: { driver: { id: string; assetKind?: AssetKind } | null; policyText: string; onClose: () => void; kinds?: AssetKind[] }) {
  const [offer, { isLoading }] = useOfferAssetCreditMutation();
  const mutationId = useRef(crypto.randomUUID());
  const lock = useRef(false);
  const submitted = useRef<OfferAssetCreditPayload | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const products = useGetAssetProductsQuery(undefined, { refetchOnMountOrArgChange: true });
  const [assetKind, setAssetKind] = useState<AssetKind>(driver?.assetKind ?? kinds[0] ?? 'phone');
  const [rate, setRate] = useState('');
  const [driverId, setDriverId] = useState(driver?.id ?? "");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [fee, setFee] = useState('');
  const [count, setCount] = useState('');
  const [period, setPeriod] = useState<'week' | 'month'>('month');
  const [terms, setTerms] = useState("");
  const [reference, setReference] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const users = useGetUsersQuery({ search: term, role: "driver", limit: 6 }, { skip: !!driver || term.trim().length < 2 });
  const cost = prepareCreditCost(amount, fee, count, period);
  const principalMinor = cost?.principalMinor ?? null;
  const repaymentBps = parseCreditRate(rate);
  const productEnabled = !products.isError && products.currentData?.items.some(p => p.kind === assetKind && p.enabled) === true;
  const ready = productEnabled && !!driverId && label.trim().length >= 3 && principalMinor !== null && repaymentBps !== null && terms.trim().length >= TERMS_MIN && reference.trim().length >= 3;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if ((!ready && !submitted.current) || lock.current) return;
    lock.current = true;
    setFailure(null);
    try {
      submitted.current ??= { mutationId: mutationId.current, driverId, assetKind, label: label.trim(), ...cost!, repaymentBps: repaymentBps!, terms: terms.trim(), validationReference: reference.trim() };
      await offer(submitted.current).unwrap();
      notify("Offre envoyée : le conducteur doit l’accepter dans l’application Zwanga.", "success");
      onClose();
    } catch (problem) {
      const status = (problem as { status?: unknown })?.status;
      const definitive = typeof status === 'number' && [400, 401, 403, 404, 409, 422, 429].includes(status);
      if (definitive) submitted.current = null;
      setUncertain(!definitive);
      // Même identifiant d'opération au prochain envoi : un renvoi identique ne crée pas de second contrat.
      setFailure(errorText(problem, "Offre non confirmée. Consultez les contrats avant de réessayer."));
    } finally {
      lock.current = false;
    }
  }

  return (
    <Dialog title="Proposer un bien à crédit" busy={isLoading} onClose={onClose}
      description="Le conducteur voit le prix et le taux dans Services → Acheter à crédit. Son accord et la remise du bien sont nécessaires avant tout prélèvement.">
      <form className={styles.form} onSubmit={submit}>
        {failure && <p role="alert" className={layout.error}>{failure}</p>}
        {uncertain && <p role="status">Résultat incertain : les champs restent figés pour vérifier le même envoi sans créer une autre offre.</p>}
        <fieldset disabled={isLoading || uncertain} className={styles.fieldset}>
        <legend>Offre de financement</legend>
        <fieldset className={styles.fieldset}>
          <legend>Conducteur</legend>
          {driver ? <p className={styles.chosen}><DriverName id={driver.id} withLink={false} /> <small>{driver.id}</small></p> : (
            <>
              <div className={styles.searchRow}>
                <label className={styles.searchField}><span className="sr-only">Rechercher un conducteur vérifié</span><Search size={16} aria-hidden="true" />
                  <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nom ou téléphone d’un conducteur vérifié"
                    onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); setTerm(search.trim()); } }} />
                </label>
                <button type="button" className={shared.secondaryButton} disabled={search.trim().length < 2} onClick={() => setTerm(search.trim())}>Chercher</button>
              </div>
              {users.isFetching && <Skeleton height={60} radius="10px" />}
              {users.data && !users.data.users.length && <p className={layout.note}>Aucun conducteur vérifié ne correspond.</p>}
              {!users.isFetching && !!users.data?.users.length && (
                <div className={styles.options} role="radiogroup" aria-label="Conducteur">
                  {users.data.users.map((user) => (
                    <label key={user.id} className={`${styles.option} ${driverId === user.id ? styles.optionSelected : ""}`}>
                      <input type="radio" name="driver" checked={driverId === user.id} onChange={() => setDriverId(user.id)} />
                      <span><strong>{user.firstName} {user.lastName}</strong><small>{user.phone}{user.hasApprovedKyc === false ? " · identité non vérifiée" : ""}</small></span>
                    </label>
                  ))}
                </div>
              )}
            </>
          )}
        </fieldset>
        <div className={styles.grid}>
          <label className={styles.field}><span>Type de bien</span><select value={assetKind} onChange={event => setAssetKind(event.target.value as AssetKind)}>
            {kinds.map(kind => <option key={kind} value={kind} disabled={!products.currentData?.items.some(p => p.kind === kind && p.enabled)}>{ASSET_KIND_LABEL[kind]}</option>)}
          </select></label>
          <label className={styles.field}><span>Bien financé · modèle</span><input value={label} onChange={(event) => setLabel(event.target.value)} maxLength={120} placeholder="Modèle et caractéristiques" /></label>
          <label className={styles.field}><span>Prix du bien (FC)</span><input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" placeholder="350000" /></label>
          <label className={styles.field}><span>Frais de crédit fixes (FC)</span><input value={fee} onChange={event => setFee(event.target.value)} inputMode="decimal" placeholder="0 si aucun frais" /></label>
        </div>
        <div className={styles.grid}>
          <label className={styles.field}><span>Nombre d’échéances minimums (facultatif)</span><input value={count} onChange={event => setCount(event.target.value)} inputMode="numeric" placeholder="Vide : sans minimum périodique" /></label>
          <label className={styles.field}><span>Périodicité après remise</span><select value={period} onChange={event => setPeriod(event.target.value as 'week' | 'month')}><option value="month">Mois</option><option value="week">Semaine</option></select></label>
        </div>
        {!cost && <p className={styles.notice}>Renseignez le prix et les frais (0 si aucun), avec au plus une décimale. Si prévu : de 1 à 120 échéances.</p>}
        {cost && <p className={styles.notice}>Prix {formatFc(cost.cashPriceMinor)} + frais fixes {formatFc(cost.creditFeeMinor)} = total {formatFc(cost.principalMinor)}.
          {cost.installmentCount ? ` ${cost.installmentCount} échéances : ${formatFc(Math.floor(cost.principalMinor / 10 / cost.installmentCount) * 10)} par ${period === 'week' ? 'semaine' : 'mois'}, dernière ${formatFc(cost.principalMinor - Math.floor(cost.principalMinor / 10 / cost.installmentCount) * 10 * (cost.installmentCount - 1))}. Première échéance une ${period === 'week' ? 'semaine' : 'période mensuelle'} après remise effective.` : ' Sans échéance minimum à date fixe.'}
          {' '}Les remboursements déjà effectués comptent dans les minimums ; seul le manque reste à compléter.</p>}
        <label className={styles.field}><span>Remboursement de ce crédit (%)</span><input value={rate} onChange={event => setRate(event.target.value)} inputMode="decimal" placeholder="À définir pour cette offre" />
          <small>De 0,01 % à 95 %. S’ajoute aux autres crédits et aux 5 % de commission.</small></label>
        {principalMinor !== null && repaymentBps !== null && <p className={styles.notice}>Le conducteur doit rembourser {formatFc(principalMinor)} au total, à raison de {repaymentBps / 100} % des revenus éligibles. La commission Zwanga ne rembourse pas le crédit. La durée varie avec ses revenus et ses versements.</p>}
        <div className={styles.field}>
          <span className={styles.labelRow}><label htmlFor="asset-credit-terms">Conditions du contrat</label><button type="button" className={styles.linkButton} onClick={() => setTerms(termsTemplate(label, principalMinor, policyText, repaymentBps))}>Remplir avec le modèle</button></span>
          <textarea id="asset-credit-terms" value={terms} onChange={(event) => setTerms(event.target.value)} rows={7} maxLength={12000} aria-describedby="asset-credit-terms-hint" />
          <small id="asset-credit-terms-hint">{terms.trim().length < TERMS_MIN ? `${TERMS_MIN} caractères au moins (${terms.trim().length}).` : `${terms.trim().length}/12000 · le conducteur accepte ce texte tel quel.`}</small>
        </div>
        <label className={styles.field}><span>Référence de validation</span><input value={reference} onChange={(event) => setReference(event.target.value)} maxLength={160} placeholder="Comité crédit du 14/11, dossier 2026-031" />
          <small>Décision interne qui autorise ce financement. Elle n’est pas montrée au conducteur.</small></label>
        {!productEnabled && <p role="alert" className={styles.notice}>Ce type de bien n’est pas disponible, ou le catalogue n’a pas pu être chargé.</p>}
        </fieldset>
        <div className={styles.actions}>
          <button type="button" className={shared.secondaryButton} onClick={onClose} disabled={isLoading}>Annuler</button>
          <button type="submit" className={shared.primaryButton} disabled={(!ready && !uncertain) || isLoading}><HandCoins size={16} aria-hidden="true" />{isLoading ? "Envoi…" : uncertain ? "Vérifier le même envoi" : "Envoyer l’offre"}</button>
        </div>
      </form>
    </Dialog>
  );
}

function ActivateDialog({ credit, onClose }: { credit: AssetCredit; onClose: () => void }) {
  const [activate, { isLoading }] = useActivateAssetCreditMutation();
  const [delivery, setDelivery] = useState("");
  const [asset, setAsset] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const ready = delivery.trim().length >= 3 && asset.trim().length >= 3;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    setFailure(null);
    try {
      await activate({ id: credit.id, deliveryReference: delivery.trim(), assetReference: asset.trim() }).unwrap();
      notify("Remise enregistrée : le remboursement commence aux prochains trajets.", "success");
      onClose();
    } catch (problem) {
      setFailure(errorText(problem, "Remise non confirmée. Actualisez le contrat."));
    }
  }
  return (
    <Dialog title={`Remettre « ${credit.label} »`} compact busy={isLoading} onClose={onClose}
      description="À enregistrer seulement quand le conducteur a reçu le bien. Les remboursements commencent ensuite, jamais sur les gains passés.">
      <form className={styles.form} onSubmit={submit}>
        {failure && <p role="alert" className={layout.error}>{failure}</p>}
        <label className={styles.field}><span>Identifiant du bien · série, IMEI ou châssis</span><input value={asset} onChange={(event) => setAsset(event.target.value)} maxLength={160} placeholder="Identifiant unique du bien remis" />
          <small>Un même bien ne peut être financé qu’une fois.</small></label>
        <label className={styles.field}><span>Preuve de remise</span><input value={delivery} onChange={(event) => setDelivery(event.target.value)} maxLength={160} placeholder="Bon de remise signé n° 0187, agence Gombe" /></label>
        <div className={styles.actions}>
          <button type="button" className={shared.secondaryButton} onClick={onClose} disabled={isLoading}>Annuler</button>
          <button type="submit" className={shared.primaryButton} disabled={!ready || isLoading}><PackageCheck size={16} aria-hidden="true" />{isLoading ? "Envoi…" : "Enregistrer la remise"}</button>
        </div>
      </form>
    </Dialog>
  );
}

function CreditDetail({ id, canManage }: { id: string; canManage: boolean }) {
  const { currentData: credit, isFetching, error } = useGetAssetCreditQuery(id);
  const [activating, setActivating] = useState(false);
  if (error) return <aside className={layout.details}><p role="alert" className={layout.error}>{errorText(error, "Contrat indisponible.")}</p></aside>;
  if (!credit || credit.id !== id) return <aside className={layout.details}><Skeleton height={260} radius="12px" /></aside>;
  const principal = Number(credit.principalMinor);
  const paid = Number(credit.paidMinor);
  const progress = principal ? Math.min(100, Math.round((paid / principal) * 100)) : 0;
  return (
    <aside className={layout.details} aria-label={`Contrat ${credit.label}`} aria-busy={isFetching}>
      <div className={layout.detailsHeader}>
        <div><small>{ASSET_KIND_LABEL[credit.assetKind]} à crédit</small><h3>{credit.label}</h3></div>
        <span className={`${shared.badge} ${STATUS_TONE[credit.status]}`}>{CREDIT_STATUS_LABEL[credit.status]}</span>
      </div>
      <div className={styles.progress}>
        <div className={styles.progressBar} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="Part remboursée"><span style={{ width: `${progress}%` }} /></div>
        <p><strong>{formatFc(paid)}</strong> remboursés sur {formatFc(principal)} · reste <strong>{formatFc(remainingMinor(credit))}</strong></p>
        {Number(credit.dueMinor) > 0 && <p className={styles.due}>Dont {formatFc(credit.dueMinor)} non prélevés après des trajets cash, dus par le conducteur.</p>}
      </div>
      <dl className={layout.facts}>
        <div><dt>Conducteur</dt><dd><DriverName id={credit.driverId} /></dd></div>
        <div><dt>Offre créée</dt><dd>{date(credit.createdAt)}</dd></div>
        <div><dt>Accepté</dt><dd>{date(credit.acceptedAt)}</dd></div>
        <div><dt>Remis</dt><dd>{date(credit.activatedAt)}</dd></div>
        <div><dt>Validation</dt><dd className={layout.identifier}>{credit.validationReference ?? "—"}</dd></div>
        <div><dt>Bien remis</dt><dd className={layout.identifier}>{credit.assetReference ?? "—"}</dd></div>
        <div><dt>Preuve de remise</dt><dd className={layout.identifier}>{credit.deliveryReference ?? "—"}</dd></div>
        <div><dt>Commission Zwanga</dt><dd>{credit.commissionBps / 100} % (ne rembourse pas le crédit)</dd></div>
        <div><dt>Remboursement</dt><dd>{credit.policyVersion === 'asset-credit-v1' ? '5 % partagés entre les anciens contrats' : `${credit.repaymentBps / 100} % pour ce contrat`}</dd></div>
        {credit.totalRepaymentBps !== undefined && <div><dt>Tous les crédits du conducteur</dt><dd>{credit.totalRepaymentBps / 100} % + {credit.commissionBps / 100} % de commission</dd></div>}
      </dl>
      <ContractCosts credit={credit} />
      {credit.status === "offered" && <p className={layout.note}>En attente de l’accord du conducteur dans l’application. Il doit avoir une identité vérifiée.</p>}
      {credit.status === "accepted" && (canManage
        ? <button type="button" className={shared.primaryButton} onClick={() => setActivating(true)}><PackageCheck size={16} aria-hidden="true" />Enregistrer la remise du bien</button>
        : <p className={layout.note}>Accepté : un super administrateur enregistre la remise du bien.</p>)}
      <details className={layout.block}><summary className={styles.disclosure}>{credit.status === "offered" ? "Conditions proposées" : "Conditions du contrat"}</summary><p className={styles.terms}>{credit.terms}</p></details>
      <div className={layout.block}>
        <h4>Mouvements</h4>
        {!credit.entries.length ? <p className={layout.note}>Aucun remboursement pour le moment.</p> : (
          <ul>
            {credit.entries.map((entry) => (
              <li key={entry.id}>
                <span><span>{ENTRY_KIND_LABEL[entry.kind] ?? entry.kind}</span><small>{new Date(entry.createdAt).toLocaleString("fr-FR")}</small></span>
                <span className={styles.amounts}>
                  {Number(entry.amountMinor) !== 0 && <strong>{Number(entry.amountMinor) > 0 ? "" : "−"}{formatFc(Math.abs(Number(entry.amountMinor)))}</strong>}
                  {Number(entry.dueDeltaMinor) !== 0 && <small>{Number(entry.dueDeltaMinor) > 0 ? "dû +" : "dû −"}{formatFc(Math.abs(Number(entry.dueDeltaMinor)))}</small>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {activating && <ActivateDialog credit={credit} onClose={() => setActivating(false)} />}
    </aside>
  );
}

export default function AssetCreditsWorkspace({ scope }: { scope: AssetScope }) {
  const config = SCOPE[scope];
  const access = useGetAssetCreditAccessQuery();
  const canRead = !!access.data?.canRead;
  const canManage = !!access.data?.canManage;
  const requests = useGetAssetCreditRequestsQuery(undefined, { skip: !canRead, pollingInterval: 120_000, refetchOnFocus: true });
  const credits = useGetAssetCreditsQuery(undefined, { skip: !canRead, pollingInterval: 120_000, refetchOnFocus: true });
  const [tab, setTab] = useState<"requests" | "credits" | "catalogue">("requests");
  const [catalogueAfter, setCatalogueAfter] = useState<string>();
  const catalogue = useGetProProductsQuery(catalogueAfter, { skip: tab !== "catalogue" });
  const [statusFilter, setStatusFilter] = useState<AssetCreditStatus | "ALL">("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [offering, setOffering] = useState<{ id: string; assetKind: AssetKind } | null | false>(false);

  if (access.isLoading) return <div className={shared.page}><Skeleton height={32} width={260} /><Skeleton height={240} radius="var(--radius-lg)" /></div>;
  if (access.error && isMissingRouteError(access.error)) return <div className={shared.page}><h1>{config.title}</h1><p role="alert" className={layout.error}>{SERVER_PENDING}</p></div>;
  if (!canRead) return <div className={shared.page}><h1>{config.title}</h1><section className={shared.section}>
    <ShieldCheck size={24} aria-hidden="true" /><h2>Accès réservé</h2><p className={shared.mutedText}>Cette page est réservée aux administrateurs Zwanga.</p>
  </section></div>;

  const inScope = (kind: AssetKind) => config.kinds.includes(kind);
  const requestItems = (requests.data?.items ?? []).filter((request) => inScope(request.assetKind));
  const creditItems = (credits.data?.items ?? []).filter((credit) => inScope(credit.assetKind));
  const lateCount = creditItems.filter((credit) => teamLateContract(credit)).length;
  const pendingRequests = requestItems.filter((request) => request.status === "submitted");
  const visibleCredits = creditItems.filter((credit) => statusFilter === "ALL" || credit.status === statusFilter);
  const selected = visibleCredits.find((credit) => credit.id === selectedId) ?? visibleCredits[0];
  const outstanding = creditItems.filter((credit) => credit.status === "active").reduce((sum, credit) => sum + remainingMinor(credit), 0);
  const policyText = credits.data?.policyText ?? "";

  async function startOffer(driverId: string, assetKind: AssetKind) {
    const already = creditItems.find((credit) => credit.driverId === driverId && ["offered", "accepted"].includes(credit.status));
    if (already && !(await confirmAction({ title: "Une offre est déjà en cours", message: `Ce conducteur a déjà « ${already.label} » (${CREDIT_STATUS_LABEL[already.status].toLowerCase()}). Proposer une autre offre ?`, confirmLabel: "Proposer quand même" }))) return;
    setOffering({ id: driverId, assetKind });
  }

  return (
    <div className={shared.page}>
      <header className={layout.header}>
        <div><h1>{config.title}</h1><p className={shared.mutedText}>{config.description}</p></div>
        <div className={styles.headerActions}>
          <Link href="/zwanga-services/credits" className={shared.secondaryButton}>Échéances et impayés</Link>
          <button type="button" className={shared.secondaryButton} onClick={() => { void requests.refetch(); void credits.refetch(); }} disabled={requests.isFetching || credits.isFetching}><RefreshCw size={16} aria-hidden="true" />Actualiser</button>
          {canManage && <button type="button" className={shared.primaryButton} onClick={() => setOffering(null)} disabled={!credits.data}><Plus size={16} aria-hidden="true" />Nouvelle offre</button>}
        </div>
      </header>
      <div className={styles.summary}>
        <div><span>Candidatures à étudier</span><strong>{pendingRequests.length}</strong></div>
        <div><span>Offres sans réponse</span><strong>{creditItems.filter((credit) => credit.status === "offered").length}</strong></div>
        <div><span>Biens à remettre</span><strong>{creditItems.filter((credit) => credit.status === "accepted").length}</strong></div>
        <div><span>Restant à rembourser</span><strong>{formatFc(outstanding)}</strong></div>
      </div>
      {lateCount > 0 && <p role="note" className={styles.lateNotice}>{lateCount} contrat{lateCount > 1 ? "s ont" : " a"} une échéance en retard. <Link href="/zwanga-services/credits" className={shared.textLink}>Voir les débiteurs et les actions à mener</Link></p>}
      {(requests.error || credits.error) && <p role="alert" className={layout.error}>{errorText(requests.error ?? credits.error, "Chargement impossible.")}</p>}
      {!canManage && <p className={layout.note}>Lecture seule : l’émission d’offres et la remise du matériel sont réservées aux super administrateurs.</p>}

      <div className={shared.subTabs} role="tablist" aria-label={config.title}>
        <button type="button" role="tab" aria-selected={tab === "requests"} className={tab === "requests" ? shared.subTabActive : shared.subTab} onClick={() => setTab("requests")}>Candidatures {pendingRequests.length ? `(${pendingRequests.length})` : ""}</button>
        <button type="button" role="tab" aria-selected={tab === "credits"} className={tab === "credits" ? shared.subTabActive : shared.subTab} onClick={() => setTab("credits")}>Contrats ({creditItems.length})</button>
        <button type="button" role="tab" aria-selected={tab === "catalogue"} className={tab === "catalogue" ? shared.subTabActive : shared.subTab} onClick={() => setTab("catalogue")}>Catalogue</button>
      </div>

      {tab === "requests" && (
        <section className={shared.section}>
          <div className={shared.sectionHeader}><div><h2>Candidatures des conducteurs</h2><p className={shared.mutedText}>Demandes envoyées depuis l’application. Une offre clôt la candidature.</p></div>{scope === "vehicle" ? <CarFront size={24} aria-hidden="true" /> : <Smartphone size={24} aria-hidden="true" />}</div>
          {requests.isLoading ? <Skeleton height={180} radius="var(--radius-lg)" /> : !requestItems.length ? <p className={layout.empty}>Aucune candidature pour le moment.</p> : (
            <div className={shared.tableWrapper}><table className={shared.table}>
              <thead><tr><th>Conducteur</th><th>Matériel</th><th>Message</th><th>Reçue le</th><th>Statut</th><th /></tr></thead>
              <tbody>{requestItems.map((request) => (
                <tr key={request.id}>
                  <td><DriverName id={request.driverId} /></td>
                  <td>{ASSET_KIND_LABEL[request.assetKind] ?? request.assetKind}</td>
                  <td className={styles.notes}>{request.notes || <span className={shared.mutedText}>—</span>}</td>
                  <td>{date(request.createdAt)}</td>
                  <td><span className={`${shared.badge} ${request.status === "submitted" ? shared.badgeWarning : shared.badgeSuccess}`}>{REQUEST_STATUS_LABEL[request.status] ?? request.status}</span></td>
                  <td>{canManage && request.status === "submitted" && <button type="button" className={shared.secondaryButton} onClick={() => void startOffer(request.driverId, request.assetKind)} disabled={!credits.data}>Préparer une offre</button>}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
          {requestItems.length >= 100 && <p className={layout.note}>Les 100 candidatures les plus récentes sont affichées.</p>}
        </section>
      )}

      {tab === "credits" && (
        <section className={shared.section}>
          <div className={shared.sectionHeader}><div><h2>Contrats</h2><p className={shared.mutedText}>Montants issus du contrat, jamais recalculés à partir d’une page.</p></div><HandCoins size={24} aria-hidden="true" /></div>
          <div className={layout.filters}>
            <label className={styles.statusFilter}>Statut<select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value as AssetCreditStatus | "ALL"); setSelectedId(null); }}>
              <option value="ALL">Tous</option>
              {(Object.keys(CREDIT_STATUS_LABEL) as AssetCreditStatus[]).map((status) => <option key={status} value={status}>{CREDIT_STATUS_LABEL[status]}</option>)}
            </select></label>
          </div>
          {credits.isLoading ? <Skeleton height={220} radius="var(--radius-lg)" /> : !visibleCredits.length ? <p className={layout.empty}>{creditItems.length ? "Aucun contrat dans ce statut." : config.empty}</p> : (
            <div className={layout.content}>
              <div className={shared.tableWrapper}><table className={`${shared.table} ${styles.table}`}>
                <thead><tr><th>Matériel</th><th>Conducteur</th><th>Remboursé</th><th>Reste</th><th>Statut</th></tr></thead>
                <tbody>{visibleCredits.map((credit) => (
                  <tr key={credit.id} className={selected?.id === credit.id ? layout.selectedRow : undefined}>
                    <td><button type="button" className={layout.nameButton} aria-pressed={selected?.id === credit.id} onClick={() => setSelectedId(credit.id)}>{credit.label}</button><small className={layout.legalType}>{formatFc(credit.principalMinor)} · {date(credit.createdAt)}</small></td>
                    <td><DriverName id={credit.driverId} /></td>
                    <td>{formatFc(credit.paidMinor)}</td>
                    <td>{formatFc(remainingMinor(credit))}{Number(credit.dueMinor) > 0 && <small className={styles.dueSmall}>dont {formatFc(credit.dueMinor)} dû</small>}<LateHint credit={credit} /></td>
                    <td><span className={`${shared.badge} ${STATUS_TONE[credit.status]}`}>{CREDIT_STATUS_LABEL[credit.status]}</span></td>
                  </tr>
                ))}</tbody>
              </table></div>
              {selected && <CreditDetail id={selected.id} canManage={canManage} />}
            </div>
          )}
        </section>
      )}

      {tab === "catalogue" && <CatalogueSection kinds={config.catalogueKinds} after={catalogueAfter} onPage={setCatalogueAfter} query={catalogue} />}

      {offering !== false && credits.data && <OfferDialog driver={offering} kinds={config.kinds} policyText={policyText} onClose={() => setOffering(false)} />}
    </div>
  );
}

function LateHint({ credit }: { credit: AssetCredit }) {
  const late = teamLateContract(credit);
  if (!late) return null;
  return <small className={styles.dueSmall}>En retard : {formatFc(late.lateMinor ?? 0)}{late.daysLate ? ` depuis ${late.daysLate} j` : ""}</small>;
}

function CatalogueSection({ kinds, after, onPage, query }: {
  kinds: string[];
  after: string | undefined;
  onPage: (cursor: string | undefined) => void;
  query: { currentData?: ProPage<ProProduct>; error?: unknown; isFetching: boolean };
}) {
  const items = (query.currentData?.items ?? []).filter((product) => kinds.includes(product.kind));
  let body;
  if (query.error) body = <p role="alert" className={layout.error}>{errorText(query.error, "Catalogue indisponible : une habilitation Zwanga Pro est nécessaire.")}</p>;
  else if (query.isFetching && !query.currentData) body = <Skeleton height={160} radius="var(--radius-lg)" />;
  else if (!items.length) body = <p className={layout.empty}>Aucun produit de cette rubrique sur cette page du catalogue.</p>;
  else body = (
    <div className={shared.tableWrapper}><table className={`${shared.table} ${styles.table}`}>
      <thead><tr><th>Produit</th><th>Prix</th><th>Frais</th><th>Stock</th><th>Proposé dans l’application</th></tr></thead>
      <tbody>{items.map((product) => (
        <tr key={product.id}>
          <td>{product.name}</td>
          <td>{formatFc(product.priceMinor)}</td>
          <td>{formatFc(product.feeMinor)}</td>
          <td>{product.availableStock}</td>
          <td><span className={`${shared.badge} ${product.enabled ? shared.badgeSuccess : shared.badgeWarning}`}>{product.enabled ? "Oui" : "Non, masqué"}</span></td>
        </tr>
      ))}</tbody>
    </table></div>
  );
  return (
    <section className={shared.section}>
      <div className={shared.sectionHeader}>
        <div><h2>Catalogue</h2><p className={shared.mutedText}>Biens que les conducteurs peuvent acheter eux-mêmes, comptant ou à crédit, depuis l’application. Un nouveau produit reste masqué tant qu’il n’est pas activé.</p></div>
        <Link href="/zwanga-pro/catalogue" className={shared.secondaryButton}>Gérer le catalogue et les tarifs</Link>
      </div>
      {body}
      <div className={shared.pagination}>
        <button type="button" className={shared.secondaryButton} disabled={!after || query.isFetching} onClick={() => onPage(undefined)}>Première page</button>
        <button type="button" className={shared.secondaryButton} disabled={!query.currentData?.nextCursor || query.isFetching} onClick={() => onPage(query.currentData?.nextCursor ?? undefined)}>Page suivante</button>
      </div>
    </section>
  );
}
