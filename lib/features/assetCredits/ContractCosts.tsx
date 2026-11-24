type CreditCosts = {
  costDisclosureVersion?: string | null;
  cashPriceMinor?: string | null; creditFeeMinor?: string | null; installmentPeriod?: 'week' | 'month' | null;
  minimumDueMinor?: number;
  installments?: { ordinal: number; dueAt: string | null; amountMinor: number; remainingMinor: number }[];
};
const fc = (value: string | number) => (Number(value) / 100).toLocaleString('fr-FR') + ' FC';
export function ContractCosts({ credit }: { credit: CreditCosts }) {
  if (!credit.costDisclosureVersion) return <p>Détail du coût et des échéances : consulter les conditions de cet ancien contrat.</p>;
  const period = credit.installmentPeriod === 'week' ? 'semaine(s)' : 'mois';
  return <section aria-label="Frais et échéances" style={{ display: 'grid', gap: 12, marginBlock: 16 }}>
    <p>Prix du bien : <strong>{fc(credit.cashPriceMinor!)}</strong> · Frais fixes inclus : <strong>{fc(credit.creditFeeMinor!)}</strong></p>
    {!!credit.installments?.length ? <>
      <p>{credit.installments.length} échéances minimums. À compléter à ce jour : <strong>{fc(credit.minimumDueMinor ?? 0)}</strong>, déjà compris dans le reste à rembourser.</p>
      <details><summary style={{ cursor: 'pointer', paddingBlock: 12 }}>Voir toutes les échéances</summary>
        <ol>{credit.installments.map(row => <li key={row.ordinal} style={{ paddingBlock: 8 }}>
          {row.dueAt ? new Date(row.dueAt).toLocaleDateString('fr-FR') : row.ordinal + ' ' + period + ' après remise'} : {fc(row.amountMinor)}
          {row.dueAt && ' · reste ' + fc(row.remainingMinor)}
        </li>)}</ol>
      </details>
      <p>Les remboursements des trajets et du solde couvrent ces minimums, sans double dette. Les dates sont fixées à la remise du bien. Aucun prélèvement automatique à date fixe.</p>
    </> : <p>Sans échéance minimum à date fixe.</p>}
  </section>;
}

