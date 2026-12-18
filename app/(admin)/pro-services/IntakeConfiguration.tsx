"use client";
import React, { useState } from 'react';
import { useDocumentPacksQuery, usePublishDocumentIntakeMutation } from '@/lib/features/proServices/proServicesApi';
import { minor, amount, type Offering, type Publication } from '@/lib/features/proServices/types';
import { configFields, contractDraft, readConfig, rates } from '@/lib/features/proServices/documentContract';
import { getApiErrorMessage } from '@/lib/utils/apiErrors';
import s from './services.module.css';

export function IntakeConfiguration({ item }: { item: Offering }) {
  const current = item.publication;
  const [open,setOpen] = useState(false);
  const catalogue = useDocumentPacksQuery(undefined, { skip: !open });
  const [publish,state] = usePublishDocumentIntakeMutation();
  const [message,setMessage] = useState('');
  const [checked,setChecked] = useState(false);
  const config = catalogue.currentData?.config;
  return <details className={s.serviceRow} onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Signature dès la demande · {current?.enabled ? 'version ' + current.version : 'inactive'}</summary>
    <p className={s.hint}>Nouvelles demandes mobiles uniquement. Les dossiers existants conservent leurs conditions.
      Le demandeur signe en ligne et Zwanga entérine au rendez-vous. 12 mensualités en USD, sans apport.</p>
    {catalogue.isError && <p role="alert">Catalogue indisponible.</p>}
    {config && <form key={config.version} className={s.form} onChange={e => {
      if ((e.target as HTMLInputElement).name !== 'legal') setChecked(false);
    }} onSubmit={async event => {
      event.preventDefault(); setMessage('');
      if (!checked || state.isLoading || catalogue.isFetching) return;
      const data = new FormData(event.currentTarget);
      const value = (key: string) => String(data.get(key) ?? '').trim();
      try {
        const documents: Publication['documents'] = [];
        for (const pack of config.packs) for (const doc of item.documentOptions) {
          const key = pack.code + '-' + doc.code;
          const source = value(key);
          if (!data.has(key)) throw new Error('Un ancien tarif est indisponible. Choisissez un autre tarif ou retirez le document.');
          if (!source) continue;
          const pieces = value('pieces-' + key).split(/\r?\n/).map(s => s.trim()).filter(Boolean);
          if (!pieces.length) throw new Error('Précisez les pièces à fournir pour ' + doc.label);
          documents.push({ vehicle: pack.code, code: doc.code, pieces,
            ...(source === 'custom' && { priceMinor: minor(value('price-' + key)) }) });
        }
        if (!documents.length) throw new Error('Publiez au moins un document avec son tarif et ses pièces.');
        if (/[\[\]]/.test(value('text'))) throw new Error('Complétez les passages entre crochets avant publication.');
        await publish({ version: value('version'), previousVersion: current?.version ?? '', enabled: data.has('enabled'),
          config: readConfig(data), text: value('text'), city: value('city'), repaymentInstructions: value('repayment'),
          validityDays: Number(value('days')), validationReference: value('reference'), legalValidated: true,
          documents, catalogueVersion: config.version }).unwrap();
        setMessage('Version enregistrée.');
      } catch (error) { setMessage(error instanceof Error ? error.message : getApiErrorMessage(error,'Publication impossible.')); }
    }}>
      {current && <p>La version {current.version} utilise le catalogue v{current.catalogueVersion}.
        {current.catalogueVersion !== config.version && ' Les prix du catalogue ont changé. Vérifiez-les avant de publier.'}</p>}
      <label>Nouvelle version<input name="version" required maxLength={80} /></label>
      <label>Ville du rendez-vous<input name="city" required defaultValue={current?.city} /></label>
      <label>Délai pour entériner en jours (1 à 27)<input type="number" name="days" required min={1} max={27} defaultValue={current?.validityDays ?? 14} /></label>
      {configFields.map(([key,label,max]) => <label key={key}>{label}<input required name={key} maxLength={max} defaultValue={current?.config[key]} /></label>)}
      <div className={s.columns3}>{rates.map(([key,label]) => <label key={key}>{label} (%)
        <input required name={key} defaultValue={String((current?.config ?? config)[key]/100)} /></label>)}</div>
      <label>Comment rembourser<textarea required name="repayment" minLength={10} defaultValue={current?.repaymentInstructions} /></label>
      <h3>Tarifs et justificatifs par véhicule</h3>
      <p>Catalogue v{config.version}. Choisissez le tarif du catalogue à valider ou saisissez un prix spécifique.
        Un justificatif par ligne, dix libellés distincts au maximum par type de véhicule. Les libellés identiques sont demandés une fois.
        Les montants publiés resteront fixes jusqu’à la prochaine publication.</p>
      {config.packs.map(pack => <details key={pack.code}>
        <summary>{pack.name}</summary>
        {item.documentOptions.map(doc => {
          const key = pack.code + '-' + doc.code;
          const line = current?.documents.find(d => d.vehicle === pack.code && d.code === doc.code);
          const sum = pack.lines.filter(l => l.code === doc.code).reduce((n,l) => n + BigInt(l.amountMinor) *
            BigInt(l.currency === 'USD' ? config.exchangeRateMinor : 100), 0n);
          const fx = BigInt(config.exchangeRateMinor);
          const price = pack.enabled ? Number((2n*sum+fx)/(2n*fx)) : 0;
          return <fieldset key={key}><legend>{doc.label}</legend>
            <div className={s.form}>
              <label>Tarif<select name={key} defaultValue={!line ? '' : line.priceMinor != null ? 'custom' : 'catalogue'}>
                <option value="">Non proposé</option>
                <option disabled={!price} value="catalogue">{price ? 'Catalogue · '+amount(price,'USD') : 'Sans tarif catalogue'}</option>
                <option value="custom">Prix spécifique</option>
              </select></label>
              <label>Prix spécifique en USD<input name={'price-'+key} inputMode="decimal" defaultValue={line?.priceMinor != null ? line.priceMinor/100 : ''} /></label>
              <label>Justificatifs en photo<textarea name={'pieces-'+key} defaultValue={line?.pieces.join('\n') ?? 'Pièce d’identité'} /></label>
            </div>
          </fieldset>;
        })}
      </details>)}
      <label>Clauses du contrat · complétez la trame avant validation
        <textarea required name="text" rows={14} maxLength={20000} defaultValue={current?.text ?? contractDraft.replace(
          'fournit les pièces exactes et complètes de l’annexe 3 dans les [délai] jours suivant la signature',
          'joint les pièces exactes et complètes de l’annexe 3 dès la demande et présente les originaux au rendez-vous')} /></label>
      <label>Référence de la validation juridique<input required name="reference" /></label>
      <label className={s.check}><input name="enabled" type="checkbox" defaultChecked={current?.enabled} />Activer la signature dès la demande</label>
      <label className={s.check}><input name="legal" type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)} />
        Je confirme la validation juridique du texte et du parcours ainsi que les prix et les pièces de cette version.</label>
      <button className={s.button} disabled={!checked || catalogue.isError || catalogue.isFetching || state.isLoading}>Publier cette version</button>
    </form>}
    {message && <p role="status">{message}</p>}
  </details>;
}
