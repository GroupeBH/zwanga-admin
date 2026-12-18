"use client";
import { IntakeAppointment } from './IntakeAppointment';
import { useRef, useState } from 'react';
import type { ServiceCase } from '@/lib/features/proServices/types';
import { useProCaseActionMutation } from '@/lib/features/proServices/proServicesApi';
import { getApiErrorMessage } from '@/lib/utils/apiErrors';
import s from './services.module.css';

/** Print only the approved snapshot, never the drawer, history or private archive reference. */
export function printContract(contract: NonNullable<NonNullable<ServiceCase['quote']>['contract']>, intake?: NonNullable<ServiceCase['quote']>['intake']) {
  const frame = document.createElement('iframe');
  frame.title = 'Impression du contrat';
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:none';
  document.body.appendChild(frame);
  try {
    const doc = frame.contentDocument!, win = frame.contentWindow!;
    doc.title = 'Contrat Zwanga';
    doc.documentElement.lang = 'fr';
    const style = doc.createElement('style');
    style.textContent = '@page{size:A4;margin:18mm}body{font:11pt/1.5 Arial;color:#172d3b;overflow-wrap:anywhere}h2{break-after:avoid;font-size:13pt}p{white-space:pre-wrap}section:last-child{break-inside:avoid;padding-bottom:24mm}';
    doc.head.appendChild(style);
    const digest = doc.createElement('p');
    digest.textContent = 'Version à signer · SHA-256 ' + contract.digest;
    doc.body.appendChild(digest);
    if (intake) {
      const receipt = doc.createElement('p');
      receipt.textContent = 'Signature du demandeur dans l’application · ' + intake.signedName + ' · ' +
        intake.mention + ' · ' + new Date(intake.signedAt).toLocaleString('fr-FR', { timeZone: 'Africa/Kinshasa' }) + ' (Kinshasa)';
      doc.body.appendChild(receipt);
    }
    for (const { title, body } of contract.sections) {
      const section = doc.createElement('section');
      const heading = doc.createElement('h2'), text = doc.createElement('p');
      heading.textContent = title; text.textContent = body;
      section.append(heading, text); doc.body.appendChild(section);
    }
    win.addEventListener('afterprint', () => frame.remove(), { once: true });
    win.focus(); win.print();
  } catch (error) { frame.remove(); throw error; }
}

export function DocumentContractPanel({ item, onDone }: { item: ServiceCase; onDone: (message: string) => void }) {
  const [save, state] = useProCaseActionMutation();
  const [error, setError] = useState('');
  const lock = useRef(false);
  const quote = item.quote, contract = quote?.contract;
  if (!quote || !contract) return null;
  const slot = quote.intake?.appointment;
  const pending = !!item.awaitingSignatures && !item.acceptedAt && item.status === 'quoted';
  return <section className={s.block}>
    <h3>{contract.verified ? 'Signatures vérifiées' : pending ? quote.intake ? 'Contrat signé par le demandeur' : 'Accord de principe reçu' : 'Projet non signable'}</h3>
    {quote.intake && <IntakeAppointment key={slot?.id} item={item} onDone={onDone} />}
    {!quote.intake && <p>Accord du {new Date(contract.approvedAt).toLocaleString('fr-FR')} · Version {quote.version}</p>}
    {contract.verified && <p>Signé le {contract.verified.signedOn.split('-').reverse().join('/')}</p>}
    <details><summary>Lire le texte approuvé</summary>
      {contract.sections.map(({ title, body }, i) => <div key={i}><h4>{title}</h4>
        <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{body}</p></div>)}
      <p style={{ overflowWrap: 'anywhere' }}>SHA-256 · {contract.digest}</p>
    </details>
    {pending && <>
      <button type="button" className={s.button} onClick={() => {
        try { printContract(contract, quote.intake); } catch { setError('Impression impossible. Vérifiez votre navigateur.'); }
      }}>Imprimer le contrat</button>
      <p className={s.hint}>Imprimez deux exemplaires. Vérifiez l’identité, la mention manuscrite et les signatures du conducteur et du représentant habilité avec son sceau. Remettez un original au conducteur.</p>
      {(!quote.intake || slot?.state === 'confirmed') && <form className={s.form} onSubmit={async event => {
        event.preventDefault();
        if (lock.current) return;
        const data = new FormData(event.currentTarget);
        if (String(data.get('digest')).trim().toLowerCase() !== contract.digest.slice(-8)) {
          setError('La référence ne correspond pas à la version à vérifier.'); return;
        }
        lock.current = true; setError('');
        try {
          await save({ id: item.id, action: 'verify-signatures', body: { quoteVersion: quote.version,
            ...(quote.intake && { slotId: slot?.id, piecesChecked: data.has('pieces') }),
            digest: contract.digest, signedOn: data.get('signedOn'), archiveReference: String(data.get('archive')).trim(),
            identityChecked: data.has('identity'), signaturesChecked: data.has('signatures') } }).unwrap();
          onDone('Signatures vérifiées. Le dossier est accepté.');
        } catch (reason) {
          lock.current = false; setError(getApiErrorMessage(reason, 'Vérification impossible. Actualisez le dossier.'));
        }
      }}>
        <label>8 derniers caractères du SHA-256 imprimé<input required name="digest" pattern="[0-9a-fA-F]{8}" /></label>
        <label>Date de signature<input required name="signedOn" type="date" /></label>
        <label>Référence de l’original archivé<input required name="archive" minLength={6} maxLength={120} /></label>
        <label className={s.check}><input type="checkbox" required name="identity" />Identité du conducteur et pouvoir du signataire vérifiés</label>
        <label className={s.check}><input type="checkbox" required name="signatures" />Deux exemplaires signés vérifiés et copie remise</label>
        {quote.intake && <label className={s.check}><input type="checkbox" required name="pieces" />Originaux contrôlés au rendez-vous et conformes aux pièces jointes</label>}
        <button className={s.button} disabled={state.isLoading}>{quote.intake ? 'Entériner le contrat au rendez-vous' : 'Confirmer les signatures'}</button>
      </form>}
    </>}
    {error && <p role="alert" className={s.error}>{error}</p>}
  </section>;
}
