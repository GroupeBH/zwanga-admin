"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { AlertTriangle, CarFront, FileText, Package, Pencil, Plus, Search, Smartphone, Store } from "lucide-react";

import {
  useAdminCommerceCategoriesQuery,
  useAdminCommerceProductsQuery,
  useEnableCommerceProductMutation,
  type CatalogueProduct,
} from "@/lib/features/assetCredits/commerceApi";
import { formatFc } from "@/lib/features/assetCredits/assetCreditModel";
import { PERIOD_LABEL, PRODUCT_KIND, savedPrices, type ProductKind } from "@/lib/features/assetCredits/cataloguePricing";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { useUrlState } from "@/lib/utils/useUrlState";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { Skeleton } from "@/app/components/ui/Skeleton";

import shared from "../../styles/page.module.css";
import styles from "./catalogue.module.css";
import CategoryManager from "./CategoryManager";
import ProductEditor from "./ProductEditor";

const KIND_ICON: Record<ProductKind, typeof Package> = {
  phone: Smartphone,
  equipment: Package,
  document: FileText,
  vehicle: CarFront,
};

type StatusFilter = "all" | "online" | "hidden";

/** Points à vérifier avant de proposer un produit dans l'application. */
function readinessWarnings(product: CatalogueProduct) {
  const warnings: string[] = [];
  if (!product.commerce) warnings.push("Les prix et les formules ne sont pas encore définis.");
  if (product.kind !== "document" && !product.availableStock) warnings.push("Aucune unité en stock : les commandes ne pourront pas être livrées.");
  if (!product.details.imageUrl) warnings.push("Pas de photo : le produit sera moins attractif.");
  if (!product.categoryId) warnings.push("Aucune catégorie : le produit sera difficile à trouver.");
  return warnings;
}

