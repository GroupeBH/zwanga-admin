export type ReviewStatus = "open" | "proposed" | "approved_pending_execution";
export interface RefundReview {
  id: string;
  creditId: string;
  openedBy: string;
  source: "execution" | "backfill";
  reason: string;
  status: ReviewStatus;
  revision: number;
  proposalId: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface RefundSnapshot {
  status: string;
  deliveryState: string;
  principalMinor: string;
  paidMinor: string;
  depositPaidMinor: string;
  remainingMinor: string;
  borrowerPaidMinor: string;
  journalCount: string;
  entryCount: string;
  scheduleVersion: number;
}
export interface RefundProposal {
  id: string;
  reviewId: string;
  proposedBy: string;
  refundMinor: string;
  debtReliefMinor: string;
  currency: string;
  reason: string;
  snapshot: RefundSnapshot;
  createdAt: string;
}
export interface RefundDecision {
  decidedBy: string;
  decision: "approve" | "reject";
  reason: string;
  createdAt: string;
}
export interface RefundDetail {
  review: RefundReview;
  snapshot: RefundSnapshot;
  proposal: RefundProposal | null;
  decision: RefundDecision | null;
  proposalStale: boolean;
  financialExecution: false;
  permissions?: {
    canPropose: boolean;
    canReject: boolean;
    canApprove: boolean;
  };
}
export interface RefundHistoryRow extends RefundProposal {
  decision: "approve" | "reject" | null;
  decidedBy: string | null;
  decisionReason: string | null;
  decidedAt: string | null;
}
export interface RefundPage<T> {
  items: T[];
  nextCursor: string | null;
}
export interface RefundBacklog {
  id: string;
  deliveryState: "returned" | "rejected";
}
export type RefundCommand =
  | { kind: "open"; id: string; reason: string }
  | {
      kind: "propose";
      id: string;
      expectedRevision: number;
      reason: string;
      refundMinor: string;
      debtReliefMinor: string;
    }
  | {
      kind: "decide";
      id: string;
      expectedRevision: number;
      reason: string;
      proposalId: string;
      decision: "approve" | "reject";
    };
export type SubmittedRefundCommand = RefundCommand & { mutationId: string };
