"use client";

import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { isSuperAdminRole } from '@/lib/features/auth/adminRoles';
import { useGetCurrentUserProfileQuery } from '@/lib/features/profile/profileApi';
import { financeLabel, formatDateTime, formatMoney } from '@/lib/features/finance/format';
import { canSupplyDepositOrder, validDepositOrder, paymentReviewError, paymentReviewReason, PAYMENT_REVIEW_PAGE_SIZE, type PaymentReview } from '@/lib/features/finance/paymentReviews';
import { useGetPaymentReviewsQuery, useVerifyPaymentReviewMutation, useResumePaymentReviewMutation } from '@/lib/features/finance/paymentReviewsApi';
import { confirmAction } from '@/app/components/ui/Feedback';
import styles from '../finance.module.css';

export function PaymentReviews() {
  const { data: profile, isFetching: profileFetching, error: profileError } = useGetCurrentUserProfileQuery();
  const allowed = isSuperAdminRole(profile?.user.role) && !profileFetching && !profileError;
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const query = useGetPaymentReviewsQuery(page, { skip: !allowed, refetchOnMountOrArgChange: true });
  const rows = query.currentData?.items ?? [];
  const ready = allowed && !query.isFetching && !query.error && !!query.currentData;
  const selected = rows.find((row) => row.paymentId === selectedId);

  if (!allowed) return <div className={styles.empty}>La revue des paiements nécessite une session super administrateur valide.</div>;

  return <section className={styles.panel} aria-label="Paiements à revoir" aria-busy={query.isFetching || busy}>
    <div className={styles.panelHeader}>
      <div><h2>Paiements à revoir</h2><p>Vérifications automatiques suspendues ; le statut financier reste inchangé.</p></div>
      <button type="button" className={styles.secondaryButton} disabled={query.isFetching || busy} onClick={() => query.refetch()}><RefreshCw size={15} aria-hidden="true" /> Actualiser</button>
    </div>
    <p className={styles.helpText}>Une vérification consulte le prestataire sans réémettre de paiement. La remise en file reprend les contrôles automatiques ; elle ne prouve ni un débit ni un règlement. Pour réémettre un retrait, utilisez son parcours dédié.</p>
    {notice ? <p role="status" className={styles.helpText}>{notice}</p> : null}
    {query.error ? <div role="alert" className={styles.error}>{paymentReviewError(query.error)}</div> : null}
    {query.isFetching ? <div className={styles.empty}>Chargement des dossiers…</div> : null}
    {ready && rows.length === 0 ? <div className={styles.empty}>Aucun dossier à examiner sur cette page.</div> : null}
    {ready && rows.length > 0 ? <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead><tr><th>À revoir depuis</th><th>Référence</th><th>Montant</th><th>Prestataire / objet</th><th>Motif</th><th>Statut / tentatives</th><th>Action</th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.paymentId}>
          <td>{formatDateTime(row.reviewRequiredAt)}</td><td className={styles.reference}>{row.reference}</td>
          <td>{formatMoney(Number(row.amount), row.currency)}</td><td>{financeLabel(row.provider)} / {financeLabel(row.purpose)}</td>
          <td>{paymentReviewReason(row.reviewReason)}</td><td>{financeLabel(row.status)} / {row.attempts}</td>
          <td><button type="button" className={styles.secondaryButton} disabled={busy} aria-label={`Examiner ${row.reference}`} onClick={() => { setSelectedId(row.paymentId); setNotice(''); }}>Examiner</button></td>
        </tr>)}</tbody>
      </table>
    </div> : null}
    {selected ? <PaymentReviewActions key={`${selected.paymentId}:${selected.revision}`} review={selected} disabled={!ready} onBusy={setBusy} onResult={setNotice} onRefresh={() => { void query.refetch(); }} /> : null}
    <div className={styles.pagination}>
      <span>Page {page} · {PAYMENT_REVIEW_PAGE_SIZE} dossiers maximum par page</span>
      <div className={styles.rowActions}>
        <button type="button" className={styles.secondaryButton} disabled={query.isFetching || busy || page <= 1} onClick={() => { setSelectedId(null); setPage(page - 1); }}>Précédent</button>
        <button type="button" className={styles.secondaryButton} disabled={!ready || busy || rows.length < PAYMENT_REVIEW_PAGE_SIZE || page >= 100000} onClick={() => { setSelectedId(null); setPage(page + 1); }}>Suivant</button>
      </div>
    </div>
  </section>;
}