export default function CatalogueAndPricing() {
  const [rawTab, setTab] = useUrlState<string>("vue", "produits");
  const tab = rawTab === "categories" ? "categories" : "produits";
  const [after, setAfter] = useState<string>();
  const products = useAdminCommerceProductsQuery(after);
  const categories = useAdminCommerceCategoriesQuery();
  const [enable, enableState] = useEnableCommerceProductMutation();
  const [editing, setEditing] = useState<CatalogueProduct | null | false>(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [kind, setKind] = useState<ProductKind | "">("");
  const [category, setCategory] = useState("");
  const lock = useRef(false);

  const items = products.currentData?.items ?? [];
  const categoryName = new Map((categories.currentData?.items ?? []).map((item) => [item.id, item.name]));
  const productCounts = new Map<string, number>();
  for (const item of items) if (item.categoryId) productCounts.set(item.categoryId, (productCounts.get(item.categoryId) ?? 0) + 1);

  const needle = search.trim().toLowerCase();
  const visible = items.filter(
    (item) =>
      (status === "all" || (status === "online") === item.enabled) &&
      (!kind || item.kind === kind) &&
      (!category || item.categoryId === category) &&
      (!needle || [item.name, item.details.brand, item.details.model, item.code].some((value) => value?.toLowerCase().includes(needle)))
  );
  const online = items.filter((item) => item.enabled).length;
  const noStock = items.filter((item) => item.enabled && item.kind !== "document" && !item.availableStock).length;
  const paged = Boolean(after || products.currentData?.nextCursor);
  const filtered = Boolean(needle || status !== "all" || kind || category);

  const toggle = async (product: CatalogueProduct) => {
    if (lock.current) return;
    const warnings = product.enabled ? [] : readinessWarnings(product);
    const confirmed = await confirmAction(
      product.enabled
        ? {
            title: `Retirer « ${product.name} » de l’application ?`,
            message: "Les conducteurs ne pourront plus l’acheter. Les contrats déjà signés ne changent pas.",
            confirmLabel: "Retirer de l’application",
            tone: "danger",
          }
        : {
            title: `Proposer « ${product.name} » dans l’application ?`,
            message: (
              <>
                <p>Les conducteurs pourront l’acheter aux prix et formules affichés.</p>
                {warnings.length ? (
                  <ul className={styles.warnings}>
                    {warnings.map((warning) => <li key={warning}>{warning}</li>)}
                  </ul>
                ) : (
                  <p>Prix, photo, catégorie et stock sont renseignés.</p>
                )}
              </>
            ),
            confirmLabel: warnings.length ? "Proposer quand même" : "Proposer dans l’application",
            tone: "default",
          }
    );
    if (!confirmed) return;
    lock.current = true;
    try {
      await enable({ id: product.id, enabled: !product.enabled }).unwrap();
      notify(product.enabled ? "Produit retiré de l’application." : "Produit proposé dans l’application.", "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "Modification refusée : vérifiez vos droits."), "error");
    } finally {
      lock.current = false;
    }
  };

  const accessError = products.error ?? categories.error;

  return (
    <div className={shared.page}>
      <header className={styles.header}>
        <div>
          <h1>Catalogue et tarifs</h1>
          <p className={shared.mutedText}>
            Les biens que les conducteurs peuvent acheter dans l’application, comptant ou à crédit. Un produit créé ou modifié reste masqué tant que vous ne le proposez pas.
          </p>
        </div>
        <div className={styles.headerActions}>
          <Link href="/zwanga-services/credits" className={shared.secondaryButton}>Échéances et impayés</Link>
          <button type="button" className={shared.primaryButton} onClick={() => setEditing(null)}>
            <Plus size={16} aria-hidden="true" />
            Nouveau produit
          </button>
        </div>
      </header>

      {accessError ? (
        <p role="alert" className={styles.blocking}>
          <AlertTriangle size={16} aria-hidden="true" />
          {getApiErrorMessage(accessError, "Catalogue indisponible : une habilitation Zwanga Pro est nécessaire.")}
        </p>
      ) : null}

      <div className={styles.summary}>
        <div><span>Produits{paged ? " (cette page)" : ""}</span><strong>{items.length}</strong></div>
        <div><span>Dans l’application</span><strong>{online}</strong></div>
        <div><span>Masqués, à vérifier</span><strong>{items.length - online}</strong></div>
        <div className={noStock ? styles.summaryWarning : undefined}><span>En vente sans stock</span><strong>{noStock}</strong></div>
      </div>

      <div className={shared.subTabs} role="tablist" aria-label="Catalogue">
        <button type="button" role="tab" aria-selected={tab === "produits"} className={tab === "produits" ? shared.subTabActive : shared.subTab} onClick={() => setTab("produits")}>
          Produits
        </button>
        <button type="button" role="tab" aria-selected={tab === "categories"} className={tab === "categories" ? shared.subTabActive : shared.subTab} onClick={() => setTab("categories")}>
          Catégories
        </button>
      </div>

      {tab === "categories" ? (
        <CategoryManager productCounts={productCounts} />
      ) : (
        <section className={shared.section}>
          <div className={styles.filters}>
            <label className={styles.searchField}>
              <span className="sr-only">Rechercher un produit</span>
              <Search size={16} aria-hidden="true" />
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nom, marque, modèle…" />
            </label>
            <div className={styles.chips} role="group" aria-label="Filtrer par statut">
              {([
                ["all", "Tous"],
                ["online", "Dans l’application"],
                ["hidden", "Masqués"],
              ] as const).map(([value, label]) => (
                <button key={value} type="button" className={styles.chip} aria-pressed={status === value} onClick={() => setStatus(value)}>
                  {label}
                </button>
              ))}
            </div>
            <label className={styles.select}>
              <span>Type</span>
              <select value={kind} onChange={(event) => setKind(event.target.value as ProductKind | "")}>
                <option value="">Tous les types</option>
                {(Object.keys(PRODUCT_KIND) as ProductKind[]).map((item) => <option key={item} value={item}>{PRODUCT_KIND[item].label}</option>)}
              </select>
            </label>
            <label className={styles.select}>
              <span>Catégorie</span>
              <select value={category} onChange={(event) => setCategory(event.target.value)}>
                <option value="">Toutes</option>
                {(categories.currentData?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
          </div>
          {filtered && paged ? <p className={styles.note}>Les filtres portent sur la page affichée (25 produits au plus).</p> : null}

          {products.isLoading ? (
            <div className={styles.grid}>
              {[0, 1, 2].map((index) => <Skeleton key={index} height={320} radius="var(--radius-lg)" />)}
            </div>
          ) : !items.length ? (
            <div className={styles.emptyState}>
              <Store size={32} aria-hidden="true" />
              <strong>Le catalogue est vide</strong>
              <p>Créez un premier produit : il restera masqué jusqu’à ce que vous le proposiez.</p>
              <button type="button" className={shared.primaryButton} onClick={() => setEditing(null)}>
                <Plus size={16} aria-hidden="true" />
                Nouveau produit
              </button>
            </div>
          ) : !visible.length ? (
            <p className={styles.empty}>Aucun produit ne correspond à ces filtres.</p>
          ) : (
            <ul className={styles.grid} aria-busy={products.isFetching}>
              {visible.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  categoryName={product.categoryId ? categoryName.get(product.categoryId) : undefined}
                  busy={enableState.isLoading}
                  onEdit={() => setEditing(product)}
                  onToggle={() => void toggle(product)}
                />
              ))}
            </ul>
          )}

          {paged ? (
            <div className={shared.pagination}>
              <button type="button" className={shared.secondaryButton} disabled={!after || products.isFetching} onClick={() => setAfter(undefined)}>
                Première page
              </button>
              <button
                type="button"
                className={shared.secondaryButton}
                disabled={!products.currentData?.nextCursor || products.isFetching}
                onClick={() => setAfter(products.currentData?.nextCursor ?? undefined)}
              >
                Page suivante
              </button>
            </div>
          ) : null}
        </section>
      )}

      {editing !== false ? <ProductEditor key={editing?.id ?? "new"} product={editing} onClose={() => setEditing(false)} /> : null}
    </div>
  );
}

function ProductCard({
  product,
  categoryName,
  busy,
  onEdit,
  onToggle,
}: {
  product: CatalogueProduct;
  categoryName?: string;
  busy: boolean;
  onEdit: () => void;
  onToggle: () => void;
}) {
  const [broken, setBroken] = useState(false);
  const productKind = PRODUCT_KIND[product.kind as ProductKind];
  const Icon = KIND_ICON[product.kind as ProductKind] ?? Package;
  const prices = savedPrices(product.commerce);
  const stockless = product.kind !== "document" && !product.availableStock;
  return (
    <li className={styles.card}>
      <div className={styles.media}>
        {product.details.imageUrl && !broken ? (
          // Photo hébergée chez un tiers : affichage direct, sans optimisation Next.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.details.imageUrl} alt="" onError={() => setBroken(true)} />
        ) : (
          <Icon size={36} aria-hidden="true" />
        )}
        <span className={`${shared.badge} ${product.enabled ? shared.badgeSuccess : shared.badgeWarning} ${styles.status}`}>
          {product.enabled ? "Dans l’application" : "Masqué"}
        </span>
      </div>
      <div className={styles.cardBody}>
        <div>
          <h3>{product.name}</h3>
          <p className={styles.muted}>
            {[product.details.brand, product.details.model].filter(Boolean).join(" · ") || productKind?.label || product.kind}
          </p>
        </div>
        <div className={styles.tags}>
          <span className={shared.badge}>{productKind?.label ?? product.kind}</span>
          {categoryName ? <span className={shared.badge}>{categoryName}</span> : <span className={`${shared.badge} ${shared.badgeWarning}`}>Sans catégorie</span>}
        </div>
        {prices ? (
          <div className={styles.prices}>
            <div>
              <span>À crédit</span>
              <strong>{formatFc(prices.creditTotalMinor.toString())}</strong>
            </div>
            <div>
              <span>Comptant</span>
              <strong>{formatFc(prices.cashTotalMinor.toString())}</strong>
            </div>
          </div>
        ) : (
          <p className={styles.missing}>
            <AlertTriangle size={14} aria-hidden="true" /> Prix et formules à définir
          </p>
        )}
        {product.commerce?.plans.length ? (
          <p className={styles.planList}>
            {product.commerce.plans
              .map((plan) => `${plan.count} ${plan.count > 1 ? PERIOD_LABEL[plan.period].many : PERIOD_LABEL[plan.period].one}`)
              .join(" · ")}
            {Number(product.commerce.depositMinor) > 0 ? ` · acompte ${formatFc(product.commerce.depositMinor)}` : ""}
          </p>
        ) : null}
        <p className={stockless && product.enabled ? styles.missing : styles.muted}>
          {product.kind === "document"
            ? "Démarche : sans stock"
            : `${product.availableStock ?? 0} en stock${stockless && product.enabled ? " : impossible à livrer" : ""}`}
        </p>
      </div>
      <div className={styles.cardActions}>
        <button type="button" className={shared.secondaryButton} onClick={onEdit}>
          <Pencil size={14} aria-hidden="true" />
          Modifier
        </button>
        <button type="button" className={product.enabled ? shared.dangerButton : shared.primaryButton} disabled={busy} onClick={onToggle}>
          {product.enabled ? "Retirer" : "Proposer"}
        </button>
      </div>
    </li>
  );
}
