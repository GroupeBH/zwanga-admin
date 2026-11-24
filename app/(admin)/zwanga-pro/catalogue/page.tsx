"use client";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import {
  useCommerceConfigurationQuery,
  useAdminCommerceCategoriesQuery,
  useAdminCommerceProductsQuery,
  useCreateCommerceProductMutation,
  useConfigureCommerceProductMutation,
  useEnableCommerceProductMutation,
  useSaveCommerceCategoryMutation,
  type CommerceTerms,
  type ProductInput,
  type CatalogueProduct,
} from "@/lib/features/assetCredits/commerceApi";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import shared from "../../styles/page.module.css";
import styles from "../../asset-credits/asset-credits.module.css";

function minor(value: string) {
  if (!/^\d{1,10}(?:[.,]\d)?$/.test(value.trim()))
    throw Error("Montant en FC invalide (une décimale maximum).");
  const [whole, fraction = ""] = value.trim().replace(",", ".").split(".");
  return (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))).toString();
}
const fc = (value: string) => Number(value) / 100;
export default function CommerceCatalogueAdmin() {
  const config = useCommerceConfigurationQuery(),
    categories = useAdminCommerceCategoriesQuery(),
    [after, setAfter] = useState<string>();
  const products = useAdminCommerceProductsQuery(after);
  const [create] = useCreateCommerceProductMutation(),
    [configure] = useConfigureCommerceProductMutation(),
    [enable] = useEnableCommerceProductMutation(),
    [saveCategory] = useSaveCommerceCategoryMutation();
  const [selected, setSelected] = useState<CatalogueProduct>(),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [formKey, setFormKey] = useState(0);
  const [plans, setPlans] = useState<CommerceTerms["plans"]>([
    { id: "three-months", period: "month", count: 3 },
  ]);
  const [cost, setCost] = useState(""),
    [expenses, setExpenses] = useState("0"),
    [margin, setMargin] = useState("");
  const lock = useRef(false),
    creation = useRef<{
      payload: string;
      mutationId: string;
      productId?: string;
    } | null>(null),
    configuration = useRef<{ payload: string; mutationId: string } | null>(
      null,
    );
  let total = 0,
    cash = 0;
  try {
    const amount =
      BigInt(minor(cost || "0")) +
      BigInt(minor(expenses || "0")) +
      BigInt(minor(margin || "0"));
    total = Number(amount) / 100;
    cash = Number(((amount * 8000n) / 10000n / 10n) * 10n) / 100;
  } catch {
    /* Incomplete input; authoritative validation runs before save. */
  }
  const edit = (p?: CatalogueProduct) => {
    setSelected(p);
    setFormKey((k) => k + 1);
    setCost(p?.commerce ? String(fc(p.commerce.acquisitionMinor)) : "");
    setExpenses(p?.commerce ? String(fc(p.commerce.expensesMinor)) : "0");
    setMargin(p?.commerce ? String(fc(p.commerce.marginMinor)) : "");
    setPlans(
      p?.commerce?.plans ?? [{ id: "three-months", period: "month", count: 3 }],
    );
    setMessage("");
    creation.current = null;
    configuration.current = null;
  };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      const form = new FormData(e.currentTarget),
        get = (name: string) => String(form.get(name) ?? "").trim();
      const terms: CommerceTerms = {
        version: "commerce-v1",
        acquisitionMinor: minor(cost),
        expensesMinor: minor(expenses),
        marginMinor: minor(margin),
        minimumMarginMinor: minor(get("minimumMargin")),
        depositMinor: minor(get("deposit")),
        plans,
      };
      let productId = selected?.id;
      if (!productId) {
        const input: Omit<ProductInput, "mutationId"> = {
          kind: get("kind") as ProductInput["kind"],
          code: get("code"),
          name: get("name"),
          description: get("description"),
          supplierId: get("supplier"),
          sellerId: get("seller"),
          creditorId: get("creditor"),
          policyId: get("policy"),
          financingModel: get("model") as ProductInput["financingModel"],
          currency: "CDF",
          priceMinor: (
            BigInt(terms.acquisitionMinor) +
            BigInt(terms.expensesMinor) +
            BigInt(terms.marginMinor)
          ).toString(),
          feeMinor: "0",
          vehicleTypes: [],
          requiredEvidence: get("evidence")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          processingDays: Number(get("days")),
          brand: get("brand") || undefined,
          model: get("deviceModel") || undefined,
          imageUrl: get("image") || undefined,
          specifications: get("specifications") || undefined,
          warranty: get("warranty") || undefined,
        };
        const payload = JSON.stringify(input);
        if (
          !creation.current?.productId &&
          creation.current?.payload !== payload
        )
          creation.current = { payload, mutationId: crypto.randomUUID() };
        productId = creation.current.productId;
        if (!productId) {
          const result = await create({
            ...input,
            mutationId: creation.current.mutationId,
          }).unwrap();
          creation.current.productId = result.id;
          productId = result.id;
        }
      }
      const body = {
        id: productId,
        revision: selected?.revision ?? 1,
        categoryId: get("category"),
        commerce: terms,
        metadata: {
          name: get("name"),
          description: get("description"),
          brand: get("brand") || undefined,
          model: get("deviceModel") || undefined,
          imageUrl: get("image") || undefined,
          specifications: get("specifications") || undefined,
          warranty: get("warranty") || undefined,
        },
      };
      const payload = JSON.stringify(body);
      if (configuration.current?.payload !== payload)
        configuration.current = { payload, mutationId: crypto.randomUUID() };
      const saved = await configure({
        ...body,
        mutationId: configuration.current.mutationId,
      }).unwrap();
      if (selected)
        setSelected({ ...selected, revision: saved.revision, commerce: terms });
      else {
        creation.current = null;
        setFormKey((k) => k + 1);
      }
      setMessage(
        "Offre enregistrée et désactivée pour contrôle. Les contrats existants sont inchangés. Activez-la après validation.",
      );
      void products.refetch();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : getApiErrorMessage(
              error,
              "Impossible d’enregistrer. Vérifiez les droits et les montants.",
            ),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return (
    <div className={shared.page}>
      <header className={shared.sectionHeader}>
        <div>
          <h1>Catalogue et tarifs</h1>
          <p>
            Prix comptant, formules à crédit et conditions visibles avant
            accord.
          </p>
        </div>
        <Link href="/zwanga-pro">Dossiers et contrats →</Link>
      </header>
      {(config.isError || products.isError || categories.isError) && (
        <p role="alert" className={styles.error}>
          Configuration indisponible ou habilitation insuffisante. Vérifiez le
          module et vos droits.
        </p>
      )}
      <section className={shared.section}>
        <h2>Produits</h2>
        <button
          type="button"
          className={shared.secondaryButton}
          disabled={busy}
          onClick={() => edit()}
        >
          Nouveau produit
        </button>
        {products.currentData?.items.map((p) => (
          <div key={p.id} className={styles.headerActions}>
            <strong>{p.name}</strong>
            <span>{p.enabled ? "Publié" : "Désactivé"}</span>
            <button type="button" disabled={busy} onClick={() => edit(p)}>
              Tarifs et formules
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (lock.current) return;
                lock.current = true;
                setBusy(true);
                try {
                  await enable({ id: p.id, enabled: !p.enabled }).unwrap();
                  setMessage(
                    p.enabled
                      ? "Produit retiré du catalogue."
                      : "Produit publié.",
                  );
                } catch (e) {
                  setMessage(getApiErrorMessage(e, "Activation refusée."));
                } finally {
                  lock.current = false;
                  setBusy(false);
                }
              }}
            >
              {p.enabled ? "Désactiver" : "Activer après contrôle"}
            </button>
          </div>
        ))}
        {products.currentData?.nextCursor && (
          <button
            onClick={() =>
              setAfter(products.currentData?.nextCursor ?? undefined)
            }
          >
            Suivants
          </button>
        )}
        {after && (
          <button onClick={() => setAfter(undefined)}>Première page</button>
        )}
      </section>
      <section className={shared.section}>
        <h2>{selected ? selected.name : "Créer une offre"}</h2>
        <form key={formKey} className={styles.form} onSubmit={submit}>
          <fieldset disabled={busy} className={styles.fieldset}>
            {selected && (
              <>
                <label className={styles.field}>
                  Nom
                  <input
                    name="name"
                    defaultValue={selected.name}
                    required
                    minLength={3}
                    maxLength={160}
                  />
                </label>
                <label className={styles.field}>
                  Description
                  <textarea
                    name="description"
                    defaultValue={selected.description}
                    required
                    minLength={3}
                    maxLength={4000}
                  />
                </label>
                <label className={styles.field}>
                  Marque
                  <input
                    name="brand"
                    defaultValue={selected.details.brand}
                    maxLength={100}
                  />
                </label>
                <label className={styles.field}>
                  Modèle
                  <input
                    name="deviceModel"
                    defaultValue={selected.details.model}
                    maxLength={100}
                  />
                </label>
                <label className={styles.field}>
                  Photo HTTPS
                  <input
                    name="image"
                    defaultValue={selected.details.imageUrl}
                    type="url"
                    pattern="https://.*"
                  />
                </label>
                <label className={styles.field}>
                  Caractéristiques
                  <textarea
                    name="specifications"
                    defaultValue={selected.details.specifications}
                    maxLength={2000}
                  />
                </label>
                <label className={styles.field}>
                  Garantie
                  <textarea
                    name="warranty"
                    defaultValue={selected.details.warranty}
                    maxLength={2000}
                  />
                </label>
              </>
            )}
            {!selected && (
              <>
                <div className={styles.grid}>
                  <label className={styles.field}>
                    Type
                    <select name="kind">
                      <option value="phone">Téléphone</option>
                      <option value="equipment">Équipement / accessoire</option>
                      <option value="document">Document</option>
                      <option value="vehicle">
                        Véhicule (activité réelle de 9 mois exigée)
                      </option>
                    </select>
                  </label>
                  <label className={styles.field}>
                    Code unique
                    <input name="code" pattern="[a-z0-9-]{3,80}" required />
                  </label>
                </div>
                <label className={styles.field}>
                  Nom du produit
                  <input name="name" required minLength={3} maxLength={160} />
                </label>
                <label className={styles.field}>
                  Description
                  <textarea
                    name="description"
                    required
                    minLength={3}
                    maxLength={4000}
                  />
                </label>
                <div className={styles.grid}>
                  <label className={styles.field}>
                    Marque
                    <input name="brand" maxLength={100} />
                  </label>
                  <label className={styles.field}>
                    Modèle
                    <input name="deviceModel" maxLength={100} />
                  </label>
                </div>
                <label className={styles.field}>
                  Photo publique HTTPS
                  <input name="image" type="url" pattern="https://.*" />
                </label>
                <label className={styles.field}>
                  Caractéristiques
                  <textarea name="specifications" maxLength={2000} />
                </label>
                <label className={styles.field}>
                  Garantie
                  <textarea name="warranty" maxLength={2000} />
                </label>
                <div className={styles.grid}>
                  {[
                    ["supplier", "Fournisseur"],
                    ["seller", "Vendeur"],
                    ["creditor", "Financeur"],
                  ].map(([name, label]) => (
                    <label key={name} className={styles.field}>
                      {label}
                      <select name={name} required>
                        <option value="">Choisir</option>
                        {config.currentData?.parties
                          .filter(
                            (p) =>
                              p.enabled &&
                              (name !== "supplier" || p.supplier) &&
                              (name !== "creditor" || p.funder),
                          )
                          .map((p) => (
                            <option
                              key={p.organizationId}
                              value={p.organizationId}
                            >
                              {p.legalName}
                            </option>
                          ))}
                      </select>
                    </label>
                  ))}
                </div>
                <label className={styles.field}>
                  Modèle de financement
                  <select name="model">
                    <option value="ZWANGA_DIRECT">Zwanga</option>
                    <option value="PARTNER_DIRECT">Partenaire habilité</option>
                  </select>
                </label>
                <label className={styles.field}>
                  Conditions contractuelles
                  <select name="policy" required>
                    <option value="">Choisir une politique validée</option>
                    {config.currentData?.policies.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.version} · acompte minimum{" "}
                        {p.rules.minDepositBps / 100} % ·{" "}
                        {p.rules.maxInstallments} échéances max
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.field}>
                  Pièces et garanties (codes séparés par virgule)
                  <input
                    name="evidence"
                    placeholder="piece-identite, garantie"
                  />
                </label>
                <label className={styles.field}>
                  Délai indicatif en jours
                  <input
                    name="days"
                    type="number"
                    defaultValue={1}
                    min={0}
                    max={365}
                    required
                  />
                </label>
              </>
            )}
            <label className={styles.field}>
              Catégorie
              <select
                name="category"
                defaultValue={selected?.categoryId ?? ""}
                required
              >
                <option value="">Choisir</option>
                {categories.currentData?.items
                  .filter((c) => c.enabled)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </label>
            <div className={styles.grid}>
              <label className={styles.field}>
                Coût d’acquisition en FC
                <input
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  inputMode="decimal"
                  required
                />
              </label>
              <label className={styles.field}>
                Frais en FC
                <input
                  value={expenses}
                  onChange={(e) => setExpenses(e.target.value)}
                  inputMode="decimal"
                  required
                />
              </label>
              <label className={styles.field}>
                Gain souhaité en FC
                <input
                  value={margin}
                  onChange={(e) => setMargin(e.target.value)}
                  inputMode="decimal"
                  required
                />
              </label>
              <label className={styles.field}>
                Marge minimale comptant en FC
                <input
                  name="minimumMargin"
                  defaultValue={
                    selected?.commerce
                      ? fc(selected.commerce.minimumMarginMinor)
                      : 0
                  }
                  inputMode="decimal"
                  required
                />
              </label>
            </div>
            <p>
              Total crédit :{" "}
              <strong>
                {Number.isFinite(total) ? total.toLocaleString("fr-FR") : "—"}{" "}
                FC
              </strong>{" "}
              · Comptant (80 %) :{" "}
              <strong>{cash.toLocaleString("fr-FR")} FC</strong>. Le serveur
              contrôle le calcul et refuse une vente sous le seuil de marge.
            </p>
            <label className={styles.field}>
              Acompte en FC (0 = première échéance avant remise)
              <input
                name="deposit"
                defaultValue={
                  selected?.commerce ? fc(selected.commerce.depositMinor) : 0
                }
                inputMode="decimal"
                required
              />
            </label>
            <h3>Formules proposées</h3>
            {plans.map((plan, index) => (
              <div key={index} className={styles.headerActions}>
                <label>
                  Code{" "}
                  <input
                    aria-label={`Code formule ${index + 1}`}
                    value={plan.id}
                    pattern="[a-z0-9-]{1,40}"
                    required
                    onChange={(e) =>
                      setPlans(
                        plans.map((p, i) =>
                          i === index ? { ...p, id: e.target.value } : p,
                        ),
                      )
                    }
                  />
                </label>
                <label>
                  Nombre{" "}
                  <input
                    aria-label={`Nombre formule ${index + 1}`}
                    type="number"
                    min={1}
                    max={120}
                    value={plan.count}
                    onChange={(e) =>
                      setPlans(
                        plans.map((p, i) =>
                          i === index
                            ? { ...p, count: Number(e.target.value) }
                            : p,
                        ),
                      )
                    }
                  />
                </label>
                <select
                  aria-label={`Période formule ${index + 1}`}
                  value={plan.period}
                  onChange={(e) =>
                    setPlans(
                      plans.map((p, i) =>
                        i === index
                          ? { ...p, period: e.target.value as "week" | "month" }
                          : p,
                      ),
                    )
                  }
                >
                  <option value="week">Semaines</option>
                  <option value="month">Mois</option>
                </select>
                <button
                  type="button"
                  disabled={plans.length === 1}
                  onClick={() => setPlans(plans.filter((_, i) => i !== index))}
                >
                  Retirer
                </button>
              </div>
            ))}
            <button
              type="button"
              className={shared.secondaryButton}
              disabled={plans.length >= 12}
              onClick={() =>
                setPlans([
                  ...plans,
                  {
                    id: `formule-${plans.length + 1}`,
                    count: 4,
                    period: "week",
                  },
                ])
              }
            >
              Ajouter une formule
            </button>
            <p>
              Remise anticipée : 10 % du solde, non cumulable avec le comptant.
              Modifier les tarifs désactive le produit jusqu’au prochain
              contrôle.
            </p>
            <button className={shared.primaryButton} type="submit">
              {busy ? "Enregistrement…" : "Enregistrer pour contrôle"}
            </button>
          </fieldset>
        </form>
        <p role="status">{message}</p>
      </section>
      <section className={shared.section}>
        <h2>Catégories</h2>
        {categories.currentData?.items.map((category) => (
          <p key={category.id}>
            {category.name} · {category.enabled ? "Visible" : "Masquée"}{" "}
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (lock.current) return;
                lock.current = true;
                setBusy(true);
                try {
                  await saveCategory({
                    code: category.code,
                    name: category.name,
                    kind: category.kind,
                    enabled: !category.enabled,
                    mutationId: crypto.randomUUID(),
                  }).unwrap();
                  setMessage("Visibilité de la catégorie mise à jour.");
                } catch (e) {
                  setMessage(getApiErrorMessage(e, "Modification refusée."));
                } finally {
                  lock.current = false;
                  setBusy(false);
                }
              }}
            >
              {category.enabled ? "Masquer" : "Afficher"}
            </button>
          </p>
        ))}
        <form
          className={styles.form}
          onSubmit={async (e) => {
            e.preventDefault();
            if (lock.current) return;
            const f = new FormData(e.currentTarget);
            lock.current = true;
            setBusy(true);
            try {
              await saveCategory({
                mutationId: crypto.randomUUID(),
                code: String(f.get("code")),
                name: String(f.get("name")),
                kind: String(f.get("kind")),
                enabled: true,
              }).unwrap();
              setMessage("Catégorie enregistrée.");
            } catch (e) {
              setMessage(getApiErrorMessage(e, "Catégorie refusée."));
            } finally {
              lock.current = false;
              setBusy(false);
            }
          }}
        >
          <label className={styles.field}>
            Code (réutiliser pour renommer)
            <input name="code" required pattern="[a-z0-9-]{3,60}" />
          </label>
          <label className={styles.field}>
            Nom
            <input name="name" required minLength={2} maxLength={80} />
          </label>
          <label className={styles.field}>
            Famille
            <select name="kind">
              <option value="equipment">Conducteur / livreur</option>
              <option value="phone">Téléphone</option>
              <option value="accessories">Accessoires</option>
              <option value="document">Document</option>
              <option value="vehicle">Véhicule</option>
            </select>
          </label>
          <button disabled={busy} className={shared.secondaryButton}>
            Enregistrer la catégorie
          </button>
        </form>
      </section>
    </div>
  );
}
