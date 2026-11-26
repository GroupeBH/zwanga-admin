"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { AlertTriangle, ImageOff, Plus, Trash2 } from "lucide-react";

import {
  useAdminCommerceCategoriesQuery,
  useCommerceConfigurationQuery,
  useConfigureCommerceProductMutation,
  useCreateCommerceProductMutation,
  type CatalogueProduct,
  type CommerceTerms,
  type ProductInput,
} from "@/lib/features/assetCredits/commerceApi";
import { formatFc } from "@/lib/features/assetCredits/assetCreditModel";
import {
  PERIOD_LABEL,
  PRODUCT_KIND,
  beforeDelivery,
  categoryFits,
  minorToInput,
  parseFc,
  planCode,
  planInstallments,
  priceSummary,
  slugify,
  type PlanPeriod,
  type ProductKind,
} from "@/lib/features/assetCredits/cataloguePricing";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { confirmAction, notify } from "@/app/components/ui/Feedback";

import Dialog from "../../terrain-agents/Dialog";
import shared from "../../styles/page.module.css";
import styles from "./catalogue.module.css";

interface PlanDraft {
  id: string;
  period: PlanPeriod;
  count: number;
  /** Formule déjà enregistrée : son code est conservé pour les contrats existants. */
  saved: boolean;
}

const KINDS = Object.keys(PRODUCT_KIND) as ProductKind[];

