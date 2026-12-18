import type {
  RefundCommand,
  RefundDetail,
  RefundReview,
  ReviewStatus,
} from "./types";

export const REVIEW_PAGE_SIZE = 25;
export const REVIEW_LABELS: Record<ReviewStatus, string> = {
  open: "À proposer",
  proposed: "Seconde validation attendue",
  approved_pending_execution: "Approuvé — non exécuté",
};
export const validReviewId = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const reviewHref = (id: string) =>
  validReviewId(id)
    ? `/zwanga-pro/refund-reviews?review=${encodeURIComponent(id)}`
    : "/zwanga-pro/refund-reviews";
export function refundNotificationHref(
  data: Record<string, unknown> | null | undefined,
) {
  return data?.type === "zwanga_pro_refund_review"
    ? reviewHref(typeof data.reviewId === "string" ? data.reviewId : "")
    : null;
}
export const validReason = (value: string) =>
  value.trim().length >= 10 && value.length <= 1000;

// Decimal strings only: no floating-point rounding and no silent coercion of blanks to zero.
export function parseRefundFc(value: string): string | null {
  const match = /^(0|[1-9][0-9]{0,10})(?:[.,]([0-9]{1,2}))?$/.exec(
    value.trim(),
  );
  if (!match) return null;
  const amount =
    BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
  return amount <= 1_000_000_000_000n && amount % 10n === 0n
    ? amount.toString()
    : null;
}
export function refundFc(value: string): string {
  if (!/^-?[0-9]{1,16}$/.test(value)) return "Indisponible";
  const amount = BigInt(value),
    absolute = amount < 0n ? -amount : amount;
  const fraction = absolute % 100n;
  return `${amount < 0n ? "−" : ""}${(absolute / 100n).toLocaleString("fr-FR")}${fraction ? "," + fraction.toString().padStart(2, "0") : ""} FC`;
}
export function proposalAmounts(
  refund: string,
  debt: string,
  detail: RefundDetail,
) {
  const refundMinor = parseRefundFc(refund),
    debtReliefMinor = parseRefundFc(debt);
  if (
    refundMinor === null ||
    debtReliefMinor === null ||
    !/^\d{1,16}$/.test(detail.snapshot.borrowerPaidMinor) ||
    !/^\d{1,16}$/.test(detail.snapshot.remainingMinor) ||
    BigInt(refundMinor) > BigInt(detail.snapshot.borrowerPaidMinor) ||
    BigInt(debtReliefMinor) > BigInt(detail.snapshot.remainingMinor)
  )
    return null;
  return { refundMinor, debtReliefMinor };
}
export function httpStatus(error: unknown) {
  if (!error || typeof error !== "object") return undefined;
  const e = error as { status?: unknown; originalStatus?: unknown };
  return e.status === "PARSING_ERROR" ? e.originalStatus : e.status;
}
export function definitiveFailure(error: unknown) {
  return [400, 401, 403, 404, 409, 422, 429].includes(
    httpStatus(error) as number,
  );
}
export function refundError(error: unknown) {
  switch (httpStatus(error)) {
    case 400:
    case 422:
      return "Saisie refusée. Vérifiez les montants, le motif et la révision du dossier.";
    case 401:
      return "Session expirée. Reconnectez-vous avant de poursuivre.";
    case 403:
      return "Habilitation financière absente ou retirée. Aucune action supplémentaire autorisée.";
    case 404:
      return "Dossier introuvable ou module de revue non déployé.";
    case 409:
      return "Dossier modifié, déjà arbitré ou approbateur non indépendant. Actualisez et relisez le dossier avant de décider.";
    case 429:
      return "Trop de demandes. Patientez puis actualisez le dossier.";
    default:
      return "Résultat non confirmé. Vérifiez le même envoi ou actualisez le dossier ; ne créez pas une autre opération.";
  }
}
export function confirmedResult(command: RefundCommand, result: RefundReview) {
  if (
    !result ||
    !validReviewId(result.id) ||
    !Number.isSafeInteger(result.revision) ||
    result.revision < 0 ||
    !Object.hasOwn(REVIEW_LABELS, result.status)
  )
    return false;
  if (command.kind === "open") return result.creditId === command.id;
  if (
    result.id !== command.id ||
    result.revision !== command.expectedRevision + 1
  )
    return false;
  if (command.kind === "propose")
    return (
      result.status === "proposed" &&
      !!result.proposalId &&
      validReviewId(result.proposalId)
    );
  return (
    result.proposalId === command.proposalId &&
    result.status ===
      (command.decision === "approve" ? "approved_pending_execution" : "open")
  );
}
