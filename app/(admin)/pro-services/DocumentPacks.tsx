"use client";
import { useRef, useState } from 'react';
import { useConfigureDocumentPacksMutation, useDocumentPacksQuery, usePreviewDocumentPacksMutation } from '@/lib/features/proServices/proServicesApi';
import type { DocumentPackCatalogue, DocumentPackEstimate } from '@/lib/features/proServices/documentPacks';
import { packConfigFingerprint } from '@/lib/features/proServices/documentPacks';
import { amount, minor } from '@/lib/features/proServices/types';
import { getApiErrorMessage } from '@/lib/utils/apiErrors';
import { addedTariffLines, type DocumentOption } from '@/lib/features/proServices/documentTariffs';
import { DocumentTariffAdditions } from './DocumentTariffAdditions';
import s from './services.module.css';

export function PackCaseEstimate({ pack }: { pack: DocumentPackEstimate }) {
  return <section className={s.notice}>
    <h3>Pack {pack.name} · estimation v{pack.version}</h3>
    <strong>{amount(pack.totalMinor, 'USD')} · 12 mois</strong>
    <p>11 × {amount(pack.installments[0], 'USD')}, puis {amount(pack.installments[11], 'USD')}.</p>
    <p className={s.muted}>Ce n’est pas un devis accepté. Vérifiez les tarifs, la fiscalité et les pièces applicables avant de proposer le devis définitif.</p>
    <details><summary>Détail de l’estimation conservée</summary>
      {pack.documents.map((line, index) => <p key={`${line.code}-${index}`}>{line.label} — {line.note}</p>)}
      <p>Base : {amount(pack.capitalMinor, 'USD')} · Dossier : {amount(pack.dossierFeeMinor, 'USD')} · Crédit : {amount(pack.creditFeeMinor, 'USD')} · TVA simulée : {amount(pack.taxMinor, 'USD')} · Arrondi : {amount(pack.roundingMinor, 'USD')}</p>
    </details>
  </section>;
}

export function DocumentPacks({ editable, documentOptions = [] }: { editable: boolean; documentOptions?: DocumentOption[] }) {
  const query = useDocumentPacksQuery();
  return <section id="document-tariffs" className={s.config}>
    <h2>Tarifs des documents</h2>
    <p className={s.muted}>Ajoutez ou modifiez le prix de chaque document par véhicule. L’application calcule le coût global des documents choisis ; le devis définitif reste à accepter séparément.</p>
    {query.isLoading && <p role="status" className={s.muted}>Chargement…</p>}
    {query.isError && <p role="alert" className={s.error}>Tarifs indisponibles. Actualisez avant de modifier les prix.</p>}
    <div className={s.actions}><button type="button" className={`${s.button} ${s.secondary} ${s.small}`} disabled={query.isFetching} onClick={() => query.refetch()}>Actualiser les tarifs publiés</button></div>
    {query.currentData && <PackEditor data={query.currentData} editable={editable} documentOptions={documentOptions} unavailable={query.isError || query.isFetching} />}
  </section>;
}