export default function ProductEditor({ product, onClose }: { product: CatalogueProduct | null; onClose: () => void }) {
  const creating = !product;
  const config = useCommerceConfigurationQuery();
  const categories = useAdminCommerceCategoriesQuery();
  const [create] = useCreateCommerceProductMutation();
  const [configure] = useConfigureCommerceProductMutation();

  const [kind, setKind] = useState<ProductKind>((product?.kind as ProductKind) ?? "phone");
  const [name, setName] = useState(product?.name ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [brand, setBrand] = useState(product?.details.brand ?? "");
  const [model, setModel] = useState(product?.details.model ?? "");
  const [imageUrl, setImageUrl] = useState(product?.details.imageUrl ?? "");
  const [specifications, setSpecifications] = useState(product?.details.specifications ?? "");
  const [warranty, setWarranty] = useState(product?.details.warranty ?? "");
  const [categoryId, setCategoryId] = useState(product?.categoryId ?? "");

  const commerce = product?.commerce;
  const [cost, setCost] = useState(minorToInput(commerce?.acquisitionMinor));
  const [expenses, setExpenses] = useState(commerce ? minorToInput(commerce.expensesMinor) : "0");
  const [margin, setMargin] = useState(minorToInput(commerce?.marginMinor));
  const [minimumMargin, setMinimumMargin] = useState(commerce ? minorToInput(commerce.minimumMarginMinor) : "0");
  const [deposit, setDeposit] = useState(commerce ? minorToInput(commerce.depositMinor) : "0");
  const [plans, setPlans] = useState<PlanDraft[]>(
    commerce?.plans.map((plan) => ({ ...plan, saved: true })) ?? [{ id: "3-mois", period: "month", count: 3, saved: false }]
  );

  // Contrat et partenaires : seulement à la création.
  const [code, setCode] = useState("");
  const [codeTouched, setCodeTouched] = useState(false);
  const [supplier, setSupplier] = useState("");
  const [seller, setSeller] = useState("");
  const [creditor, setCreditor] = useState("");
  const [financingModel, setFinancingModel] = useState<ProductInput["financingModel"]>("ZWANGA_DIRECT");
  const [policyId, setPolicyId] = useState("");
  const [evidence, setEvidence] = useState("");
  const [days, setDays] = useState("1");

  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const lock = useRef(false);
  const creation = useRef<{ payload: string; mutationId: string; productId?: string } | null>(null);
  const configuration = useRef<{ payload: string; mutationId: string } | null>(null);

  const touch = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setDirty(true);
    setProblems([]);
  };
  const productCode = codeTouched ? code : slugify(name);
  const parties = config.currentData?.parties.filter((party) => party.enabled) ?? [];
  const policies = config.currentData?.policies ?? [];
  const rules = creating ? policies.find((policy) => policy.id === policyId)?.rules : product?.rules;
  const prices = priceSummary({ cost, expenses, margin, minimumMargin, deposit });
  const allCategories = categories.currentData?.items.filter((category) => category.enabled || category.id === categoryId) ?? [];
  const fitting = allCategories.filter((category) => categoryFits(kind, category.kind));
  const others = allCategories.filter((category) => !categoryFits(kind, category.kind));

  const planIssue = (plan: PlanDraft): string | null => {
    if (!Number.isInteger(plan.count) || plan.count < 1 || plan.count > 120) return "Entre 1 et 120 échéances.";
    if (rules?.maxInstallments && plan.count > rules.maxInstallments) return `Les conditions du contrat limitent à ${rules.maxInstallments} échéances.`;
    if (prices.financedMinor !== null && !planInstallments(prices.financedMinor, plan.count)) return "Trop d’échéances pour ce montant.";
    return null;
  };

  const collectProblems = () => {
    const list: string[] = [];
    if (name.trim().length < 3) list.push("Le nom du produit doit faire au moins 3 caractères.");
    if (description.trim().length < 3) list.push("Ajoutez une description (3 caractères minimum).");
    if (imageUrl.trim() && !/^https:\/\/\S+$/.test(imageUrl.trim())) list.push("La photo doit être une adresse qui commence par https://.");
    if (!categoryId) list.push("Choisissez une catégorie.");
    for (const message of Object.values(prices.errors)) if (message) list.push(`Prix : ${message}`);
    if (prices.blocking) list.push(prices.blocking);
    if (!plans.length) list.push("Ajoutez au moins une formule de paiement.");
    plans.forEach((plan, index) => {
      const issue = planIssue(plan);
      if (issue) list.push(`Formule ${index + 1} : ${issue}`);
    });
    if (new Set(plans.map((plan) => plan.id)).size !== plans.length) list.push("Deux formules ont le même code.");
    if (creating) {
      if (!/^[a-z0-9-]{3,80}$/.test(productCode)) list.push("Code produit invalide : 3 à 80 caractères, lettres minuscules, chiffres et tirets.");
      if (!supplier || !seller || !creditor) list.push("Choisissez le fournisseur, le vendeur et le financeur.");
      if (!policyId) list.push("Choisissez les conditions du contrat.");
      const delay = Number(days);
      if (!Number.isInteger(delay) || delay < 0 || delay > 365) list.push("Le délai de traitement doit être un nombre de jours entre 0 et 365.");
    }
    return list;
  };

  const requestClose = async () => {
    if (busy) return;
    if (dirty && !(await confirmAction({ title: "Abandonner la saisie ?", message: "Les informations saisies ne seront pas enregistrées.", confirmLabel: "Abandonner", tone: "danger" }))) return;
    onClose();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (lock.current) return;
    const list = collectProblems();
    setProblems(list);
    if (list.length) return;
    if (product?.enabled) {
      const confirmed = await confirmAction({
        title: "Enregistrer et masquer le produit ?",
        message: `« ${product.name} » est proposé dans l’application. L’enregistrer le masque jusqu’à ce qu’il soit de nouveau vérifié et proposé. Les contrats déjà signés ne changent pas.`,
        confirmLabel: "Enregistrer",
        tone: "default",
      });
      if (!confirmed) return;
    }
    lock.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const terms: CommerceTerms = {
        version: "commerce-v1",
        acquisitionMinor: parseFc(cost)!,
        expensesMinor: parseFc(expenses || "0")!,
        marginMinor: parseFc(margin)!,
        minimumMarginMinor: parseFc(minimumMargin || "0")!,
        depositMinor: parseFc(deposit || "0")!,
        plans: plans.map(({ id, period, count }) => ({ id, period, count })),
      };
      const metadata = {
        name: name.trim(),
        description: description.trim(),
        brand: brand.trim() || undefined,
        model: model.trim() || undefined,
        imageUrl: imageUrl.trim() || undefined,
        specifications: specifications.trim() || undefined,
        warranty: warranty.trim() || undefined,
      };
      let productId = product?.id;
      if (!productId) {
        const input: Omit<ProductInput, "mutationId"> = {
          kind,
          code: productCode,
          ...metadata,
          supplierId: supplier,
          sellerId: seller,
          creditorId: creditor,
          policyId,
          financingModel,
          currency: "CDF",
          priceMinor: prices.creditTotalMinor!.toString(),
          feeMinor: "0",
          vehicleTypes: [],
          requiredEvidence: evidence.split(",").map((item) => item.trim()).filter(Boolean),
          processingDays: Number(days),
        };
        // Même identifiant tant que le contenu ne change pas : un renvoi ne crée pas un doublon.
        const payload = JSON.stringify(input);
        if (!creation.current?.productId && creation.current?.payload !== payload) {
          creation.current = { payload, mutationId: crypto.randomUUID() };
        }
        productId = creation.current!.productId;
        if (!productId) {
          const result = await create({ ...input, mutationId: creation.current!.mutationId }).unwrap();
          creation.current!.productId = result.id;
          productId = result.id;
        }
      }
      const body = { id: productId, revision: product?.revision ?? 1, categoryId, commerce: terms, metadata };
      const payload = JSON.stringify(body);
      if (configuration.current?.payload !== payload) configuration.current = { payload, mutationId: crypto.randomUUID() };
      await configure({ ...body, mutationId: configuration.current.mutationId }).unwrap();
      notify(
        creating
          ? "Produit créé. Il reste masqué : vérifiez-le puis proposez-le dans l’application."
          : "Modifications enregistrées. Le produit est masqué jusqu’à sa prochaine vérification.",
        "success"
      );
      onClose();
    } catch (error) {
      setFailure(
        getApiErrorMessage(
          error,
          "Enregistrement non confirmé. Réessayez : la même opération sera vérifiée, sans créer de doublon."
        )
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const updatePlan = (index: number, change: Partial<PlanDraft>) => {
    setDirty(true);
    setProblems([]);
    setPlans((current) =>
      current.map((plan, position) => {
        if (position !== index) return plan;
        const next = { ...plan, ...change };
        // Le code d'une nouvelle formule suit sa durée ; celui d'une formule enregistrée ne change pas.
        if (!plan.saved) {
          next.id = planCode(next.count, next.period, current.filter((_, other) => other !== index).map((item) => item.id));
        }
        return next;
      })
    );
  };

  return (
    <Dialog
      title={creating ? "Nouveau produit" : `Modifier « ${product.name} »`}
      description={
        creating
          ? "Le produit sera créé masqué. Vous le proposerez dans l’application après vérification."
          : "Toute modification masque le produit jusqu’à sa prochaine vérification. Les contrats déjà signés ne changent pas."
      }
      busy={busy}
      onClose={() => void requestClose()}
    >
      <form className={styles.editor} onSubmit={submit} noValidate>
        <Step number={1} title="Le produit">
          {creating ? (
            <div className={styles.kinds} role="radiogroup" aria-label="Type de produit">
              {KINDS.map((item) => (
                <label key={item} className={styles.kind}>
                  <input type="radio" name="kind" checked={kind === item} onChange={() => touch(setKind)(item)} />
                  <span>
                    <strong>{PRODUCT_KIND[item].label}</strong>
                    <small>{PRODUCT_KIND[item].hint}</small>
                  </span>
                </label>
              ))}
            </div>
          ) : (
            <p className={styles.fixed}>
              Type : <strong>{PRODUCT_KIND[kind]?.label ?? kind}</strong>
              {product?.code ? <> · code {product.code}</> : null}
            </p>
          )}
          <Field label="Nom affiché aux conducteurs" required>
            <input value={name} onChange={(event) => touch(setName)(event.target.value)} maxLength={160} placeholder="Ex. : Samsung Galaxy A15 128 Go" />
          </Field>
          <Field label="Description" required hint="Ce que l’acheteur reçoit, en quelques phrases.">
            <textarea value={description} onChange={(event) => touch(setDescription)(event.target.value)} maxLength={4000} rows={3} />
          </Field>
          <div className={styles.two}>
            <Field label="Marque">
              <input value={brand} onChange={(event) => touch(setBrand)(event.target.value)} maxLength={100} />
            </Field>
            <Field label="Modèle">
              <input value={model} onChange={(event) => touch(setModel)(event.target.value)} maxLength={100} />
            </Field>
          </div>
          <div className={styles.photoRow}>
            <Field label="Photo (adresse https://)" hint="Image publique, visible dans l’application.">
              <input value={imageUrl} onChange={(event) => touch(setImageUrl)(event.target.value)} inputMode="url" placeholder="https://…" />
            </Field>
            <PhotoPreview url={imageUrl} />
          </div>
          <div className={styles.two}>
            <Field label="Caractéristiques">
              <textarea value={specifications} onChange={(event) => touch(setSpecifications)(event.target.value)} maxLength={2000} rows={3} />
            </Field>
            <Field label="Garantie">
              <textarea value={warranty} onChange={(event) => touch(setWarranty)(event.target.value)} maxLength={2000} rows={3} placeholder="Ex. : 6 mois, retour en agence" />
            </Field>
          </div>
          <Field label="Catégorie dans l’application" required>
            <select value={categoryId} onChange={(event) => touch(setCategoryId)(event.target.value)}>
              <option value="">Choisir une catégorie</option>
              {fitting.length ? (
                <optgroup label={`Conseillées pour : ${PRODUCT_KIND[kind]?.label ?? kind}`}>
                  {fitting.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </optgroup>
              ) : null}
              {others.length ? (
                <optgroup label="Autres catégories">
                  {others.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </optgroup>
              ) : null}
            </select>
          </Field>
        </Step>

        <Step number={2} title="Prix de vente" intro="Le prix à crédit couvre le coût, les frais et votre gain. Le prix comptant est toujours 20 % moins cher.">
          <div className={styles.two}>
            <Field label="Coût d’achat (FC)" required error={prices.errors.cost}>
              <input value={cost} onChange={(event) => touch(setCost)(event.target.value)} inputMode="decimal" placeholder="Ex. : 300 000" />
            </Field>
            <Field label="Frais (FC)" hint="Transport, préparation, démarches…" error={prices.errors.expenses}>
              <input value={expenses} onChange={(event) => touch(setExpenses)(event.target.value)} inputMode="decimal" />
            </Field>
            <Field label="Gain souhaité (FC)" required error={prices.errors.margin}>
              <input value={margin} onChange={(event) => touch(setMargin)(event.target.value)} inputMode="decimal" placeholder="Ex. : 100 000" />
            </Field>
            <Field label="Gain minimum sur une vente comptant (FC)" hint="Le serveur refuse un prix comptant qui rapporte moins." error={prices.errors.minimumMargin}>
              <input value={minimumMargin} onChange={(event) => touch(setMinimumMargin)(event.target.value)} inputMode="decimal" />
            </Field>
          </div>
          <div className={styles.priceBoard} aria-live="polite">
            <PriceTile label="Prix à crédit" value={prices.creditTotalMinor} strong />
            <PriceTile label="Prix comptant (−20 %)" value={prices.cashTotalMinor} />
            <PriceTile label="Gain sur une vente comptant" value={prices.cashGainMinor} tone={prices.blocking && prices.cashGainMinor !== null ? "danger" : undefined} />
            <PriceTile label="Gain sur une vente à crédit" value={prices.creditTotalMinor !== null ? BigInt(parseFc(margin) ?? "0") : null} />
          </div>
          {prices.blocking ? (
            <p role="alert" className={styles.blocking}>
              <AlertTriangle size={16} aria-hidden="true" /> {prices.blocking}
            </p>
          ) : null}
        </Step>

        <Step number={3} title="Paiement à crédit" intro="L’acheteur choisit une formule dans l’application. Le bien est remis après le premier paiement.">
          <Field
            label="Acompte (FC)"
            hint={
              rules?.minDepositBps && prices.creditTotalMinor !== null
                ? `Les conditions du contrat demandent au moins ${rules.minDepositBps / 100} % (${formatFc(((prices.creditTotalMinor * BigInt(rules.minDepositBps)) / 10000n).toString())}). 0 = la première échéance est payée avant la remise.`
                : "0 = pas d’acompte : la première échéance est payée avant la remise."
            }
            error={prices.errors.deposit}
          >
            <input value={deposit} onChange={(event) => touch(setDeposit)(event.target.value)} inputMode="decimal" />
          </Field>
          <div className={styles.plans}>
            {plans.map((plan, index) => {
              const issue = planIssue(plan);
              const split = prices.financedMinor !== null ? planInstallments(prices.financedMinor, plan.count) : null;
              const unit = PERIOD_LABEL[plan.period];
              return (
                <div key={index} className={`${styles.plan} ${issue ? styles.planInvalid : ""}`}>
                  <div className={styles.planInputs}>
                    <label>
                      <span>Nombre d’échéances</span>
                      <input
                        type="number"
                        min={1}
                        max={rules?.maxInstallments ?? 120}
                        value={Number.isFinite(plan.count) ? plan.count : ""}
                        onChange={(event) => updatePlan(index, { count: Number(event.target.value) })}
                      />
                    </label>
                    <label>
                      <span>Une échéance par</span>
                      <select value={plan.period} onChange={(event) => updatePlan(index, { period: event.target.value as PlanPeriod })}>
                        <option value="month">Mois</option>
                        <option value="week">Semaine</option>
                      </select>
                    </label>
                    <button
                      type="button"
                      className={styles.iconAction}
                      aria-label={`Retirer la formule ${index + 1}`}
                      disabled={plans.length === 1}
                      onClick={() => {
                        setDirty(true);
                        setPlans((current) => current.filter((_, position) => position !== index));
                      }}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                  <p className={styles.planPreview}>
                    {issue ? (
                      <span className={styles.planError}>{issue}</span>
                    ) : split && prices.depositMinor !== null ? (
                      <>
                        <strong>
                          {plan.count} × {formatFc(split.ordinary.toString())}
                        </strong>{" "}
                        par {unit.one}
                        {split.last !== split.ordinary ? ` (dernière : ${formatFc(split.last.toString())})` : ""} · à payer avant la remise :{" "}
                        {formatFc(beforeDelivery(prices.depositMinor, split.ordinary).toString())}
                      </>
                    ) : (
                      "Renseignez les prix pour voir le montant des échéances."
                    )}
                  </p>
                  <small className={styles.planCode}>
                    {plan.saved ? "Formule enregistrée" : "Nouvelle formule"} · code {plan.id}
                  </small>
                </div>
              );
            })}
          </div>
          <button
            type="button"
            className={shared.secondaryButton}
            disabled={plans.length >= 12}
            onClick={() => {
              setDirty(true);
              setPlans((current) => [...current, { id: planCode(6, "week", current.map((plan) => plan.id)), period: "week", count: 6, saved: false }]);
            }}
          >
            <Plus size={16} aria-hidden="true" />
            Ajouter une formule {plans.length >= 12 ? "(12 au maximum)" : ""}
          </button>
          <p className={styles.note}>
            Un acheteur qui solde tout son crédit en avance obtient automatiquement 10 % de remise sur le reste à payer (pas sur un achat comptant).
          </p>
        </Step>

        {creating ? (
          <Step number={4} title="Contrat et partenaires" intro="Qui fournit le bien, qui le vend, qui le finance et sous quelles conditions.">
            <div className={styles.three}>
              <PartySelect label="Fournisseur" value={supplier} onChange={touch(setSupplier)} options={parties.filter((party) => party.supplier)} />
              <PartySelect label="Vendeur" value={seller} onChange={touch(setSeller)} options={parties} />
              <PartySelect label="Financeur" value={creditor} onChange={touch(setCreditor)} options={parties.filter((party) => party.funder)} />
            </div>
            <fieldset className={styles.choice}>
              <legend>Qui porte le crédit ?</legend>
              <label>
                <input type="radio" checked={financingModel === "ZWANGA_DIRECT"} onChange={() => touch(setFinancingModel)("ZWANGA_DIRECT")} />
                <span><strong>Zwanga</strong><small>Zwanga avance le prix et encaisse les remboursements.</small></span>
              </label>
              <label>
                <input type="radio" checked={financingModel === "PARTNER_DIRECT"} onChange={() => touch(setFinancingModel)("PARTNER_DIRECT")} />
                <span><strong>Un partenaire habilité</strong><small>Le financeur choisi ci-dessus porte le crédit.</small></span>
              </label>
            </fieldset>
            <Field label="Conditions du contrat" required hint="Politique validée : acompte minimum et nombre maximum d’échéances.">
              <select value={policyId} onChange={(event) => touch(setPolicyId)(event.target.value)}>
                <option value="">Choisir des conditions validées</option>
                {policies.map((policy) => (
                  <option key={policy.id} value={policy.id}>
                    {policy.version} · acompte minimum {policy.rules.minDepositBps / 100} % · {policy.rules.maxInstallments} échéances au plus
                  </option>
                ))}
              </select>
            </Field>
            <div className={styles.two}>
              <Field label="Pièces demandées à l’acheteur" hint="Codes séparés par une virgule, ex. : piece-identite, garantie">
                <input value={evidence} onChange={(event) => touch(setEvidence)(event.target.value)} />
              </Field>
              <Field label="Délai de traitement (jours)">
                <input type="number" min={0} max={365} value={days} onChange={(event) => touch(setDays)(event.target.value)} />
              </Field>
            </div>
            <Field label="Code produit" hint="Identifiant unique, rempli à partir du nom. Il ne pourra plus être changé.">
              <input
                value={productCode}
                onChange={(event) => {
                  setCodeTouched(true);
                  touch(setCode)(event.target.value);
                }}
                maxLength={80}
              />
            </Field>
            {!parties.length && !config.isFetching ? (
              <p role="alert" className={styles.blocking}>
                <AlertTriangle size={16} aria-hidden="true" /> Aucun partenaire habilité : un super administrateur doit d’abord en configurer un.
              </p>
            ) : null}
          </Step>
        ) : null}

        {problems.length ? (
          <div role="alert" className={styles.problems}>
            <strong>À corriger avant d’enregistrer :</strong>
            <ul>{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>
          </div>
        ) : null}
        {failure ? <p role="alert" className={styles.blocking}>{failure}</p> : null}

        <div className={styles.footer}>
          <button type="button" className={shared.secondaryButton} onClick={() => void requestClose()} disabled={busy}>
            Annuler
          </button>
          <button type="submit" className={shared.primaryButton} disabled={busy}>
            {busy ? "Enregistrement…" : creating ? "Créer le produit (masqué)" : "Enregistrer les modifications"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function Step({ number, title, intro, children }: { number: number; title: string; intro?: string; children: ReactNode }) {
  return (
    <section className={styles.step} aria-labelledby={`product-step-${number}`}>
      <header>
        <span className={styles.stepNumber} aria-hidden="true">{number}</span>
        <div>
          <h4 id={`product-step-${number}`}>{title}</h4>
          {intro ? <p>{intro}</p> : null}
        </div>
      </header>
      {children}
    </section>
  );
}

function Field({ label, hint, error, required, children }: { label: string; hint?: string; error?: string; required?: boolean; children: ReactNode }) {
  return (
    <label className={`${styles.field} ${error ? styles.fieldInvalid : ""}`}>
      <span>
        {label}
        {required ? <em aria-hidden="true"> *</em> : null}
      </span>
      {children}
      {error ? <small className={styles.fieldError}>{error}</small> : hint ? <small>{hint}</small> : null}
    </label>
  );
}

function PriceTile({ label, value, strong, tone }: { label: string; value: bigint | null; strong?: boolean; tone?: "danger" }) {
  return (
    <div className={`${styles.priceTile} ${strong ? styles.priceTileMain : ""} ${tone === "danger" ? styles.priceTileDanger : ""}`}>
      <span>{label}</span>
      <strong>{value === null ? "—" : formatFc(value.toString())}</strong>
    </div>
  );
}

function PhotoPreview({ url }: { url: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const valid = /^https:\/\/\S+$/.test(url.trim());
  return (
    <div className={styles.photo} aria-label="Aperçu de la photo">
      {valid && broken !== url ? (
        // Photo hébergée chez un tiers : affichage direct, sans optimisation Next.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url.trim()} alt="" onError={() => setBroken(url)} />
      ) : (
        <span>
          <ImageOff size={20} aria-hidden="true" />
          {valid ? "Image introuvable" : "Aperçu"}
        </span>
      )}
    </div>
  );
}

function PartySelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { organizationId: string; legalName: string }[];
}) {
  return (
    <Field label={label} required>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Choisir</option>
        {options.map((party) => (
          <option key={party.organizationId} value={party.organizationId}>{party.legalName}</option>
        ))}
      </select>
    </Field>
  );
}
