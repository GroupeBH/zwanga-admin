'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useGetFieldRequestsQuery, useReviewFieldRequestMutation, type FieldRequest } from '@/lib/features/partners/fieldManagementApi';
import { getApiErrorMessage } from '@/lib/utils/apiErrors';
import { notify } from '@/app/components/ui/Feedback';
import Dialog from './Dialog';
import { CardEditorDialog } from './CardsPanel';
import shared from '../styles/page.module.css';
import styles from './field-agents.module.css';
import formStyles from './field-management.module.css';

function ReviewDialog({ organizationId, request, status, onClose }: { organizationId: string; request: FieldRequest; status: 'APPROVED' | 'REJECTED'; onClose: () => void }) {
  const [note, setNote] = useState(''), [problem, setProblem] = useState('');
  const [review, { isLoading }] = useReviewFieldRequestMutation();
  const sending = useRef(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (sending.current || note.trim().length < 10) return;
    sending.current = true; setProblem('');
    try { await review({ organizationId, requestId: request.id, status, note: note.trim() }).unwrap(); notify('Décision enregistrée.', 'success'); onClose(); }
    catch (error) { setProblem(getApiErrorMessage(error, 'Décision non enregistrée.')); }
    finally { sending.current = false; }
  }
  return <Dialog compact title={status === 'REJECTED' ? 'Refuser la demande' : request.kind === 'REFERRAL_CLAIM' ? 'Confirmer le rattachement' : 'Confirmer la correction'} onClose={onClose} busy={isLoading}>
    <form onSubmit={submit} className={formStyles.form}>
      <p><strong>{request.agentName}</strong>{request.kind === 'REFERRAL_CLAIM' && <> demande le rattachement de <strong>{request.targetFirstName} {request.targetLastName}</strong>.</>}</p>
      <p className={formStyles.message}>{request.message}</p>
      {status === 'APPROVED' && <p className={shared.mutedText}>{request.kind === 'REFERRAL_CLAIM' ? 'Le compte sera rattaché à cet agent. Un parrainage existant ne sera pas remplacé.' : 'Enregistrez d’abord les corrections sur la carte avant de traiter cette demande.'}</p>}
      <label>Réponse à l’agent<textarea required minLength={10} maxLength={300} rows={4} value={note} onChange={event => setNote(event.target.value)} /></label>
      {problem && <p role="alert" className={styles.inlineAlert}>{problem}</p>}
      <button type="submit" className={shared.primaryButton} disabled={isLoading || note.trim().length < 10}>{isLoading ? 'Enregistrement…' : status === 'REJECTED' ? 'Confirmer le refus' : request.kind === 'REFERRAL_CLAIM' ? 'Rattacher le filleul' : 'Marquer comme traitée'}</button>
    </form>
  </Dialog>;
}

