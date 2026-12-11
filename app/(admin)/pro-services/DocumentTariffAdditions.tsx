"use client";
import { useState } from 'react';
import { unpricedDocuments, type DocumentOption, type TariffPack } from '@/lib/features/proServices/documentTariffs';
import s from './services.module.css';

export function DocumentTariffAdditions({ pack, index, options, onChange, disabled }: {
  pack: TariffPack; index: number; options: DocumentOption[]; onChange: () => void; disabled: boolean;
}) {
  const [added, setAdded] = useState<string[]>([]);
  const [choice, setChoice] = useState('');
  const available = unpricedDocuments(pack, options, added);
  const full = pack.lines.length + added.length >= 20;
  return <section className={s.section} aria-label={`Ajouter des tarifs · ${pack.name}`}>
    <h4>Documents sans tarif</h4>
    <p className={s.muted}>Sans prix renseigné, le document reste « À confirmer » dans l’application.</p>
    {added.map(code => <div key={code} className={s.section}>
      <strong>{options.find(option => option.code === code)?.label ?? code} · nouveau tarif</strong>
      <input type="hidden" name={`new-code-${index}`} value={code} />
      <div className={s.columns}>
        <label>Prix du document<input required type="number" min="0" max="10000000" step="0.01" name={`new-cost-${index}-${code}`} /></label>
        <label>Devise<select name={`new-currency-${index}-${code}`} defaultValue="USD"><option>USD</option><option value="CDF">CDF (FC)</option></select></label>
      </div>
      <label className={s.check}><input type="checkbox" name={`new-annual-${index}-${code}`} />Document annuel</label>
      <label>Précision<input maxLength={300} name={`new-note-${index}-${code}`} /></label>
      <button type="button" className={`${s.button} ${s.secondary} ${s.small}`} disabled={disabled}
        onClick={() => { if (!disabled) { setAdded(current => current.filter(item => item !== code)); onChange(); } }}>Retirer cet ajout</button>
    </div>)}
    {!!available.length && !full ? <div className={s.columns}>
      <label>Document à tarifer<select value={choice} disabled={disabled} onChange={event => setChoice(event.target.value)}>
        <option value="">Choisir un document</option>
        {available.map(option => <option key={option.code} value={option.code}>{option.label}</option>)}
      </select></label>
      <button type="button" className={`${s.button} ${s.secondary}`} disabled={disabled || !choice}
        onClick={() => {
          if (disabled || full || !available.some(option => option.code === choice)) return;
          setAdded(current => current.includes(choice) ? current : [...current, choice]); setChoice(''); onChange();
        }}>Ajouter un prix</button>
    </div> : <p className={s.muted}>{full ? 'Limite de 20 lignes atteinte pour ce véhicule.' : 'Tous les documents du catalogue ont un tarif.'}</p>}
  </section>;
}