export function PaymentReviewActions({ review, disabled, onBusy, onResult, onRefresh }: {
  review: PaymentReview; disabled: boolean; onBusy: (value: boolean) => void;
  onResult: (value: string) => void; onRefresh: () => void;
}) {
  const [orderNumber, setOrderNumber] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const mounted = useRef(true);
  const current = useRef({ review, disabled });
  current.current = { review, disabled };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; onBusy(false); }; }, [onBusy]);
  const [verify] = useVerifyPaymentReviewMutation();
  const [resume] = useResumePaymentReviewMutation();
  const needsOrder = canSupplyDepositOrder(review);

  const act = async (action: 'verify' | 'resume') => {
    if (lock.current || disabled || current.current.disabled || !mounted.current || current.current.review.revision !== review.revision) return;
    const candidate = orderNumber.trim();
    if (action === 'verify' && needsOrder && !validDepositOrder(candidate)) {
      setError('Saisissez le numéro de commande FlexPay : 1 à 120 caractères ASCII sans espace.');
      return;
    }
    lock.current = true; setPending(true); onBusy(true); setError(''); onResult('');
    try {
      const accepted = await confirmAction(`${action === 'resume' ? 'Remettre en file de vérification' : 'Vérifier auprès du prestataire'} ${review.reference} (${formatMoney(Number(review.amount), review.currency)}) ? Aucun nouveau débit ne sera demandé.`);
      if (!accepted || !mounted.current || current.current.disabled || current.current.review.revision !== review.revision || current.current.review.paymentId !== review.paymentId) return;
      if (action === 'resume') {
        const result = await resume({ paymentId: review.paymentId, revision: review.revision }).unwrap();
        if (mounted.current) onResult(result.code === 'REVIEW_RESUMED'
          ? 'Vérification remise en file. Le paiement n’est pas confirmé ; aucun nouveau débit demandé.'
          : 'Réponse inattendue. Actualisez le dossier avant toute nouvelle action.');
      } else {
        const result = await verify({ paymentId: review.paymentId, ...(needsOrder ? { orderNumber: candidate } : {}) }).unwrap();
        if (mounted.current) onResult(result.completed === true && result.status === 'succeeded'
          ? 'Paiement confirmé et rapproché. Aucun nouveau débit demandé.'
          : result.completed === true && ['failed', 'cancelled'].includes(result.status ?? '')
            ? 'Paiement échoué ou annulé ; rapprochement effectué. Aucun nouveau débit demandé.'
            : 'Paiement non confirmé. Consultez le dossier actualisé ; aucun nouveau débit demandé.');
      }
    } catch (failure) {
      if (mounted.current) setError(paymentReviewError(failure));
    } finally {
      lock.current = false;
      if (mounted.current) { setPending(false); onBusy(false); onRefresh(); }
    }
  };

  return <section aria-label={`Revue ${review.reference}`}>
    <h3>{review.reference}</h3>
    <p className={styles.helpText}>Identifiant Zwanga : {review.paymentId} · Révision {review.revision}. Confirmez le dossier et les éléments du prestataire avant d’agir.</p>
    {needsOrder ? <div className={styles.filterField}>
      <label className={styles.filterLabel} htmlFor="payment-review-order">Numéro de commande FlexPay</label>
      <input id="payment-review-order" value={orderNumber} maxLength={120} autoComplete="off" spellCheck={false} disabled={disabled || pending} onChange={(event) => setOrderNumber(event.target.value)} aria-describedby="payment-review-order-help" />
      <p id="payment-review-order-help" className={styles.helpText}>Un indice seulement : le backend vérifiera la référence marchande, le montant et la devise. Ne saisissez pas de PIN ni de clé API.</p>
    </div> : <p className={styles.helpText}>Commande prestataire : {review.orderNumber || 'indisponible'}</p>}
    {error ? <div role="alert" className={styles.error}>{error}</div> : null}
    <div className={styles.rowActions}>
      <button type="button" className={styles.secondaryButton} disabled={disabled || pending || (needsOrder && !validDepositOrder(orderNumber.trim()))} onClick={() => act('verify')}>Vérifier chez le prestataire</button>
      <button type="button" className={styles.secondaryButton} disabled={disabled || pending} onClick={() => act('resume')}>Remettre en file de vérification</button>
    </div>
  </section>;
}
