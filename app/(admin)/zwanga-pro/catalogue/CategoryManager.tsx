"use client";

import { useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff, Pencil, Plus } from "lucide-react";

import {
  useAdminCommerceCategoriesQuery,
  useSaveCommerceCategoryMutation,
} from "@/lib/features/assetCredits/commerceApi";
import { CATEGORY_KIND_LABEL, slugify, type CategoryKind } from "@/lib/features/assetCredits/cataloguePricing";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { Skeleton } from "@/app/components/ui/Skeleton";

import Dialog from "../../terrain-agents/Dialog";
import shared from "../../styles/page.module.css";
import styles from "./catalogue.module.css";

interface Category {
  id: string;
  code: string;
  name: string;
  kind: string;
  enabled: boolean;
}

const KINDS = Object.keys(CATEGORY_KIND_LABEL) as CategoryKind[];

export default function CategoryManager({ productCounts }: { productCounts: Map<string, number> }) {
  const categories = useAdminCommerceCategoriesQuery();
  const [save, { isLoading }] = useSaveCommerceCategoryMutation();
  const [editing, setEditing] = useState<Category | null | false>(false);
  const lock = useRef(false);
  const items = categories.currentData?.items ?? [];

  const toggle = async (category: Category) => {
    if (lock.current) return;
    if (category.enabled) {
      const count = productCounts.get(category.id) ?? 0;
      const confirmed = await confirmAction({
        title: `Masquer « ${category.name} » ?`,
        message: `La catégorie ne sera plus affichée dans l’application${count ? ` (${count} produit${count > 1 ? "s" : ""} classé${count > 1 ? "s" : ""} dedans sur cette page)` : ""}. Vous pourrez l’afficher de nouveau à tout moment.`,
        confirmLabel: "Masquer",
        tone: "danger",
      });
      if (!confirmed) return;
    }
    lock.current = true;
    try {
      await save({ mutationId: crypto.randomUUID(), code: category.code, name: category.name, kind: category.kind, enabled: !category.enabled }).unwrap();
      notify(category.enabled ? "Catégorie masquée." : "Catégorie affichée dans l’application.", "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "Modification refusée."), "error");
    } finally {
      lock.current = false;
    }
  };

  return (
    <section className={shared.section}>
      <div className={shared.sectionHeader}>
        <div>
          <h2>Catégories</h2>
          <p className={shared.mutedText}>Les rayons du catalogue dans l’application. Une catégorie masquée n’est plus affichée.</p>
        </div>
        <button type="button" className={shared.primaryButton} onClick={() => setEditing(null)}>
          <Plus size={16} aria-hidden="true" />
          Nouvelle catégorie
        </button>
      </div>
      {categories.error ? (
        <p role="alert" className={styles.blocking}>{getApiErrorMessage(categories.error, "Catégories indisponibles.")}</p>
      ) : categories.isLoading ? (
        <Skeleton height={160} radius="var(--radius-lg)" />
      ) : !items.length ? (
        <p className={styles.empty}>Aucune catégorie. Créez-en une pour classer vos produits.</p>
      ) : (
        <div className={shared.tableWrapper}>
          <table className={`${shared.table} ${styles.categoryTable}`}>
            <thead>
              <tr>
                <th>Catégorie</th>
                <th>Famille</th>
                <th>Produits</th>
                <th>Dans l’application</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((category) => (
                <tr key={category.id}>
                  <td>
                    <strong>{category.name}</strong>
                    <small className={styles.muted}>code {category.code}</small>
                  </td>
                  <td>{CATEGORY_KIND_LABEL[category.kind as CategoryKind] ?? category.kind}</td>
                  <td>{productCounts.get(category.id) ?? 0}</td>
                  <td>
                    <span className={`${shared.badge} ${category.enabled ? shared.badgeSuccess : shared.badgeWarning}`}>
                      {category.enabled ? "Affichée" : "Masquée"}
                    </span>
                  </td>
                  <td>
                    <div className={shared.rowActions}>
                      <button type="button" className={shared.secondaryButton} onClick={() => setEditing(category)}>
                        <Pencil size={14} aria-hidden="true" />
                        Renommer
                      </button>
                      <button type="button" className={shared.secondaryButton} disabled={isLoading} onClick={() => void toggle(category)}>
                        {category.enabled ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                        {category.enabled ? "Masquer" : "Afficher"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing !== false ? <CategoryDialog category={editing} taken={items.map((item) => item.code)} onClose={() => setEditing(false)} /> : null}
    </section>
  );
}

function CategoryDialog({ category, taken, onClose }: { category: Category | null; taken: string[]; onClose: () => void }) {
  const [save, { isLoading }] = useSaveCommerceCategoryMutation();
  const [name, setName] = useState(category?.name ?? "");
  const [kind, setKind] = useState<string>(category?.kind ?? "equipment");
  const [code, setCode] = useState("");
  const [codeTouched, setCodeTouched] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const operation = useRef<{ key: string; id: string } | null>(null);
  const finalCode = category?.code ?? (codeTouched ? code : slugify(name, 60));
  const duplicate = !category && taken.includes(finalCode);
  const valid = name.trim().length >= 2 && /^[a-z0-9-]{3,60}$/.test(finalCode) && !duplicate;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || isLoading) return;
    setFailure(null);
    const payload = { code: finalCode, name: name.trim(), kind, enabled: category?.enabled ?? true };
    const key = JSON.stringify(payload);
    if (operation.current?.key !== key) operation.current = { key, id: crypto.randomUUID() };
    try {
      await save({ ...payload, mutationId: operation.current.id }).unwrap();
      notify(category ? "Catégorie mise à jour." : "Catégorie créée et affichée dans l’application.", "success");
      onClose();
    } catch (error) {
      setFailure(getApiErrorMessage(error, "Catégorie refusée."));
    }
  };

  return (
    <Dialog title={category ? `Renommer « ${category.name} »` : "Nouvelle catégorie"} compact busy={isLoading} onClose={onClose}>
      <form className={styles.editor} onSubmit={submit}>
        {failure ? <p role="alert" className={styles.blocking}>{failure}</p> : null}
        <label className={styles.field}>
          <span>Nom affiché <em aria-hidden="true">*</em></span>
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="Ex. : Téléphones pour conducteurs" />
        </label>
        <label className={styles.field}>
          <span>Famille</span>
          <select value={kind} onChange={(event) => setKind(event.target.value)}>
            {KINDS.map((item) => <option key={item} value={item}>{CATEGORY_KIND_LABEL[item]}</option>)}
          </select>
          <small>Sert à proposer cette catégorie pour les bons types de produits.</small>
        </label>
        {category ? (
          <p className={styles.muted}>Code : {category.code} (ne change pas)</p>
        ) : (
          <label className={`${styles.field} ${duplicate ? styles.fieldInvalid : ""}`}>
            <span>Code</span>
            <input
              value={finalCode}
              onChange={(event) => {
                setCodeTouched(true);
                setCode(event.target.value);
              }}
              maxLength={60}
            />
            <small className={duplicate ? styles.fieldError : undefined}>
              {duplicate ? "Ce code existe déjà : choisissez-en un autre." : "Rempli à partir du nom. Il ne pourra plus être changé."}
            </small>
          </label>
        )}
        <div className={styles.footer}>
          <button type="button" className={shared.secondaryButton} onClick={onClose} disabled={isLoading}>Annuler</button>
          <button type="submit" className={shared.primaryButton} disabled={!valid || isLoading}>
            {isLoading ? "Enregistrement…" : category ? "Enregistrer" : "Créer la catégorie"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
