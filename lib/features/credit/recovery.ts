/* Gestion du crédit : retards, paliers de relance et échéanciers.
   Aucune dépendance réseau : la logique est testée dans tests/creditRecovery.test.cjs.

   Deux sources de contrats coexistent côté serveur :
   - « offres de l'équipe » (crédit matériel historique, /asset-credits) : chaque
     contrat donne le montant des échéances dépassées non couvertes ;
   - « achats du catalogue » (Zwanga Pro, /zwanga-pro) : le serveur donne la liste
     des contrats en retard et leur ancienneté, le montant se lit dans le contrat. */

export type CreditSource = "team" | "catalogue";

const DAY = 86_400_000;

export const daysSince = (iso: string | null | undefined, now = Date.now()) => {
  if (!iso) return 0;
  const time = new Date(iso).getTime();
  return Number.isNaN(time) ? 0 : Math.max(0, Math.floor((now - time) / DAY));
};

/* --- Paliers de relance ---------------------------------------------------
   Paliers proposés par défaut, à ajuster ici selon la politique de recouvrement
   de Zwanga. Le seuil `from` est le nombre de jours de retard de la plus ancienne
   échéance impayée. */

export type RecoveryStageId = "reminder" | "follow_up" | "formal" | "recovery";

export interface RecoveryStage {
  readonly id: RecoveryStageId;
  readonly from: number;
  readonly title: string;
  readonly range: string;
  readonly tone: "warning" | "danger";
  readonly summary: string;
  readonly steps: readonly string[];
}

export const RECOVERY_STAGES: readonly RecoveryStage[] = [
  {
    id: "reminder",
    from: 0,
    title: "Rappel",
    range: "0 à 7 jours",
    tone: "warning",
    summary: "Retard récent : un simple rappel suffit le plus souvent.",
    steps: [
      "Appeler ou écrire à la personne pour lui rappeler le montant à régulariser.",
      "Rappeler que chaque trajet rembourse automatiquement une part du crédit et qu’un versement depuis son solde Zwanga est possible à tout moment.",
    ],
  },
  {
    id: "follow_up",
    from: 8,
    title: "Relance",
    range: "8 à 30 jours",
    tone: "warning",
    summary: "Le retard s’installe : obtenir un engagement précis.",
    steps: [
      "Appeler la personne et convenir d’une date et d’un montant de paiement.",
      "Vérifier son activité : moins de trajets veut dire moins de remboursements automatiques.",
      "Si la difficulté est passagère, proposer un rééchelonnement (achats du catalogue).",
    ],
  },
  {
    id: "formal",
    from: 31,
    title: "Convocation",
    range: "31 à 60 jours",
    tone: "danger",
    summary: "Retard important : rencontrer la personne et formaliser.",
    steps: [
      "Convoquer la personne au bureau pour faire le point sur sa situation.",
      "Lui remettre un rappel écrit avec le montant dû et le délai accordé.",
      "Dernière solution amiable : un rééchelonnement accepté par la personne.",
    ],
  },
  {
    id: "recovery",
    from: 61,
    title: "Récupération du bien",
    range: "plus de 60 jours",
    tone: "danger",
    summary: "Les démarches amiables n’ont pas suffi : récupérer le bien financé.",
    steps: [
      "Organiser la restitution du bien financé avec la personne.",
      "Une fois le bien récupéré, le constater dans le contrat : les prélèvements automatiques s’arrêtent, mais la dette n’est pas effacée.",
      "Si le bien n’est pas restitué, transmettre le dossier au service juridique.",
    ],
  },
];

export const stageFor = (daysLate: number): RecoveryStage => {
  let current = RECOVERY_STAGES[0];
  for (const stage of RECOVERY_STAGES) if (daysLate >= stage.from) current = stage;
  return current;
};

/* --- Retards ---------------------------------------------------------------- */

export interface LateContract {
  readonly source: CreditSource;
  readonly id: string;
  readonly driverId: string;
  readonly label: string | null;
  readonly daysLate: number;
  /** Montant en retard, connu seulement pour les offres de l'équipe. */
  readonly lateMinor: number | null;
}

export interface TeamCreditLike {
  id: string;
  driverId: string;
  label: string;
  status: string;
  minimumDueMinor?: number;
  nextInstallment?: { dueAt: string | null } | null;
}

/** Une offre de l'équipe est en retard quand une échéance dépassée n'est pas couverte. */
export function teamLateContract(credit: TeamCreditLike, now = Date.now()): LateContract | null {
  const lateMinor = Number(credit.minimumDueMinor ?? 0);
  if (credit.status !== "active" || !(lateMinor > 0)) return null;
  return {
    source: "team",
    id: credit.id,
    driverId: credit.driverId,
    label: credit.label,
    // La prochaine échéance non couverte est la plus ancienne en retard.
    daysLate: daysSince(credit.nextInstallment?.dueAt, now),
    lateMinor,
  };
}