function PackEditor({ data, editable, documentOptions, unavailable }: {
  data: DocumentPackCatalogue; editable: boolean; documentOptions: DocumentOption[]; unavailable: boolean;
}) {
  const [base, setBase] = useState(data.config);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState('');
  const [save, mutation] = useConfigureDocumentPacksMutation();
  const [preview, previewMutation] = usePreviewDocumentPacksMutation();
  const [simulation, setSimulation] = useState<DocumentPackCatalogue>();
  const busy = mutation.isLoading || previewMutation.isLoading || unavailable;
  const inFlight = useRef(false);
  const fields = [
    ['exchangeRateMinor', 'Conversion : FC pour 1 USD'], ['dossierRateBps', 'Frais de dossier (%)'],
    ['creditRateBps', 'Crédit forfaitaire pour 12 mois (%)'], ['taxRateBps', 'TVA simulée sur les frais (%)'],
  ] as const;
  return <>
    <p className={s.muted}>Version publiée : {data.version}. Les dossiers envoyés, devis et contrats existants ne sont pas recalculés.</p>
    <details><summary>Simulation des packs complets · usage interne</summary>
    <div className={s.tableWrap}><table className={s.table}><thead><tr><th>Pack publié</th><th>Total estimé USD</th><th>11 premières échéances</th><th>Dernière échéance</th></tr></thead>
      <tbody>{data.items.map(pack => <tr key={pack.code}><td>{pack.name}{!data.config.packs.find(p => p.code === pack.code)?.enabled && ' · masqué'}</td>
        <td>{amount(pack.totalMinor, 'USD')}</td><td>{amount(pack.installments[0], 'USD')}</td><td>{amount(pack.installments[11], 'USD')}</td></tr>)}</tbody>
    </table></div>
    <p className={s.muted}>TVA, coûts et conversion sont des hypothèses à valider. Le taux de crédit est forfaitaire, pas un taux annuel effectif. Aucun prélèvement automatique.</p>
    <details><summary>Rentabilité simulée · usage interne</summary>
      <p>Hypothèses du classeur : coût du capital 15 % sur encours moyen 13/24, collecte 1,5 % des encaissements, fonctionnement 15 USD, parrainage 1 % du capital et agent 1 USD par dossier. Perte totale des impayés. Ce résultat n’est pas un bénéfice net comptable et ne garantit pas la rentabilité.</p>
      {data.analysis.map(row => <p key={row.code}>{data.config.packs.find(p => p.code === row.code)?.name} : impayés à 10 % → {amount(row.netAt10PercentDefaultMinor, 'USD')} ; à 15 % → {amount(row.netAt15PercentDefaultMinor, 'USD')}</p>)}
    </details>
    </details>
    {editable ? <details open><summary>Ajouter ou modifier les prix (super-administrateur)</summary>
      {data.version !== base.version && <p role="alert" className={s.error}>Une nouvelle version existe. Votre brouillon est conservé ; rechargez-la avant d’enregistrer.</p>}
      <div className={s.actions}><button type="button" className={`${s.button} ${s.secondary} ${s.small}`} disabled={busy} onClick={() => { setBase(data.config); setRevision(v => v + 1); setMessage(''); setSimulation(undefined); }}>Recharger la version publiée et effacer le brouillon</button></div>
      <form key={revision} className={s.form} onChange={() => setSimulation(undefined)} onInvalidCapture={event => {
        // Reveal an invalid field even if its vehicle or advanced section was collapsed.
        let parent = (event.target as HTMLElement).parentElement;
        while (parent && parent !== event.currentTarget) {
          if (parent.tagName === 'DETAILS') parent.setAttribute('open', '');
          parent = parent.parentElement;
        }
      }} onSubmit={async event => {
        event.preventDefault(); if (inFlight.current || busy || !editable || data.version !== base.version) return;
        const values = new FormData(event.currentTarget);
        inFlight.current = true; setMessage('');
        try {
          const number = (key: string) => minor(String(values.get(key) ?? ''));
          const config = { ...base, ...Object.fromEntries(fields.map(([key]) => [key, number(key)])),
            packs: base.packs.map((pack, pi) => ({ ...pack, name: String(values.get(`name-${pi}`)).trim(), enabled: values.get(`enabled-${pi}`) === 'on',
              lines: [...pack.lines.map((line, li) => ({ ...line,
                amountMinor: number(`cost-${pi}-${li}`), currency: String(values.get(`currency-${pi}-${li}`)) as 'USD' | 'CDF',
                note: String(values.get(`note-${pi}-${li}`)).trim(),
              })), ...addedTariffLines(values, pack, pi, documentOptions)],
            })),
          };
          const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
          if (action === 'save') {
            if (!simulation || packConfigFingerprint(simulation.config) !== packConfigFingerprint(config)) throw new Error('Prévisualisez d’abord ces tarifs.');
            const result = await save({ expectedVersion: base.version, config }).unwrap();
            setBase(result.config); setRevision(v => v + 1); setSimulation(undefined); setMessage('Tarifs publiés : les prochaines estimations dans l’application utilisent ces prix. Les devis et contrats existants restent inchangés.');
          } else {
            setSimulation(await preview({ expectedVersion: base.version, config }).unwrap());
            setMessage('Simulation calculée, non publiée. Vérifiez le total et les hypothèses avant d’enregistrer.');
          }
        } catch (error) { setMessage(error instanceof Error ? error.message : getApiErrorMessage(error, 'Enregistrement non confirmé. Actualisez les prix publiés avant de réessayer.')); }
        finally { inFlight.current = false; }
      }}>
        <fieldset disabled={busy} className={s.form}>
          <details><summary>Conversion et frais de l’estimation à crédit</summary>
          <div className={s.columns}>{fields.map(([key, label]) => <label key={key}>{label}<input required type="number" step="0.01" min={key === 'exchangeRateMinor' ? '1' : '0'} max={key === 'exchangeRateMinor' ? '1000000' : '100'} name={key} defaultValue={(base[key] / 100).toFixed(2)} /></label>)}</div>
          </details>
          {!documentOptions.length && <p role="status">Catalogue des documents indisponible : actualisez la page pour ajouter un tarif. Les prix existants restent modifiables.</p>}
          {base.packs.map((pack, pi) => <details key={pack.code}><summary>{pack.name} · {new Set(pack.lines.map(line => line.code)).size} documents tarifés</summary>
            <label>Libellé du véhicule<input required minLength={2} maxLength={80} name={`name-${pi}`} defaultValue={pack.name} /></label>
            <label className={s.check}><input type="checkbox" name={`enabled-${pi}`} defaultChecked={pack.enabled} />Activer les tarifs pour ce véhicule</label>
            <p className={s.muted}>Les lignes d’un même document sont additionnées, y compris les frais annexes.</p>
            {pack.lines.map((line, li) => <div key={`${line.code}-${li}`} className={s.section}>
              <strong>{line.label}{line.annual && ' · annuel'}</strong>
              <div className={s.columns}><label>Coût estimé<input required type="number" min="0" max="10000000" step="0.01" name={`cost-${pi}-${li}`} defaultValue={(line.amountMinor / 100).toFixed(2)} /></label>
                <label>Devise<select name={`currency-${pi}-${li}`} defaultValue={line.currency}><option>USD</option><option value="CDF">CDF (FC)</option></select></label></div>
              <label>Précision visible par le client<input maxLength={300} name={`note-${pi}-${li}`} defaultValue={line.note} /></label>
            </div>)}
            {!!documentOptions.length && <DocumentTariffAdditions pack={pack} index={pi} options={documentOptions}
              disabled={busy} onChange={() => setSimulation(undefined)} />}
          </details>)}
          {simulation && <div role="status" className={s.notice}>{simulation.items.map(pack => <p key={pack.code}>{pack.name} : {amount(pack.totalMinor, 'USD')} · 11 × {amount(pack.installments[0], 'USD')} puis {amount(pack.installments[11], 'USD')} · résultat simulé à 15 % d’impayés : {amount(simulation.analysis.find(row => row.code === pack.code)!.netAt15PercentDefaultMinor, 'USD')}</p>)}</div>}
          <div className={s.actions}>
            <button className={simulation ? `${s.button} ${s.secondary}` : s.button} type="submit" value="preview">1. Calculer sans publier</button>
            <button className={simulation ? s.button : `${s.button} ${s.secondary}`} type="submit" value="save" disabled={!simulation || data.version !== base.version}>2. Enregistrer les prix indicatifs</button>
          </div>
        </fieldset>
      </form>
      {message && <p role="status" className={s.notice}>{message}</p>}
    </details> : <p className={s.muted}>La modification des tarifs est réservée au super-administrateur.</p>}
  </>;
}
