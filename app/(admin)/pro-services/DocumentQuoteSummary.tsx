import { amount, type Quote } from '@/lib/features/proServices/types';
import s from './services.module.css';
export function DocumentQuoteSummary({ quote, options = [] }: { quote: Quote; options?: { code: string; label: string }[] }) {
  return <div>
    {quote.costBreakdown ? <ul className={s.plainList}>
      {quote.costBreakdown.documents.map(line => <li key={line.code}>
        <span>{options.find(doc => doc.code === line.code)?.label ?? line.code}</span><strong>{amount(line.amountMinor, quote.currency)}</strong>
      </li>)}
      <li><span>Autres frais inclus</span><strong>{amount(quote.costBreakdown.feesMinor, quote.currency)}</strong></li>
    </ul> : <p className={s.hint}>Ancien devis sans ventilation par document. Ne pas recalculer le contrat accepté.</p>}
    <h4>Comment rembourser</h4>
    <p style={{ whiteSpace: 'pre-wrap' }}>{quote.repaymentInstructions || 'Consignes non renseignées dans ce devis.'}</p>
  </div>;
}
