import type { Offering, ServiceCase } from '@/lib/features/proServices/types';
import { minorInput } from '@/lib/features/proServices/quoteSchedule';
import s from './services.module.css';

export function DocumentQuoteFields({ item, offering, currency, fees, onPrice }: {
  item: ServiceCase; offering?: Offering; currency: string;
  fees?: { dossier: number; credit: number; tax: number; fees: number; total: number } | null;
  onPrice?: (index: number, price: string) => void;
}) {
  return <fieldset>
    <legend>Prix par document et remboursement</legend>
    <div className={s.form}>
      <p className={s.hint}>Ces montants et consignes seront visibles dans l’application et conservés avec le devis accepté. Aucun ancien contrat n’est recalculé.</p>
      {item.application.documents.map((code, index) => <label key={code}>
        {offering?.documentOptions.find(doc => doc.code === code)?.label ?? code} · {currency}
        <input name={`documentCost:${code}`} inputMode="decimal" required placeholder="Prix convenu"
          onChange={event => onPrice?.(index, event.target.value)}
          defaultValue={item.quote?.costBreakdown?.documents.find(line => line.code === code)?.amountMinor === undefined ? '' :
            minorInput(item.quote.costBreakdown.documents.find(line => line.code === code)!.amountMinor)} />
      </label>)}
      {offering?.terms?.documentContract ? <div className={s.notice} role="status">
        <input type="hidden" name="documentFees" value={fees ? minorInput(fees.fees) : ''} />
        {fees ? <>Dossier {minorInput(fees.dossier)} · Échelonnement {minorInput(fees.credit)} · TVA {minorInput(fees.tax)} {currency}
          <p>Total attendu avec les documents · {minorInput(fees.total)} {currency}</p></> : 'Saisissez chaque tarif pour calculer les frais du contrat.'}
      </div> : <label>Autres frais inclus · {currency}
        <input name="documentFees" inputMode="decimal" required defaultValue={minorInput(item.quote?.costBreakdown?.feesMinor ?? 0)} />
        <span className={s.hint}>Dossier, financement et taxes : détaillez ces frais dans la description. Ne les ajoutez pas une seconde fois au total.</span>
      </label>}
      <label>Comment rembourser
        <textarea name="repaymentInstructions" minLength={10} maxLength={2000} required
          placeholder="Modes acceptés, canal officiel, référence à indiquer et preuve à fournir pour la validation…"
          defaultValue={item.quote?.repaymentInstructions ?? ''} />
        <span className={s.hint}>Indiquez uniquement les moyens réellement disponibles. Ce champ ne crée ni prélèvement ni paiement automatique.</span>
      </label>
    </div>
  </fieldset>;
}
