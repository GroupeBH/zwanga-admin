'use client';

import { useEffect, useRef, useState } from 'react';
import { useGetAgentCardQuery, useSaveAgentCardMutation, type AgentCard } from '@/lib/features/partners/fieldManagementApi';
import type { FieldAgent } from '@/lib/features/partners/fieldAgentsApi';
import { getApiErrorMessage } from '@/lib/utils/apiErrors';
import { notify } from '@/app/components/ui/Feedback';
import Dialog from './Dialog';
import shared from '../styles/page.module.css';
import styles from './field-agents.module.css';
import cardStyles from './field-management.module.css';

const jobTitle = (role: string) => role === 'DRIVER' ? 'Chauffeur' : role === 'FIELD_SUPERVISOR' ? 'Superviseur terrain' : 'Agent de terrain';

export function CardEditorDialog({ organizationId, agentId, name, onClose, readOnly = false }: { organizationId: string; agentId: string; name: string; onClose: () => void; readOnly?: boolean }) {
  const { currentData, error, isFetching, refetch } = useGetAgentCardQuery({ organizationId, agentId }, { refetchOnMountOrArgChange: true });
  const [busy, setBusy] = useState(false);
  const [save, { isLoading }] = useSaveAgentCardMutation();
  return <Dialog title={`${jobTitle(currentData?.role ?? 'FIELD_AGENT')} · ${name}`} description={readOnly ? 'Carte telle que l’agent la présente. Sa préparation et son activation sont faites par un administrateur.' : 'Préparez les informations officielles de la carte. L’agent peut les consulter et demander une correction.'} busy={busy} onClose={onClose}>
    {!currentData && isFetching && <p>Chargement…</p>}
    {error && <p role="alert" className={styles.inlineAlert}>{getApiErrorMessage(error, 'Carte indisponible.')} <button type="button" onClick={() => refetch()}>Réessayer</button></p>}
    {currentData && !error && readOnly && <CardPreview card={currentData} />}
    {currentData && !error && !readOnly && <ProfessionalCardEditor key={agentId} agentId={agentId} card={currentData} onBusy={setBusy} onSaved={onClose} isLoading={isLoading} saveCard={body => save({ organizationId, agentId, body }).unwrap()} />}
  </Dialog>;
}

const cardState = (card: AgentCard) => card.issuanceStatus === 'ACTIVE' ? card.valid ? 'Carte active' : 'Carte suspendue' : card.issuanceStatus === 'REVOKED' ? 'Carte désactivée' : 'Brouillon';

/** Aperçu sans modification, pour le responsable marketing. */
function CardPreview({ card }: { card: AgentCard }) {
  return <div className={cardStyles.editor}>
    <div className={cardStyles.preview} aria-label="Aperçu de la carte">
      <div className={cardStyles.brand}>Zwanga <span>{jobTitle(card.role)}</span></div>
      <div className={cardStyles.identity}>{card.photoUrl ? <img src={card.photoUrl} alt="Photo de la carte" /> : <div className={cardStyles.noPhoto}>Sans photo</div>}
        <strong>{card.firstName || 'Prénom'} {card.lastName || 'Nom / postnom'}</strong><small>{card.organization}</small>
      </div>
    </div>
    <div className={cardStyles.form}>
      <p><strong>{cardState(card)}</strong></p>
      {!card.organizationActive && <p className={styles.inlineAlert}>L’équipe n’est pas active : la carte ne peut pas être présentée.</p>}
      {!card.accountActive && <p className={styles.inlineAlert}>Le compte de l’agent est suspendu ou désactivé.</p>}
      <p className={shared.mutedText}>Pour une correction, l’agent fait une demande depuis son portail ; un administrateur la traite.</p>
    </div>
  </div>;
}

