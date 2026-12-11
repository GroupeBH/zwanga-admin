"use client";
import { Fragment, useState } from 'react';
import type { DocumentPackCatalogue } from '@/lib/features/proServices/documentPacks';
import { documentTariffLabel, type DocumentOption } from '@/lib/features/proServices/documentTariffs';
import { DocumentPriceEditor } from './DocumentPriceEditor';
import s from '../services.module.css';

export function DocumentPriceCatalogue({ data, documents, editable, unavailable }: {
  data: DocumentPackCatalogue; documents: DocumentOption[]; editable: boolean; unavailable: boolean;
}) {
  const [vehicle, setVehicle] = useState(data.config.packs[0]?.code ?? 'moto');
  const [editing, setEditing] = useState<string>();
  const [message, setMessage] = useState('');
  const [missingOnly, setMissingOnly] = useState(false);
  const pack = data.config.packs.find(item => item.code === vehicle);
  if (!pack) return <p role="alert" className={s.error}>Tarifs du véhicule indisponibles. Actualisez la page.</p>;
  const missing = (lines: typeof pack.lines) => documents.filter(document => !lines.some(line => line.code === document.code)).length;
  const unpriced = missing(pack.lines);
  // The document being edited stays in view even when it no longer matches the filter.
  const listed = missingOnly && unpriced ? documents.filter(document => document.code === editing ||
    !pack.lines.some(line => line.code === document.code)) : documents;
  return <>
    <div className={s.priceToolbar}>
      <fieldset className={s.segmented} disabled={!!editing}>
        <legend>Type de véhicule</legend>
        {data.config.packs.map(item => {
          const count = missing(item.lines);
          return <label key={item.code} className={s.segment}>
            <input type="radio" name="tariff-vehicle" value={item.code} checked={item.code === vehicle} disabled={!!editing}
              onChange={event => { if (!editing) { setVehicle(event.target.value); setMessage(''); } }} />
            {item.name}
            {!!count && <span className={s.count} title={`${count} document${count > 1 ? 's' : ''} sans tarif`}>{count}</span>}
          </label>;
        })}
      </fieldset>
      <p className={s.muted}>{documents.length} documents · {unpriced ? `${unpriced} sans tarif` : 'tous tarifés'} · tarifs publiés v{data.version}</p>
    </div>
    {!!editing && <p className={s.muted}>Terminez ou annulez la modification en cours pour changer de véhicule.</p>}
    {!pack.enabled && <p className={`${s.notice} ${s.noticeWarning}`}>Ces tarifs sont désactivés pour {pack.name} : ils ne sont pas proposés dans l’application.</p>}
    {!editable && <p className={s.muted}>Consultation des prix. Leur modification nécessite un compte super-administrateur.</p>}
    {unavailable && <p role="status" className={s.muted}>Actualisation nécessaire ou en cours · modification suspendue.</p>}
    {message && <p role="status" className={s.notice}>{message}</p>}
    {!!unpriced && <label className={s.check}>
      <input type="checkbox" checked={missingOnly} onChange={event => setMissingOnly(event.target.checked)} />
      Afficher uniquement les {unpriced > 1 ? `${unpriced} documents` : 'documents'} sans tarif
    </label>}
    <div className={s.tableWrap}><table className={`${s.table} ${s.priceTable}`} aria-label={`Prix des documents · ${pack.name}`} aria-busy={unavailable}>
      <thead><tr><th scope="col">Document</th><th scope="col">Prix indicatif</th><th scope="col">{editable ? 'Action' : 'Accès'}</th></tr></thead>
      <tbody>{listed.map(document => {
        const lines = pack.lines.filter(line => line.code === document.code);
        const open = editing === document.code;
        return <Fragment key={document.code}>
          <tr className={open ? s.priceRowOpen : undefined}>
            <th scope="row">{document.label}</th>
            <td>{lines.length ? <strong>{documentTariffLabel(lines)}</strong> : <span className={s.priceMissing}>{documentTariffLabel(lines)}</span>}
              {lines.length > 1 && <small>{lines.length} postes inclus</small>}</td>
            <td>{editable ? <button type="button" className={lines.length ? `${s.button} ${s.secondary} ${s.small}` : `${s.button} ${s.small}`}
              aria-expanded={open} aria-label={`${lines.length ? 'Modifier le prix' : 'Ajouter un prix'} · ${document.label}`}
              disabled={unavailable || !!editing || (!lines.length && pack.lines.length >= 20)}
              onClick={() => { if (!unavailable && !editing) { setEditing(document.code); setMessage(''); } }}>
              {lines.length ? 'Modifier' : 'Ajouter un prix'}
            </button> : <span className={s.muted}>Lecture seule</span>}</td>
          </tr>
          {open && <tr><td colSpan={3}><DocumentPriceEditor key={`${vehicle}:${document.code}`}
            data={data} vehicle={vehicle} document={document} editable={editable} unavailable={unavailable}
            onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); setMessage('Prix enregistré. Les prochaines estimations dans l’application utiliseront les tarifs publiés.'); }} /></td></tr>}
        </Fragment>;
      })}</tbody>
    </table></div>
    {!documents.length && <p className={s.empty}>Aucun document dans le catalogue.</p>}
    <p className={s.muted}>Prix des documents hors financement. Les montants en FC sont convertis avec le taux configuré pour calculer l’estimation globale. Les devis et contrats existants restent inchangés.</p>
  </>;
}
