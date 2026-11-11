"use client";

import { useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Search, UserPlus } from "lucide-react";
import type { User } from "@/lib/features/admin/types";
import { useGetUsersQuery } from "@/lib/features/users/usersApi";
import { useCreateFieldAgentMutation, type AccountChoice } from "@/lib/features/partners/fieldAgentsApi";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { Skeleton } from "@/app/components/ui/Skeleton";
import shared from "../styles/page.module.css";
import styles from "./field-agents.module.css";
import { initials } from "./utils";

type Feedback = { tone: "success" | "error"; text: string } | null;
type View = "search" | "create";
type FieldRole = "FIELD_AGENT" | "FIELD_SUPERVISOR";
export type AccountRole = { value: string; label: string; help: string };
/** Textes propres a l'espace vise : equipe terrain (par defaut) ou entreprise. */
export type AccountFormCopy = {
  roleLegend: string;
  addLabel: string;
  alreadyMember: string;
  errorFallback: string;
  addedExisting: (name: string, role: string) => string;
  addedNew: (name: string, role: string) => string;
};
type Props = {
  organizationId: string;
  memberIds: string[];
  /** Succes uniquement: les erreurs restent affichees dans le formulaire. */
  onFeedback: (value: Feedback) => void;
  onDone?: () => void;
  onCancel?: () => void;
  onBusyChange?: (busy: boolean) => void;
  roles?: AccountRole[];
  copy?: AccountFormCopy;
  /** Autre destination que l'equipe terrain (ex. gestionnaires d'entreprise). */
  onCreate?: (payload: { role: string } & AccountChoice) => Promise<{ name: string }>;
  pending?: boolean;
  cancelLabel?: string;
};

const PAGE_SIZE = 10;
const emptyAccount = { firstName: "", lastName: "", phone: "", initialPin: "" };
const USER_ROLE: Record<string, string> = { driver: "Conducteur", passenger: "Passager" };
const ROLES: AccountRole[] = [
  { value: "FIELD_AGENT", label: "Agent", help: "Enregistre ses recrues et suit son propre objectif." },
  { value: "FIELD_SUPERVISOR", label: "Superviseur", help: "Voit en plus les membres et les recrues de toute l'équipe." },
];
const FIELD_COPY: AccountFormCopy = {
  roleLegend: "Rôle dans l'équipe",
  addLabel: "Ajouter à l'équipe",
  alreadyMember: "Déjà dans cette équipe",
  errorFallback: "Ajout de l'agent impossible.",
  addedExisting: (name) => `${name} a été ajouté à l'équipe. Son compte et son PIN restent inchangés.`,
  addedNew: (name) => `${name} : compte créé et ajouté à l'équipe. Il peut se connecter avec son téléphone et son PIN initial.`,
};

export function fieldAgentUnavailableReason(user: User, memberIds: string[], alreadyMember = FIELD_COPY.alreadyMember) {
  if (!user.isActive || ["inactive", "suspended"].includes(user.status)) return "Compte désactivé ou suspendu";
  if (!["driver", "passenger"].includes(user.role)) return "Compte administrateur non éligible";
  if (!user.phone) return "Téléphone manquant";
  if (memberIds.includes(user.id)) return alreadyMember;
  return "";
}

/** Pre-remplit le nouveau compte avec ce qui a ete cherche: un numero ou un nom. */
export function accountFromSearch(text: string) {
  const value = text.trim();
  if (/^\+?[\d\s]{6,}$/.test(value)) return { ...emptyAccount, phone: value.replace(/\s/g, "") };
  const [firstName = "", ...rest] = value.split(/\s+/).filter(Boolean);
  return { ...emptyAccount, firstName, lastName: rest.join(" ") };
}

