"use client";

import { useId, useState } from 'react';
import { useGetManualKycSchemaQuery, useGetManualKycQuery, useSaveManualKycMutation, useDownloadManualKycFileMutation,
  type ManualDossier } from '@/lib/features/kyc/manualKycApi';
import { getApiErrorMessage } from '@/lib/utils/apiErrors';
import { downloadBlob } from '@/lib/utils/downloadBlob';
import { confirmAction } from '@/app/components/ui/Feedback';
import shared from '../styles/page.module.css';
import styles from './UserDetails.module.css';

const uploads = [
  ['document_front', 'Pièce d’identité — recto'], ['document_back', 'Pièce d’identité — verso'],
  ['selfie', 'Photo du visage'], ['address_proof', 'Justificatif de domicile'],
] as const;

export default function ManualKycForm({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  return <details className={styles.history} onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Saisie manuelle des informations et documents KYC</summary>
    {open ? <ManualKycLoader key={userId} userId={userId} /> : null}
  </details>;
}

function ManualKycLoader({ userId }: { userId: string }) {
  const query = useGetManualKycQuery(userId);
  const [saved, setSaved] = useState(false);
  const [epoch, setEpoch] = useState(0);
  if (query.isLoading) return <p role="status">Chargement du dossier manuel…</p>;
  if (query.isError || !query.data) return <div role="alert">
    <p className={shared.errorText}>{getApiErrorMessage(query.error, 'Impossible de charger le dossier manuel.')}</p>
    <button type="button" className={shared.secondaryButton} onClick={() => void query.refetch()}>Réessayer</button>
  </div>;
  return <>
    {saved ? <p className={shared.successText} role="status">Saisie enregistrée. La décision KYC n’a pas été modifiée.</p> : null}
    <Editor key={`${query.data.kycId}-${query.data.revision}-${epoch}`} userId={userId} dossier={query.data}
      saved={() => { setSaved(true); void query.refetch(); }} reload={() => {
        void query.refetch().then((result) => { if (result.data) setEpoch((value) => value + 1); });
      }} />
  </>;
}

function Editor({ userId, dossier, saved, reload }: { userId: string; dossier: ManualDossier; saved: () => void; reload: () => void }) {
  const schema = useGetManualKycSchemaQuery();
  const prefix = useId();
  const [fields, setFields] = useState(dossier.fields);
  const [note, setNote] = useState(dossier.note);
  const [files, setFiles] = useState<Record<string, File>>({});
  const [error, setError] = useState('');
  const [save, { isLoading }] = useSaveManualKycMutation();
  const [download, { isLoading: downloading }] = useDownloadManualKycFileMutation();
  const submit = async () => {
    setError('');
    if (note.trim().length < 10) { setError('Décrivez la source des informations et le contrôle réalisé (10 caractères minimum).'); return; }
    const body = new FormData();
    body.set('payload', JSON.stringify({ kycId: dossier.kycId, baseRevision: dossier.revision, fields, note }));
    for (const [slot, file] of Object.entries(files)) body.set(slot, file);
    try { await save({ userId, body }).unwrap(); saved(); }
    catch (reason) { setError(getApiErrorMessage(reason, 'Enregistrement impossible. Rechargez le dossier avant de réessayer.')); }
  };
  if (schema.isLoading) return <p role="status">Chargement du formulaire…</p>;
  if (!schema.data || schema.isError) return <div role="alert"><p>Formulaire indisponible.</p>
    <button type="button" onClick={() => void schema.refetch()} className={shared.secondaryButton}>Réessayer</button></div>;
  return <div className={`${shared.card} ${styles.decisionBox}`}>
    <h3>{dossier.kycId ? 'Compléter le dossier' : 'Créer un dossier KYC manuel'}</h3>
    <p className={styles.fieldHelp}>Ces informations sont déclarées par un administrateur. Elles ne remplacent pas les résultats Didit,
      ne prouvent pas un contrôle automatique réussi et ne valent pas consentement recueilli auprès de la personne.
      La validation ou le refus reste une action séparée.</p>
    {dossier.recordedAt ? <p className={styles.meta}>Dernière saisie : {new Date(dossier.recordedAt).toLocaleString('fr-CD')} · Révision {dossier.revision} · Auteur : {dossier.recordedBy}</p> : null}
    <fieldset disabled={isLoading} className={shared.form}>
      <legend>Informations du dossier</legend>
      {schema.data.groups.map((group, index) => <details key={group.id} open={index === 0 ? true : undefined} className={styles.history}>
        <summary>{group.title}</summary>
        <div className={shared.fieldGrid}>
          {group.fields.map((field) => <label key={field.key} className={styles.fieldLabel} htmlFor={`${prefix}-${field.key}`}>
            {field.label}
            {field.type === 'boolean' ? <select id={`${prefix}-${field.key}`} value={fields[field.key] ?? ''}
              onChange={(event) => setFields({ ...fields, [field.key]: event.target.value })}>
              <option value="">Non renseigné</option><option value="true">Oui</option><option value="false">Non</option>
            </select> : <input id={`${prefix}-${field.key}`} type={field.type} value={fields[field.key] ?? ''}
              maxLength={field.maxLength} autoComplete="off" min={field.type === 'number' ? 0 : undefined}
              step={field.type === 'number' ? 'any' : undefined}
              onChange={(event) => setFields({ ...fields, [field.key]: event.target.value })} />}
          </label>)}
        </div>
      </details>)}
      <div className={shared.fieldGrid}>
        {uploads.map(([slot, label]) => <label key={slot} className={styles.fieldLabel} htmlFor={`${prefix}-${slot}`}>
          {label}<input id={`${prefix}-${slot}`} type="file" accept="image/jpeg,image/png,image/webp"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file && file.size > 5 * 1024 * 1024) {
                setError('Chaque image doit faire au maximum 5 Mio.'); event.target.value = '';
                setFiles((current) => { const next = { ...current }; delete next[slot]; return next; }); return;
              }
              setFiles((current) => { const next = { ...current }; if (file) next[slot] = file; else delete next[slot]; return next; });
            }} />
        </label>)}
      </div>
      <p className={styles.fieldHelp}>JPEG, PNG ou WebP, 5 Mio par image. Une nouvelle image remplace celle du même emplacement ; les autres sont conservées. Stockage privé, conservation de trois ans.</p>
      {dossier.files.map((file) => <button key={file.index} type="button" className={shared.secondaryButton} disabled={downloading}
        onClick={async () => {
          if (!dossier.kycId || !dossier.archiveId) return;
          try { downloadBlob(await download({ kycId: dossier.kycId, archiveId: dossier.archiveId, index: file.index }).unwrap(), `kyc-${file.nodeId ?? file.kind}.jpg`); }
          catch (reason) { setError(getApiErrorMessage(reason, 'Document indisponible.')); }
        }}>Télécharger : {uploads.find(([slot]) => slot === file.nodeId)?.[1] ?? file.kind}</button>)}
      <label className={styles.fieldLabel} htmlFor={`${prefix}-note`}>Source et compte rendu de la saisie (obligatoire)</label>
      <textarea id={`${prefix}-note`} className={styles.textArea} rows={3} maxLength={2000} value={note}
        onChange={(event) => setNote(event.target.value)} placeholder="Pièce présentée au bureau, informations fournies par la personne, réserves éventuelles…" />
    </fieldset>
    {error ? <p role="alert" className={shared.errorText}>{error}</p> : null}
    <div className={shared.rowActions}>
      <button type="button" className={shared.primaryButton} disabled={isLoading} onClick={() => void submit()}>
        {isLoading ? 'Enregistrement…' : 'Enregistrer sans changer la validation'}</button>
      <button type="button" className={shared.secondaryButton} disabled={isLoading} onClick={async () => {
        if (await confirmAction({ title: 'Recharger le dossier ?', message: 'La saisie non enregistrée sera abandonnée.', confirmLabel: 'Recharger', tone: 'danger' })) reload();
      }}>Recharger</button>
    </div>
  </div>;
}
