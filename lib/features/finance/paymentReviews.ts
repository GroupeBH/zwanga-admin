import { getApiErrorStatus } from '../../utils/apiErrors';

export interface PaymentReview {
  paymentId: string;
  reviewRequiredAt: string;
  reviewReason: string;
  attempts: number;
  revision: number;
  provider: string;
  purpose: string;
  status: string;
  amount: string | number;
  currency: string;
  reference: string;
  orderNumber: string | null;
}

export interface PaymentReviewsPage {
  items: PaymentReview[];
  page: number;
  limit: number;
}

export const PAYMENT_REVIEW_PAGE_SIZE = 25;

export function canSupplyDepositOrder(review: PaymentReview): boolean {
  return review.provider === 'flexpay' && !review.orderNumber &&
    ['generic', 'subscription_pro', 'trip_booking', 'wallet_top_up'].includes(review.purpose);
}

export function validDepositOrder(value: string): boolean {
  return /^[!-~]{1,120}$/.test(value);
}

export function paymentReviewReason(reason: string): string {
  if (reason === 'MISSING_PROVIDER_ORDER') return 'Numéro de commande prestataire manquant';
  if (reason === 'RETRY_LIMIT_REACHED') return 'Limite des vérifications automatiques atteinte';
  return 'Vérification manuelle requise';
}

export function paymentReviewError(error: unknown): string {
  const status = getApiErrorStatus(error);
  if (status === 401) return 'Session expirée. Reconnectez-vous.';
  if (status === 403) return 'Cette revue est réservée au super administrateur.';
  if (status === 404) return 'Dossier introuvable ou fonctionnalité non disponible sur ce backend.';
  if (status === 409) return 'Dossier modifié ou preuve incompatible. Actualisez et vérifiez le dossier avant toute nouvelle action.';
  if (status === 400 || status === 422) return 'Données ou preuve prestataire non acceptées. Vérifiez le dossier sans demander de nouveau débit.';
  if (status === 429) return 'Trop de demandes. Patientez avant une nouvelle vérification.';
  // Never render provider payloads or claim that a timeout means no side effect.
  return 'Résultat indisponible. Actualisez le dossier avant de réessayer ; aucun nouveau débit ne doit être demandé.';
}
