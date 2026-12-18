import type { DocumentPackEstimate } from './documentPacks';
export interface ContractConfig {
  office: string; rccm: string; nationalId: string; taxId: string; representative: string; capacity: string;
  dossierRateBps: number; creditRateBps: number; taxRateBps: number;
}
export interface Publication {
  version: string; enabled: boolean; city: string; config: ContractConfig; text: string; validityDays: number;
  catalogueVersion: number; repaymentInstructions: string;
  documents: { vehicle: string; code: string; priceMinor?: number; pieces: string[] }[];
}
export interface Offering {
  publication?: Publication;
  code: string;
  name: string;
  description: string;
  availability: "open" | "paused" | "coming_soon";
  engagementEnabled: boolean;
  documentOptions: { code: string; label: string }[];
  terms: {
    documentContract?: ContractConfig;
    version: string;
    text: string;
    validationReference: string;
    custodyCodes: string[];
  } | null;
}
export interface CaseRow {
  blockedByCommitment?: boolean;
  awaitingSignatures?: boolean;
  appointmentState?: 'waiting' | 'confirmed' | 'proposed' | 'reschedule' | 'ratified' | 'unavailable';
  id: string;
  fullName: string;
  serviceCode: string;
  status: string;
  createdAt: string;
  customerMessage: string;
  phone?: string;
  documentCodes?: string[];
}
export interface Quote {
  intake?: { signedName: string; signedAt: string; mention: string;
    appointment?: { id: string; state: 'confirmed' | 'proposed' | 'reschedule'; startsAt: string; address: string } };
  contractOffer?: { city: string; requiredPieces: string[] };
  contract?: { sections: { title: string; body: string }[]; digest: string; approvedAt: string;
    verified?: { signedOn: string; verifiedAt: string } };
  costBreakdown?: { documents: { code: string; amountMinor: number }[]; feesMinor: number };
  repaymentInstructions?: string;
  version: number;
  currency: "CDF" | "USD";
  totalMinor: number;
  depositMinor: number;
  providerName: string;
  description: string;
  validUntil: string;
  installments: { dueDate: string; amountMinor: number }[];
  retainedDocuments: { code: string; label: string }[];
  terms: Offering["terms"];
}
export interface ServiceCase extends CaseRow {
  updatedAt: string;
  ownerId: string | null;
  origin: string;
  acceptedAt: string | null;
  canAccept: boolean;
  quote: Quote | null;
  application: {
    relatedDocumentCaseId?: string;
    documentVehicleType?: 'moto' | 'private-car' | 'taxi' | 'minibus';
    documentPackEstimate?: DocumentPackEstimate;
    fullName: string;
    phone: string;
    vehicleDescription: string;
    plate: string;
    description: string;
    documents: string[];
  };
  finances: {
    currency: string | null;
    fundedMinor: number;
    repaidMinor: number;
    depositPaidMinor: number;
    balanceMinor: number;
    settled: boolean;
  };
  ledger: {
    id: string;
    kind: string;
    amountMinor: number;
    currency: string;
    reference: string;
    evidence: string;
    createdAt: string;
  }[];
  documents: {
    id: string;
    code: string;
    label: string;
    status: string;
    storageLocation: string;
    receipt: string;
    returnReceipt: string;
  }[];
  events: { id: string; action: string; createdAt: string; detail?: { editMode?: string; addedDocuments?: string[]; resultCaseId?: string; invalidatedQuoteVersion?: number | null } }[];
}
export const labels: Record<string, string> = {
  submitted: "Reçue",
  reviewing: "En étude",
  needs_info: "À compléter",
  quoted: "Devis proposé",
  accepted: "Accepté",
  processing: "En traitement",
  ready: "À remettre",
  completed: "Terminé",
  rejected: "Refusé",
  cancelled: "Annulé",
  deposit: "Apport",
  funding: "Avance au prestataire",
  repayment: "Remboursement",
  expected: "Prévu",
  held: "Conservé",
  release_ready: "À restituer",
  returned: "Restitué",
  application_updated: "Demande modifiée par le titulaire",
  contract_replaced: 'Version précédente archivée',
  contract_signed: "Contrat signé par le demandeur", document_viewed: "Justificatif consulté",
  appointment_proposed: "Rendez-vous proposé", appointment_confirmed: "Rendez-vous confirmé", appointment_reschedule: "Report demandé",
  contract_approved: "Accord de principe du titulaire",
  contract_verified: "Signatures vérifiées par l’équipe",
};
export const documentVehicleLabels = {
  moto: 'Moto', 'private-car': 'Voiture privée', taxi: 'Taxi', minibus: 'Minibus',
} as const;
export const amount = (minor: number, currency = "CDF") =>
  `${(minor / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} ${currency}`;
export function minor(value: string): number {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(normalized))
    throw new Error("Montant invalide (maximum deux décimales).");
  const [units, fraction = ""] = normalized.split(".");
  const result = Number(units) * 100 + Number(fraction.padEnd(2, "0"));
  if (result > 1_000_000_000) throw new Error("Montant trop élevé.");
  return result;
}
