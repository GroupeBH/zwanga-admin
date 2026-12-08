'use client';
import { useState } from 'react';
import { useGetDriverCardQuery, useSaveDriverCardMutation } from '@/lib/features/partners/fieldManagementApi';
import { ProfessionalCardEditor } from '../terrain-agents/CardsPanel';
import Dialog from '../terrain-agents/Dialog';
import { getApiErrorMessage } from '@/lib/utils/apiErrors';
import shared from '../styles/page.module.css';

function Editor({ userId, name, onClose }: { userId: string; name: string; onClose: () => void }) {
  const { currentData, error, isFetching, refetch } = useGetDriverCardQuery(userId, { refetchOnMountOrArgChange: true });
  const [save, { isLoading }] = useSaveDriverCardMutation();
  const [busy, setBusy] = useState(false);
  return <Dialog title={`Chauffeur · ${name}`} description="Préparez la carte professionnelle consultable dans l’application mobile du chauffeur." onClose={onClose} busy={busy}>
    {!currentData && isFetching && <p>Chargement…</p>}
    {error && <p role="alert">{getApiErrorMessage(error, 'Carte indisponible.')} <button type="button" onClick={() => refetch()}>Réessayer</button></p>}
    {currentData && !error && <ProfessionalCardEditor agentId={userId} card={currentData} isLoading={isLoading} onBusy={setBusy} onSaved={onClose} saveCard={body => save({ userId, body }).unwrap()} />}
  </Dialog>;
}
export default function UserDriverCard({ userId, name }: { userId: string; name: string }) {
  const [open, setOpen] = useState(false);
  return <section className={shared.section}>
    <h2>Chauffeur</h2><p>Constituez la carte professionnelle avec les noms et la photo. Le chauffeur la consulte dans son profil mobile après activation.</p>
    <button type="button" className={shared.primaryButton} onClick={() => setOpen(true)}>Préparer / consulter la carte</button>
    {open && <Editor userId={userId} name={name} onClose={() => setOpen(false)} />}
  </section>;
}
