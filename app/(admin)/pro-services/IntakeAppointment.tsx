"use client";
import { useRef, useState } from 'react';
import { useDocumentAttachmentMutation, useProCaseActionMutation } from '@/lib/features/proServices/proServicesApi';
import type { ServiceCase } from '@/lib/features/proServices/types';
import { getApiErrorMessage } from '@/lib/utils/apiErrors';
import s from './services.module.css';

export function IntakeAppointment({ item, onDone }: { item: ServiceCase; onDone: (text: string) => void }) {
  const [link, download] = useDocumentAttachmentMutation();
  const [save, state] = useProCaseActionMutation();
  const [error,setError] = useState('');
  const lock = useRef(false);
  const quote = item.quote!, intake = quote.intake!, slot = intake.appointment;
  const version = (slot?.id ?? '') + '/' + (slot?.state ?? '');
  const [draft, setDraft] = useState<{ version: string; address: string; startsAt: string } | null>(null);
  const changed = draft !== null && draft.version !== version;
  const fields = draft ?? { version, address: slot?.address ?? '', startsAt: '' };
  return <div className={s.form}>
    <strong>{intake.signedName} · {intake.mention}</strong>
    <span>Signature du {new Date(intake.signedAt).toLocaleString('fr-FR')}</span>
    <details><summary>Pièces jointes · {quote.contractOffer?.requiredPieces.length}</summary>
      <div className={s.form}>
        {quote.contractOffer?.requiredPieces.map((label,index) => <button key={label} type="button"
          disabled={download.isLoading} className={s.button + ' ' + s.secondary} onClick={async () => {
            setError('');
            try {
              const { url } = await link({ id: item.id, index, digest: quote.contract!.digest }).unwrap();
              if (!url.startsWith('https://')) throw new Error();
              const anchor = document.createElement('a');
              anchor.href = url; anchor.rel = 'noopener noreferrer'; anchor.target = '_blank'; anchor.click();
            } catch (reason) { setError(getApiErrorMessage(reason, 'Pièce indisponible. Actualisez le dossier et réessayez.')); }
          }}>{label}</button>)}
      </div>
    </details>
    {slot && <p><strong>{slot.state === 'confirmed' ? 'Confirmé' : slot.state === 'reschedule' ? 'Report demandé' : 'Proposé'}</strong>
      {' · '}{new Date(slot.startsAt).toLocaleString('fr-FR')} · {slot.address}</p>}
    {item.awaitingSignatures && <details open={Boolean(draft) || !slot || slot.state === 'reschedule'}>
      <summary>{slot ? 'Proposer un autre créneau' : 'Fixer le rendez-vous'}</summary>
      <form className={s.form} onSubmit={async e => {
        e.preventDefault();
        if (lock.current || changed) return;
        const data = new FormData(e.currentTarget);
        lock.current = true; setError('');
        try {
          await save({ id: item.id, action: 'appointment', body: { previousId: slot?.id ?? '', previousState: slot?.state,
            digest: quote.contract!.digest, startsAt: new Date(String(data.get('startsAt'))).toISOString(),
            address: String(data.get('address')).trim() } }).unwrap();
          setDraft(null);
          onDone('Créneau transmis dans le suivi du demandeur.');
        } catch (reason) { setError(getApiErrorMessage(reason,'Vérifiez le lieu et le créneau.')); }
        finally { lock.current = false; }
      }}>
        <p>À {quote.contractOffer?.city} avant le {new Date(quote.validUntil).toLocaleString('fr-FR')}. Une nouvelle proposition annule la précédente.</p>
        <label>Date et heure locales de cet ordinateur<input name="startsAt" type="datetime-local" required
          value={fields.startsAt} disabled={state.isLoading}
          onChange={event => setDraft({ ...fields, startsAt: event.target.value })} /></label>
        <label>Adresse exacte<input required name="address" minLength={5} maxLength={240} value={fields.address} disabled={state.isLoading}
          onChange={event => setDraft({ ...fields, address: event.target.value })} /></label>
        {changed && <div role="alert">
          <p>Le rendez-vous a changé. Vérifiez le dernier créneau avant de le remplacer.</p>
          <button type="button" className={s.button + ' ' + s.secondary} disabled={state.isLoading}
            onClick={() => { setError(''); setDraft({ ...fields, version }); }}>Conserver ma saisie</button>
          <button type="button" className={s.button + ' ' + s.secondary} disabled={state.isLoading}
            onClick={() => { setError(''); setDraft(null); }}>Abandonner ma saisie</button>
        </div>}
        <button className={s.button} disabled={state.isLoading || changed}>Proposer le rendez-vous</button>
      </form>
    </details>}
    {error && <p role="alert" className={s.error}>{error}</p>}
  </div>;
}