export default function FieldAgentForm({ organizationId, memberIds, onFeedback, onDone, onCancel, onBusyChange, roles = ROLES, copy = FIELD_COPY, onCreate, pending, cancelLabel = "Annuler" }: Props) {
  const [view, setView] = useState<View>("search");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState(roles[0].value);
  const [account, setAccount] = useState(emptyAccount);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const [createAgent, { isLoading: creating }] = useCreateFieldAgentMutation();
  const busy = creating || !!pending;
  const searching = view === "search" && search.length >= 2;
  const { currentData: results, isFetching, error: searchError } = useGetUsersQuery(
    { page, limit: PAGE_SIZE, search }, { skip: !searching },
  );
  const selected = searching ? results?.users.find((user) => user.id === userId) : undefined;
  const canSelect = !!selected && !isFetching && !searchError && !fieldAgentUnavailableReason(selected, memberIds, copy.alreadyMember);
  const canSubmit = view === "create" || canSelect;

  function findUsers() {
    setUserId("");
    setPage(1);
    setError("");
    setSearch(searchInput.trim());
  }

  function openCreate() {
    setAccount(accountFromSearch(searchInput));
    setUserId("");
    setError("");
    setView("create");
  }

  function backToSearch() {
    setAccount(emptyAccount);
    setError("");
    setView("search");
  }

  function goToPage(next: number) {
    setPage(next);
    setUserId("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || busy) return;
    if (view === "search" && !canSelect) {
      setError("Sélectionnez une personne disponible dans les résultats.");
      return;
    }
    submitting.current = true;
    onBusyChange?.(true);
    setError("");
    try {
      const choice: AccountChoice = view === "search"
        ? { accountMode: "existing", userId }
        : { accountMode: "new", firstName: account.firstName.trim(), lastName: account.lastName.trim(), phone: account.phone.trim(), initialPin: account.initialPin };
      const result = onCreate
        ? await onCreate({ role, ...choice })
        : await createAgent({ organizationId, role: role as FieldRole, ...choice }).unwrap();
      const roleLabel = roles.find((item) => item.value === role)?.label ?? role;
      setAccount(emptyAccount);
      setUserId("");
      setSearchInput("");
      setSearch("");
      setPage(1);
      setRole(roles[0].value);
      onFeedback({ tone: "success", text: view === "search" ? copy.addedExisting(result.name, roleLabel) : copy.addedNew(result.name, roleLabel) });
      setView("search");
      onDone?.();
    } catch (failure) {
      setError(getApiErrorMessage(failure, copy.errorFallback));
    } finally {
      submitting.current = false;
      onBusyChange?.(false);
    }
  }

  const total = results?.total ?? 0;
  const firstIndex = total ? (page - 1) * PAGE_SIZE + 1 : 0;
  const lastIndex = Math.min(page * PAGE_SIZE, total);
  const selectedName = selected ? `${selected.firstName} ${selected.lastName}`.trim() : "";

  return (
    <form className={styles.form} onSubmit={submit}>
      {view === "search" ? <>
        <div className={styles.step}>
          <span className={styles.stepNumber}>1</span>
          <div className={styles.stepBody}>
            <label className={styles.field}>Qui voulez-vous ajouter ?
              <span className={styles.searchRow}>
                <span className={styles.searchBox}>
                  <Search size={16} aria-hidden="true" />
                  <input
                    type="search" value={searchInput} disabled={busy} maxLength={100} placeholder="Téléphone ou nom (ex. 0812… ou Alice)" autoFocus
                    onChange={(event) => { setSearchInput(event.target.value); setSearch(""); setUserId(""); setPage(1); }}
                    onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); if (searchInput.trim().length >= 2) findUsers(); } }}
                  />
                </span>
                <button type="button" className={shared.secondaryButton} disabled={busy || searchInput.trim().length < 2 || isFetching} onClick={findUsers}>Rechercher</button>
              </span>
            </label>

            {searching && (searchError
              ? <p role="alert" className={styles.inlineAlert}>{getApiErrorMessage(searchError, "Recherche impossible. Réessayez.")}</p>
              : isFetching || !results
                ? <div className={styles.resultList} role="status" aria-label="Recherche en cours">{[0, 1, 2].map((i) => <Skeleton key={i} height={58} radius={12} />)}</div>
                : !results.users.length
                  ? <p role="status" className={styles.inlineNote}>Personne ne correspond à « {search} » sur Zwanga.</p>
                  : <>
                    <fieldset className={styles.resultList} disabled={busy}>
                      <legend className="sr-only">Personne à ajouter</legend>
                      {results.users.map((user) => {
                        const reason = fieldAgentUnavailableReason(user, memberIds, copy.alreadyMember);
                        const name = `${user.firstName} ${user.lastName}`.trim();
                        return (
                          <label key={user.id} className={styles.result}>
                            <input type="radio" name="userId" value={user.id} checked={userId === user.id} disabled={!!reason} onChange={() => { setUserId(user.id); setError(""); }} />
                            <span className={styles.avatar} aria-hidden="true">{initials(name)}</span>
                            <span className={styles.resultMain}>
                              <strong>{name || "Sans nom"}</strong>
                              <small>{user.phone || "Sans téléphone"}{USER_ROLE[user.role] ? ` · ${USER_ROLE[user.role]}` : ""}</small>
                            </span>
                            {reason && <span className={styles.reason}>{reason}</span>}
                          </label>
                        );
                      })}
                    </fieldset>
                    {total > PAGE_SIZE && (
                      <div className={styles.resultPager}>
                        <span>{firstIndex}–{lastIndex} sur {total}</span>
                        <div>
                          <button type="button" className={styles.iconButton} aria-label="Résultats précédents" disabled={busy || page <= 1} onClick={() => goToPage(page - 1)}><ChevronLeft size={16} /></button>
                          <button type="button" className={styles.iconButton} aria-label="Résultats suivants" disabled={busy || page * PAGE_SIZE >= total} onClick={() => goToPage(page + 1)}><ChevronRight size={16} /></button>
                        </div>
                      </div>
                    )}
                  </>)}

            <button type="button" className={styles.createCard} disabled={busy} onClick={openCreate}>
              <UserPlus size={18} aria-hidden="true" />
              <span><strong>Créer un nouveau compte</strong><small>La personne n&apos;est pas encore inscrite sur Zwanga.</small></span>
            </button>
          </div>
        </div>
      </> : (
        <div className={styles.step}>
          <span className={styles.stepNumber}>1</span>
          <div className={styles.stepBody}>
            <div className={styles.stepTitle}>
              <strong>Nouveau compte Zwanga</strong>
              <button type="button" className={styles.linkButton} disabled={busy} onClick={backToSearch}><ArrowLeft size={14} />Retour à la recherche</button>
            </div>
            <div className={styles.fieldGrid}>
              <label className={styles.field}>Prénom<input value={account.firstName} onChange={(event) => setAccount({ ...account, firstName: event.target.value })} autoComplete="off" minLength={2} maxLength={100} disabled={busy} required autoFocus /></label>
              <label className={styles.field}>Nom<input value={account.lastName} onChange={(event) => setAccount({ ...account, lastName: event.target.value })} autoComplete="off" minLength={2} maxLength={100} disabled={busy} required /></label>
              <label className={styles.field}>Téléphone<input value={account.phone} onChange={(event) => setAccount({ ...account, phone: event.target.value })} type="tel" inputMode="tel" autoComplete="off" placeholder="+243812345678" pattern="\+?[0-9]{9,15}" disabled={busy} required /><span className={styles.hint}>Sert d&apos;identifiant de connexion.</span></label>
              <label className={styles.field}>PIN initial<input value={account.initialPin} onChange={(event) => setAccount({ ...account, initialPin: event.target.value.replace(/\D/g, "").slice(0, 4) })} type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{4}" minLength={4} maxLength={4} placeholder="4 chiffres" disabled={busy} required /><span className={styles.hint}>À transmettre par un canal sûr.</span></label>
            </div>
          </div>
        </div>
      )}

      <div className={styles.step}>
        <span className={styles.stepNumber}>2</span>
        <div className={styles.stepBody}>
          <fieldset className={styles.roleField} disabled={busy}>
            <legend>{copy.roleLegend}</legend>
            <div className={styles.segmented}>
              {roles.map((item) => (
                <label key={item.value} className={role === item.value ? styles.segmentActive : styles.segment}>
                  <input type="radio" name="role" value={item.value} className="sr-only" checked={role === item.value} onChange={() => setRole(item.value)} />
                  {item.label}
                </label>
              ))}
            </div>
            <small className={styles.hint}>{roles.find((item) => item.value === role)?.help}</small>
          </fieldset>
        </div>
      </div>

      {error && <p role="alert" className={styles.inlineAlert}>{error}</p>}

      <div className={styles.dialogFooter}>
        <span className={styles.selection}>
          {view === "search" ? (selectedName && canSelect ? <>Sélection : <b>{selectedName}</b></> : "Aucune personne sélectionnée") : "Le compte sera créé à l'ajout"}
        </span>
        <div className={styles.dialogActions}>
          {onCancel && <button type="button" className={shared.secondaryButton} disabled={busy} onClick={onCancel}>{cancelLabel}</button>}
          <button className={shared.primaryButton} type="submit" disabled={busy || !canSubmit}>
            {busy ? "Ajout…" : view === "search" ? copy.addLabel : "Créer et ajouter"}
          </button>
        </div>
      </div>
    </form>
  );
}
