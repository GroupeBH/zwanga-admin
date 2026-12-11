"use client";
import { useEffect, useRef, useState } from 'react';
import { useConfigureDocumentPacksMutation, usePreviewDocumentPacksMutation } from '@/lib/features/proServices/proServicesApi';
import { packConfigFingerprint, type DocumentPackCatalogue } from '@/lib/features/proServices/documentPacks';
import { documentTariffLabel, individualTariffConfig, type DocumentOption } from '@/lib/features/proServices/documentTariffs';
import { getApiErrorMessage } from '@/lib/utils/apiErrors';
import s from '../services.module.css';

export function DocumentPriceEditor({ data, vehicle, document, editable, unavailable, onClose, onSaved }: {
  data: DocumentPackCatalogue; vehicle: string; document: DocumentOption; editable: boolean; unavailable: boolean;
  onClose: () => void; onSaved: () => void;
}) {
  const [base] = useState(data.config);
  const [simulation, setSimulation] = useState<DocumentPackCatalogue>();
  const [error, setError] = useState('');
  const [save, mutation] = useConfigureDocumentPacksMutation();
  const [preview, previewMutation] = usePreviewDocumentPacksMutation();
  const inFlight = useRef(false), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const pack = base.packs.find(item => item.code === vehicle)!;
  const existing = pack.lines.filter(line => line.code === document.code);
  const lines = existing.length ? existing : [{ label: document.label, currency: 'USD', note: '', amountMinor: undefined }];
  const stale = data.version !== base.version;
  const busy = mutation.isLoading || previewMutation.isLoading;
  const blocked = busy || unavailable || stale || !editable;
  return <section className={s.priceEditor} aria-label={`Tarif de ${document.label}`}>
    <h3>{existing.length ? 'Modifier le prix' : 'Ajouter un prix'} · {document.label} · {pack.name}</h3>
    <p className={s.muted}>Deux étapes : vérifiez le prix saisi, puis enregistrez-le pour le publier dans l’application.</p>
    {lines.length > 1 && <p className={s.muted}>Ces lignes sont additionnées pour ce document. Les frais annexes restent inclus.</p>}
    {stale && <p role="alert" className={s.error}>Les tarifs ont changé. Votre saisie est conservée ; fermez puis rouvrez ce document pour utiliser la nouvelle version.</p>}
    <form className={s.form} onChange={() => { setSimulation(undefined); setError(''); }} onSubmit={async event => {
      event.preventDefault();
      if (inFlight.current || blocked) return;
      const values = new FormData(event.currentTarget);
      const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
      inFlight.current = true; setError('');
      try {
        const config = individualTariffConfig(base, vehicle, document, values);
        if (action === 'save') {
          if (!simulation || packConfigFingerprint(simulation.config) !== packConfigFingerprint(config)) throw new Error('Vérifiez d’abord ce prix.');
          await save({ expectedVersion: base.version, config }).unwrap();
          if (mounted.current) onSaved();
        } else {
          const result = await preview({ expectedVersion: base.version, config }).unwrap();
          if (mounted.current) setSimulation(result);
        }
      } catch (reason) {
        if (mounted.current) setError(reason instanceof Error ? reason.message : getApiErrorMessage(reason,
          'Enregistrement non confirmé. Actualisez les prix avant de réessayer.'));
      } finally { inFlight.current = false; }
    }}>
      <fieldset disabled={blocked} className={s.priceFields}>
        {lines.map((line, index) => <div key={index} className={s.form}>
          {lines.length > 1 && <strong>{line.label}</strong>}
          <div className={s.columns}>
            <label>Prix<input autoFocus={index === 0} required type="number" min="0" max="10000000" step="0.01"
              name={`cost-${index}`} defaultValue={line.amountMinor === undefined ? '' : (line.amountMinor / 100).toFixed(2)} /></label>
            <label>Devise<select name={`currency-${index}`} defaultValue={line.currency}><option>USD</option><option value="CDF">CDF (FC)</option></select></label>
          </div>
          <label>Précision<input name={`note-${index}`} maxLength={300} defaultValue={line.note} /></label>
        </div>)}
        {simulation && <p role="status" className={s.verified}>Prix vérifié, non publié : <strong>{documentTariffLabel(simulation.config.packs.find(item => item.code === vehicle)!.lines.filter(line => line.code === document.code))}</strong></p>}
        <div className={s.priceActions}>
          <button type="submit" value="preview" className={simulation ? `${s.button} ${s.secondary}` : s.button}>
            {previewMutation.isLoading ? 'Vérification…' : simulation ? 'Vérifier à nouveau' : '1. Vérifier le prix'}</button>
          <button type="submit" value="save" className={simulation ? s.button : `${s.button} ${s.secondary}`} disabled={!simulation}>
            {mutation.isLoading ? 'Enregistrement…' : '2. Enregistrer ce prix'}</button>
        </div>
      </fieldset>
      {error && <p role="alert" className={s.error}>{error}</p>}
      <div className={s.priceEditorFoot}>
        <button type="button" className={`${s.button} ${s.secondary} ${s.small}`} disabled={busy}
          onClick={() => { if (!inFlight.current) onClose(); }}>Annuler la modification</button>
      </div>
    </form>
  </section>;
}
