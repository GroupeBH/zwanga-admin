import { minor } from './types';

export function documentQuoteCosts(data: Pick<FormData, 'get'>, codes: string[], totalMinor: number) {
  const documents = codes.map(code => ({ code, amountMinor: minor(String(data.get(`documentCost:${code}`) ?? '')) }));
  const feesMinor = minor(String(data.get('documentFees') ?? ''));
  const repaymentInstructions = String(data.get('repaymentInstructions') ?? '').trim();
  if (!documents.length || new Set(codes).size !== codes.length ||
    documents.reduce((sum, line) => sum + line.amountMinor, feesMinor) !== totalMinor)
    throw new Error('Les prix des documents et les frais doivent correspondre exactement au total du devis.');
  if (repaymentInstructions.length < 10 || repaymentInstructions.length > 2000)
    throw new Error('Précisez comment rembourser et faire valider le versement (10 à 2 000 caractères).');
  return { costBreakdown: { documents, feesMinor }, repaymentInstructions };
}