export function ProfessionalCardEditor({ agentId, card, onBusy, onSaved, isLoading, saveCard }: { agentId: string; card: AgentCard; onBusy: (busy: boolean) => void; onSaved: () => void; isLoading: boolean; saveCard: (body: FormData) => Promise<unknown> }) {
  const [firstName, setFirstName] = useState(card.firstName), [lastName, setLastName] = useState(card.lastName);
  const [file, setFile] = useState<File | null>(null), [preview, setPreview] = useState(''), [problem, setProblem] = useState('');
  const saving = useRef(false);
  useEffect(() => { if (!file) { setPreview(''); return; } const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url); }, [file]);
  async function submit(status: AgentCard['issuanceStatus']) {
    if (saving.current) return;
    if (!firstName.trim() || !lastName.trim()) { setProblem('Renseignez le prénom et le nom / postnom.'); return; }
    saving.current = true; onBusy(true); setProblem('');
    const body = new FormData(); body.set('firstName', firstName.trim()); body.set('lastName', lastName.trim()); body.set('status', status);
    if (file) body.set('photo', file);
    try { await saveCard(body); notify(status === 'ACTIVE' ? 'Carte enregistrée et activée.' : status === 'REVOKED' ? 'Carte désactivée.' : 'Brouillon enregistré.', 'success'); onSaved(); }
    catch (error) { setProblem(getApiErrorMessage(error, 'Carte non enregistrée.')); }
    finally { saving.current = false; onBusy(false); }
  }
  const ready = Boolean(firstName.trim() && lastName.trim() && (file || card.photoUrl) && card.organizationActive && card.accountActive);
  return <div className={cardStyles.editor}>
    <div className={cardStyles.preview} aria-label="Aperçu de la carte">
      <div className={cardStyles.brand}>Zwanga <span>{jobTitle(card.role)}</span></div>
      <div className={cardStyles.identity}>{preview || card.photoUrl ? <img src={preview || card.photoUrl!} alt="Photo de la carte" /> : <div className={cardStyles.noPhoto}>Photo à ajouter</div>}
        <strong>{firstName || 'Prénom'} {lastName || 'Nom / postnom'}</strong><small>{card.organization}</small>
      </div>
      <p className={cardStyles.previewNote}>Aperçu · le QR est disponible {card.role === 'DRIVER' ? 'dans l’application du chauffeur' : 'sur le portail de l’agent'} après activation.</p>
    </div>
    <div className={cardStyles.form}>
      <p><strong>{cardState(card)}</strong></p>
      <fieldset disabled={isLoading} className={cardStyles.form}>
        <label>Prénom<input value={firstName} maxLength={80} onChange={event => setFirstName(event.target.value)} /></label>
        <label>Nom / postnom<input value={lastName} maxLength={80} onChange={event => setLastName(event.target.value)} /></label>
        <label>Photo de la carte<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
          const picked = event.target.files?.[0]; setProblem('');
          if (picked && (!['image/jpeg', 'image/png', 'image/webp'].includes(picked.type) || picked.size > 5 * 1024 * 1024)) { setProblem('Choisissez une photo JPEG, PNG ou WebP de 5 Mo maximum.'); event.target.value = ''; return; }
          setFile(picked ?? null);
        }} /></label>
        <p className={shared.mutedText}>Ces informations concernent la carte professionnelle. Elles ne modifient pas le profil personnel du compte.</p>
      </fieldset>
      {!card.organizationActive && <p className={styles.inlineAlert}>L’équipe doit être active pour activer la carte.</p>}
      {!card.accountActive && <p className={styles.inlineAlert}>Ce compte est suspendu ou désactivé. <a href={`/users/${agentId}`} target="_blank" rel="noopener noreferrer">Consulter sa fiche utilisateur</a>.</p>}
      {problem && <p role="alert" className={styles.inlineAlert}>{problem}</p>}
      <div className={cardStyles.actions}>
        <button type="button" className={shared.primaryButton} disabled={isLoading || !ready} onClick={() => void submit('ACTIVE')}>{isLoading ? 'Enregistrement…' : card.issuanceStatus === 'ACTIVE' ? 'Enregistrer la carte active' : 'Enregistrer et activer'}</button>
        {card.issuanceStatus !== 'ACTIVE' && <button type="button" className={shared.secondaryButton} disabled={isLoading} onClick={() => void submit('DRAFT')}>Enregistrer le brouillon</button>}
        {card.issuanceStatus === 'ACTIVE' && <button type="button" className={shared.secondaryButton} disabled={isLoading} onClick={() => void submit('REVOKED')}>Désactiver la carte</button>}
      </div>
    </div>
  </div>;
}

export default function CardsPanel({ organizationId, members, readOnly = false }: { organizationId: string; members: FieldAgent[]; readOnly?: boolean }) {
  const [selected, setSelected] = useState<FieldAgent | null>(null);
  const agents = members.filter(member => ['FIELD_AGENT', 'FIELD_SUPERVISOR'].includes(member.role));
  return <div className={styles.panelBody}>
    <h3>Cartes professionnelles</h3><p className={shared.mutedText}>{readOnly
      ? 'Consultez la carte de chaque agent et son état. Leur préparation et leur activation sont faites par un administrateur.'
      : 'Constituez la carte de chaque agent : noms, photo et activation. Les demandes de correction se trouvent dans « Demandes ».'}</p>
    {!agents.length && <p>Aucun agent dans cette équipe.</p>}
    {agents.map(agent => <div key={agent.userId} className={styles.zoneRow}><strong>{agent.name || 'Sans nom'}</strong><span>{agent.role === 'FIELD_SUPERVISOR' ? 'Superviseur terrain' : 'Agent terrain'}</span><button type="button" className={shared.secondaryButton} onClick={() => setSelected(agent)}>{readOnly ? 'Consulter la carte' : 'Préparer / consulter la carte'}</button></div>)}
    {selected && <CardEditorDialog key={selected.userId} organizationId={organizationId} agentId={selected.userId} name={selected.name} readOnly={readOnly} onClose={() => setSelected(null)} />}
  </div>;
}