/** `readOnly` : le responsable marketing suit les demandes ; un administrateur les tranche. */
export default function RequestsPanel({ organizationId, requestId, readOnly = false }: { organizationId?: string; requestId?: string; readOnly?: boolean }) {
  const [status, setStatus] = useState('PENDING'), [kind, setKind] = useState(organizationId ? '' : 'REFERRAL_CLAIM'), [page, setPage] = useState(1);
  const [decision, setDecision] = useState<{ request: FieldRequest; status: 'APPROVED' | 'REJECTED' } | null>(null);
  const [card, setCard] = useState<FieldRequest | null>(null);
  const { currentData, error, isFetching, refetch } = useGetFieldRequestsQuery({ organizationId, requestId, status: requestId ? undefined : status || undefined, kind: requestId ? undefined : kind || undefined, page }, { pollingInterval: 30_000, skipPollingIfUnfocused: true, refetchOnFocus: true });
  return <div className={styles.panelBody}>
    {organizationId && <h3>Demandes des agents</h3>}<p className={shared.mutedText}>{readOnly
      ? 'Suivez les corrections de carte et les filleuls réclamés par les agents. Un administrateur les accepte ou les refuse : un rattachement ouvre des commissions.'
      : 'Examinez les corrections de carte et les filleuls réclamés. Chaque décision est conservée avec votre réponse.'}</p>
    {typeof currentData?.pendingCount === 'number' && <p><strong>{currentData.pendingCount} demande(s) en attente dans toutes les équipes</strong></p>}
    {requestId && <a className={shared.textLink} href="/demandes-agents">Voir toutes les demandes →</a>}
    {!requestId && <div className={formStyles.actions}>
      <label>Type <select value={kind} onChange={event => { setKind(event.target.value); setPage(1); }}><option value="">Toutes les demandes</option><option value="CARD_CHANGE">Cartes d’agent</option><option value="REFERRAL_CLAIM">Filleuls réclamés</option></select></label>
      <label>Statut <select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}><option value="PENDING">En attente</option><option value="APPROVED">Acceptées / traitées</option><option value="REJECTED">Refusées</option><option value="">Tous</option></select></label>
      <button type="button" className={shared.secondaryButton} disabled={isFetching} onClick={() => refetch()}>Actualiser</button>
    </div>}
    {isFetching && !currentData && <p>Chargement…</p>}{error && <p role="alert" className={styles.inlineAlert}>{getApiErrorMessage(error, 'Demandes indisponibles.')}</p>}
    {currentData?.items.length === 0 && <p className={shared.mutedText}>Aucune demande pour ces filtres.</p>}
    {currentData?.items.map(request => <article key={request.id} className={formStyles.request}>
      <header><strong>{request.agentName}</strong>{!organizationId && <span>{request.organizationName}</span>}<span>{request.kind === 'CARD_CHANGE' ? 'Correction de carte' : 'Rattachement de filleul'} · {new Date(request.createdAt).toLocaleDateString('fr-FR')}</span></header>
      {request.kind === 'REFERRAL_CLAIM' && <p><strong>Compte réclamé : {request.targetFirstName} {request.targetLastName}</strong><small className={shared.mutedText}> · {request.targetUserId}</small></p>}
      <p className={formStyles.message}>{request.message}</p>
      {request.reviewNote && <p><strong>Réponse :</strong> {request.reviewNote}<br /><small>{request.reviewerName || "Admin"} · {request.reviewedAt && new Date(request.reviewedAt).toLocaleString("fr-FR", { timeZone: "Africa/Kinshasa" })}</small></p>}
      <div className={formStyles.actions}>
        {request.kind === 'CARD_CHANGE' && <button type="button" className={shared.secondaryButton} onClick={() => setCard(request)}>Ouvrir la carte</button>}
        {request.status === 'PENDING' && readOnly ? <span className={shared.mutedText}>En attente d’un administrateur</span> : request.status === 'PENDING' ? <>
          <button type="button" className={shared.primaryButton} onClick={() => setDecision({ request, status: 'APPROVED' })}>{request.kind === 'CARD_CHANGE' ? 'Marquer comme traitée' : 'Accepter le rattachement'}</button>
          <button type="button" className={shared.secondaryButton} onClick={() => setDecision({ request, status: 'REJECTED' })}>Refuser</button>
        </> : <strong>{request.status === 'REJECTED' ? 'Refusée' : request.kind === 'CARD_CHANGE' ? 'Traitée' : 'Rattaché'}</strong>}
      </div>
    </article>)}
    {(page > 1 || currentData?.hasMore) && <div className={formStyles.actions}><button type="button" className={shared.secondaryButton} disabled={page === 1 || isFetching} onClick={() => setPage(page - 1)}>Précédent</button><span>Page {page}</span><button type="button" className={shared.secondaryButton} disabled={!currentData?.hasMore || isFetching} onClick={() => setPage(page + 1)}>Suivant</button></div>}
    {decision && <ReviewDialog organizationId={organizationId ?? decision.request.organizationId} {...decision} onClose={() => setDecision(null)} />}
    {card && <CardEditorDialog organizationId={organizationId ?? card.organizationId} agentId={card.agentId} name={card.agentName} readOnly={readOnly} onClose={() => setCard(null)} />}
  </div>;
}
