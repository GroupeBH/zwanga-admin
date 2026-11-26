/* Catalogue et tarifs : calculs affichés pendant la saisie.
   Ils reproduisent les règles du serveur (zwanga-backend, src/financing/commerce/commerce.policy.ts
   et schedules/installment-schedule.policy.ts) pour que l'administrateur voie, avant
   d'enregistrer, ce que l'acheteur paiera et ce que le serveur refusera. Le serveur
   reste seul juge. Montants en centimes de CDF (précision du portefeuille : 10 centimes). */

export type ProductKind = "phone" | "equipment" | "document" | "vehicle";
export type CategoryKind = "equipment" | "phone" | "accessories" | "document" | "vehicle";
export type PlanPeriod = "week" | "month";

export const PRODUCT_KIND: Record<ProductKind, { label: string; hint: string }> = {
  phone: { label: "Téléphone", hint: "Smartphone pour la conduite. Un numéro IMEI est enregistré à la remise." },
  equipment: { label: "Équipement", hint: "Casque, traceur, sac de livraison, accessoire… Suivi en stock." },
  document: { label: "Document ou démarche", hint: "Service administratif (permis, carte grise…). Pas de stock." },
  vehicle: { label: "Véhicule", hint: "Voiture, moto ou tricycle. 9 mois d’activité réelle exigés de l’acheteur." },
};

export const CATEGORY_KIND_LABEL: Record<CategoryKind, string> = {
  equipment: "Équipement du conducteur",
  phone: "Téléphones",
  accessories: "Accessoires",
  document: "Documents et démarches",
  vehicle: "Véhicules",
};

const CATEGORY_FOR_PRODUCT: Record<ProductKind, CategoryKind[]> = {
  phone: ["phone"],
  equipment: ["equipment", "accessories"],
  document: ["document"],
  vehicle: ["vehicle"],
};

/** Catégorie recommandée pour un type de produit (les autres restent possibles). */
export const categoryFits = (product: ProductKind, category: string) =>
  CATEGORY_FOR_PRODUCT[product].includes(category as CategoryKind);

export const PERIOD_LABEL: Record<PlanPeriod, { one: string; many: string }> = {
  week: { one: "semaine", many: "semaines" },
  month: { one: "mois", many: "mois" },
};

/** « 350 000 », « 350000,5 » → centimes ; null si invalide (une décimale au plus, jusqu'à 10 milliards de FC). */
export function parseFc(input: string): string | null {
  const value = input.replace(/[\s  ]/g, "").replace(",", ".");
  if (!/^\d{1,10}(\.\d)?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return (BigInt(whole) * 100n + BigInt((fraction + "0").slice(0, 2))).toString();
}

/** Centimes → valeur saisissable en FC (« 350000 » ou « 350000,5 »). */
export function minorToInput(minor?: string | null) {
  if (!minor) return "";
  const value = BigInt(minor);
  const whole = value / 100n;
  const tenth = (value % 100n) / 10n;
  return tenth ? `${whole},${tenth}` : `${whole}`;
}

const floorWallet = (amount: bigint) => (amount / 10n) * 10n;

export interface PriceInput {
  cost: string;
  expenses: string;
  margin: string;
  minimumMargin: string;
  deposit: string;
}

export interface PriceSummary {
  /** Champs saisis invalides (clé du champ → message). */
  errors: Partial<Record<keyof PriceInput, string>>;
  creditTotalMinor: bigint | null;
  cashTotalMinor: bigint | null;
  cashSavingMinor: bigint | null;
  /** Gain réel d'une vente comptant : prix comptant − coût − frais. */
  cashGainMinor: bigint | null;
  depositMinor: bigint | null;
  /** Montant à étaler sur les échéances : total crédit − acompte. */
  financedMinor: bigint | null;
  /** Problème bloquant que le serveur refusera, en langage simple. */
  blocking: string | null;
}

export function priceSummary(input: PriceInput): PriceSummary {
  const errors: PriceSummary["errors"] = {};
  const read = (key: keyof PriceInput, required: boolean) => {
    const raw = input[key].trim();
    if (!raw && !required) return 0n;
    const parsed = parseFc(raw);
    if (parsed === null) {
      errors[key] = raw ? "Montant invalide : chiffres et une décimale au plus." : "Obligatoire.";
      return null;
    }
    return BigInt(parsed);
  };
  const cost = read("cost", true);
  const expenses = read("expenses", false);
  const margin = read("margin", true);
  const minimumMargin = read("minimumMargin", false);
  const deposit = read("deposit", false);
  if (cost !== null && cost === 0n) errors.cost = "Le coût d’achat doit être supérieur à 0.";

  const empty: PriceSummary = {
    errors,
    creditTotalMinor: null,
    cashTotalMinor: null,
    cashSavingMinor: null,
    cashGainMinor: null,
    depositMinor: deposit,
    financedMinor: null,
    blocking: null,
  };
  if (cost === null || expenses === null || margin === null || errors.cost) return empty;

  const costs = cost + expenses;
  const total = costs + margin;
  const cash = floorWallet((total * 8000n) / 10000n);
  let blocking: string | null = null;
  if (minimumMargin !== null && cash < costs + minimumMargin) {
    blocking =
      "Le prix comptant (80 % du prix à crédit) ne couvre pas le coût, les frais et la marge minimale. Augmentez le gain souhaité ou baissez la marge minimale.";
  } else if (deposit !== null && deposit >= total) {
    blocking = "L’acompte doit être inférieur au prix à crédit.";
  }
  return {
    errors,
    creditTotalMinor: total,
    cashTotalMinor: cash,
    cashSavingMinor: total - cash,
    cashGainMinor: cash - costs,
    depositMinor: deposit,
    financedMinor: deposit !== null && deposit < total ? total - deposit : null,
    blocking,
  };
}

/** Échéances d'une formule, avec l'arrondi du serveur (la dernière absorbe le reste). */
export function planInstallments(financedMinor: bigint, count: number) {
  if (!Number.isInteger(count) || count < 1 || count > 120 || BigInt(count) > financedMinor / 10n) return null;
  const ordinary = (financedMinor / BigInt(count) / 10n) * 10n;
  return { ordinary, last: financedMinor - ordinary * BigInt(count - 1) };
}

/** Montant payé avant la remise du bien : l'acompte, ou à défaut la première échéance. */
export const beforeDelivery = (depositMinor: bigint, firstInstallmentMinor: bigint) =>
  depositMinor > 0n ? depositMinor : firstInstallmentMinor;

/** Code lisible et unique d'une formule (« 3-mois », « 12-semaines-2 »). */
export function planCode(count: number, period: PlanPeriod, taken: readonly string[]) {
  const base = `${Number.isInteger(count) && count > 0 ? count : 1}-${period === "week" ? "semaines" : "mois"}`;
  let code = base;
  for (let index = 2; taken.includes(code); index += 1) code = `${base}-${index}`;
  return code;
}

/** Code technique à partir d'un nom : minuscules sans accents, tirets. */
export function slugify(text: string, max = 80) {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "");
}

/** Prix d'un produit enregistré, à partir de ses conditions commerciales. */
export function savedPrices(commerce?: { acquisitionMinor: string; expensesMinor: string; marginMinor: string } | null) {
  if (!commerce) return null;
  const total = BigInt(commerce.acquisitionMinor) + BigInt(commerce.expensesMinor) + BigInt(commerce.marginMinor);
  return { creditTotalMinor: total, cashTotalMinor: floorWallet((total * 8000n) / 10000n) };
}