export const catalogueLateContract = (row: { id: string; driverId: string; overdueDays: number }): LateContract => ({
  source: "catalogue",
  id: row.id,
  driverId: row.driverId,
  label: null,
  daysLate: Math.max(0, Math.floor(row.overdueDays)),
  lateMinor: null,
});

export interface Debtor {
  readonly driverId: string;
  readonly contracts: LateContract[];
  readonly daysLate: number;
  /** Somme des montants connus ; null si aucun montant n'est connu. */
  readonly lateMinor: number | null;
  readonly stage: RecoveryStage;
}

/** Regroupe les contrats en retard par débiteur, du plus ancien retard au plus récent. */
export function groupDebtors(contracts: readonly LateContract[]): Debtor[] {
  const byDriver = new Map<string, LateContract[]>();
  for (const contract of contracts) {
    const list = byDriver.get(contract.driverId) ?? [];
    list.push(contract);
    byDriver.set(contract.driverId, list);
  }
  return [...byDriver.entries()]
    .map(([driverId, list]) => {
      const daysLate = Math.max(...list.map((item) => item.daysLate));
      const known = list.filter((item) => item.lateMinor !== null);
      return {
        driverId,
        contracts: [...list].sort((a, b) => b.daysLate - a.daysLate),
        daysLate,
        lateMinor: known.length ? known.reduce((sum, item) => sum + (item.lateMinor ?? 0), 0) : null,
        stage: stageFor(daysLate),
      };
    })
    .sort((a, b) => b.daysLate - a.daysLate || (b.lateMinor ?? 0) - (a.lateMinor ?? 0));
}

/* --- Échéanciers ------------------------------------------------------------ */

export type InstallmentState = "paid" | "partial" | "late" | "upcoming" | "undated";

export const INSTALLMENT_STATE_LABEL: Record<InstallmentState, string> = {
  paid: "Payée",
  partial: "Payée en partie",
  late: "En retard",
  upcoming: "À venir",
  undated: "Date fixée à la remise",
};

export function installmentState(
  row: { dueAt: string | null; amountMinor: string | number; remainingMinor: string | number },
  now = Date.now()
): InstallmentState {
  const remaining = Number(row.remainingMinor);
  if (!(remaining > 0)) return "paid";
  if (!row.dueAt) return "undated";
  if (new Date(row.dueAt).getTime() <= now) return "late";
  return remaining < Number(row.amountMinor) ? "partial" : "upcoming";
}

/** Somme restante des échéances dont la date est dépassée. */
export const overdueAmount = (
  rows: readonly { dueAt: string | null; amountMinor: string | number; remainingMinor: string | number }[],
  now = Date.now()
) => rows.reduce((sum, row) => (installmentState(row, now) === "late" ? sum + Number(row.remainingMinor) : sum), 0);

/** Aperçu d'un rééchelonnement, avec la même règle d'arrondi que le serveur (multiples de 0,1 FC). */
export function reschedulePreview(remainingMinor: number, count: number) {
  if (!Number.isInteger(count) || count < 1 || count > 120 || count > remainingMinor / 10) return null;
  const ordinary = Math.floor(remainingMinor / count / 10) * 10;
  return { ordinary, last: remainingMinor - ordinary * (count - 1) };
}

/* --- Contact ---------------------------------------------------------------- */

/** Numéro au format international sans « + », pour les liens WhatsApp (RDC par défaut). */
export function internationalDigits(phone?: string | null) {
  let digits = (phone ?? "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = `243${digits.slice(1)}`;
  return digits.length >= 9 ? digits : null;
}

export function reminderMessage({
  firstName,
  label,
  daysLate,
  lateAmount,
}: {
  firstName?: string | null;
  label?: string | null;
  daysLate: number;
  lateAmount?: string | null;
}) {
  const hello = firstName?.trim() ? `Bonjour ${firstName.trim()},` : "Bonjour,";
  const object = label ? ` pour « ${label} »` : "";
  const delay =
    daysLate > 0
      ? `a ${daysLate} jour${daysLate > 1 ? "s" : ""} de retard`
      : "est arrivé à échéance";
  const amount = lateAmount ? ` Montant à régulariser : ${lateAmount}.` : "";
  return `${hello} votre remboursement Zwanga${object} ${delay}.${amount} Vous pouvez faire un versement depuis votre solde dans l’application Zwanga, ou nous contacter pour trouver une solution ensemble. Merci, l’équipe Zwanga.`;
}
