"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  CircleAlert,
  Clock3,
  KeyRound,
  Lock,
  Search,
  UserCheck,
  UserPlus,
  UserRound,
  UsersRound,
  UserX,
} from "lucide-react";

import type { AdminAccount } from "@/lib/features/admin/types";
import { getAdminRoleLabel } from "@/lib/features/auth/adminRoles";
import {
  useActivateAdminAccountMutation,
  useCreateAdminAccountMutation,
  useDeactivateAdminAccountMutation,
  useGetAdminAccountsQuery,
  useResetAdminAccountPasswordMutation,
} from "@/lib/features/users/usersApi";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { StatTile, TileGrid, TilesSkeleton } from "@/app/components/stats/StatsKit";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { SkeletonRows } from "@/app/components/ui/Skeleton";

import shared from "../styles/page.module.css";
import Dialog from "../terrain-agents/Dialog";
import CreateAccountForm from "./CreateAccountForm";
import PasswordInput from "./PasswordInput";
import {
  CREATABLE_ROLES,
  MIN_PASSWORD_LENGTH,
  ROLE_INFO,
  ROLE_ORDER,
  TEAM_QUERY,
  formatDate,
  fullName,
  initialsOf,
  plural,
  roleInfo,
  roleRank,
  type TeamRole,
} from "./settingsModel";
import styles from "./settings.module.css";

type StateFilter = "all" | "active" | "inactive" | "temporary" | "never";

const STATE_FILTERS: Record<StateFilter, string> = {
  all: "Tous les états",
  active: "Actifs",
  inactive: "Désactivés",
  temporary: "Mot de passe temporaire",
  never: "Jamais connectés",
};

const createdMessage = (account: AdminAccount) =>
  `Compte ${getAdminRoleLabel(account.role).toLocaleLowerCase("fr")} créé pour ${fullName(account)}. Il devra changer son mot de passe à la première connexion.`;

export default function TeamPanel({
  currentUserId,
  isSuperAdmin,
  locked,
  onGoToAccount,
}: {
  readonly currentUserId?: string;
  readonly isSuperAdmin: boolean;
  readonly locked: boolean;
  readonly onGoToAccount: () => void;
}) {
  if (locked) {
    return (
      <section className={shared.section}>
        <div className={styles.banner} role="status">
          <Lock size={20} aria-hidden="true" />
          <div>
            <strong>Espace verrouillé</strong>
            <p>
              {isSuperAdmin
                ? "Changez d’abord votre mot de passe temporaire. La gestion de l’équipe se débloquera juste après."
                : "Changez d’abord votre mot de passe temporaire. La création de marketeurs se débloquera juste après."}
            </p>
          </div>
        </div>
        <div>
          <button type="button" className={shared.primaryButton} onClick={onGoToAccount}>
            <KeyRound size={16} aria-hidden="true" />
            Changer mon mot de passe
          </button>
        </div>
      </section>
    );
  }

  return isSuperAdmin ? <TeamDirectory currentUserId={currentUserId} /> : <MarketerCreation />;
}

/* L'admin ne voit pas la liste : il crée seulement des marketeurs. */
function MarketerCreation() {
  const [createAccount, { isLoading }] = useCreateAdminAccountMutation();

  return (
    <section className={shared.section}>
      <div className={shared.sectionHeader}>
        <div>
          <h2>Créer un marketeur</h2>
          <p className={shared.mutedText}>
            Un marketeur n’a accès qu’aux statistiques. La gestion des autres comptes reste réservée
            au super admin.
          </p>
        </div>
      </div>
      <article className={`${styles.block} ${styles.createCard}`}>
        <CreateAccountForm
          roles={["marketer"]}
          create={createAccount}
          busy={isLoading}
          onCreated={(account) => notify(createdMessage(account), "success")}
        />
      </article>
    </section>
  );
}

function TeamDirectory({ currentUserId }: { readonly currentUserId?: string }) {
  const { data, error, isLoading, isFetching, refetch } = useGetAdminAccountsQuery(TEAM_QUERY);
  const [createAccount, { isLoading: isCreating }] = useCreateAdminAccountMutation();
  const [deactivateAccount] = useDeactivateAdminAccountMutation();
  const [activateAccount] = useActivateAdminAccountMutation();

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<TeamRole | "all">("all");
  const [stateFilter, setStateFilter] = useState<StateFilter>("all");
  const [creating, setCreating] = useState(false);
  const [resetTarget, setResetTarget] = useState<AdminAccount | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const accounts = useMemo(
    () =>
      [...(data?.accounts ?? [])].sort(
        (a, b) =>
          roleRank(a.role) - roleRank(b.role) ||
          Number(b.isActive) - Number(a.isActive) ||
          fullName(a).localeCompare(fullName(b), "fr")
      ),
    [data]
  );

  const stats = useMemo(() => {
    const byRole = new Map<string, number>();
    accounts.forEach((account) => byRole.set(account.role, (byRole.get(account.role) ?? 0) + 1));
    return {
      byRole,
      active: accounts.filter((account) => account.isActive).length,
      inactive: accounts.filter((account) => !account.isActive).length,
      temporary: accounts.filter((account) => account.passwordChangeRequired).length,
      never: accounts.filter((account) => !account.lastLoginAt).length,
    };
  }, [accounts]);

  const visible = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("fr");
    const digits = needle.replace(/\D/g, "");
    return accounts.filter((account) => {
      if (roleFilter !== "all" && account.role !== roleFilter) return false;
      if (stateFilter === "active" && !account.isActive) return false;
      if (stateFilter === "inactive" && account.isActive) return false;
      if (stateFilter === "temporary" && !account.passwordChangeRequired) return false;
      if (stateFilter === "never" && account.lastLoginAt) return false;
      if (!needle) return true;
      const text = `${account.firstName} ${account.lastName} ${account.email ?? ""}`.toLocaleLowerCase("fr");
      return text.includes(needle) || (digits.length > 0 && account.phone.replace(/\D/g, "").includes(digits));
    });
  }, [accounts, roleFilter, search, stateFilter]);

  const filtered = search.trim() !== "" || roleFilter !== "all" || stateFilter !== "all";
  const resetFilters = () => {
    setSearch("");
    setRoleFilter("all");
    setStateFilter("all");
  };

  const canManage = (account: AdminAccount) =>
    account.id !== currentUserId && (CREATABLE_ROLES as readonly string[]).includes(account.role);

  const handleToggle = async (account: AdminAccount) => {
    const name = fullName(account);
    const deactivating = account.isActive;
    const confirmed = await confirmAction({
      title: deactivating ? "Désactiver ce compte ?" : "Réactiver ce compte ?",
      message: deactivating
        ? `Le compte de ${name} sera désactivé. Vous pourrez le réactiver à tout moment depuis cette liste.`
        : `Le compte de ${name} sera réactivé.`,
      confirmLabel: deactivating ? "Désactiver" : "Réactiver",
      tone: deactivating ? "danger" : "default",
    });
    if (!confirmed) return;

    setPendingId(account.id);
    try {
      if (deactivating) {
        await deactivateAccount(account.id).unwrap();
        notify(`Le compte de ${name} a été désactivé.`, "success");
      } else {
        await activateAccount(account.id).unwrap();
        notify(`Le compte de ${name} a été réactivé.`, "success");
      }
    } catch (caught) {
      notify(getApiErrorMessage(caught, "Mise à jour du compte impossible."), "error");
    } finally {
      setPendingId(null);
    }
  };

  const roleBreakdown = ROLE_ORDER.filter((role) => stats.byRole.get(role))
    .map((role) => plural(stats.byRole.get(role) ?? 0, ...ROLE_INFO[role].count))
    .join(" · ");

  return (
    <section className={shared.section} aria-labelledby="settings-team-title">
      <div className={shared.sectionHeader}>
        <div>
          <h2 id="settings-team-title">Équipe du back-office</h2>
          <p className={shared.mutedText}>
            Créez les comptes de l’équipe, suspendez un accès ou donnez un nouveau mot de passe
            temporaire.
          </p>
        </div>
        <button type="button" className={shared.primaryButton} onClick={() => setCreating(true)}>
          <UserPlus size={16} aria-hidden="true" />
          Ajouter un membre
        </button>
      </div>

      {isLoading ? (
        <TilesSkeleton count={4} />
      ) : data ? (
        <TileGrid>
          <StatTile
            label="Membres de l’équipe"
            value={String(data.total)}
            hint={roleBreakdown || undefined}
            icon={<UsersRound size={16} aria-hidden="true" />}
          />
          <StatTile
            label="Comptes actifs"
            value={String(stats.active)}
            hint={stats.inactive ? plural(stats.inactive, "désactivé", "désactivés") : "Aucun compte désactivé"}
            icon={<UserCheck size={16} aria-hidden="true" />}
          />
          <StatTile
            label="Mots de passe temporaires"
            value={String(stats.temporary)}
            hint="Pas encore remplacés par leur titulaire"
            icon={<KeyRound size={16} aria-hidden="true" />}
          />
          <StatTile
            label="Jamais connectés"
            value={String(stats.never)}
            hint="Depuis la création du compte"
            icon={<Clock3 size={16} aria-hidden="true" />}
          />
        </TileGrid>
      ) : null}

      {error ? (
        <div className={`${styles.message} ${styles.messageError}`} role="alert">
          <CircleAlert size={16} aria-hidden="true" />
          <span>{getApiErrorMessage(error, "Chargement des comptes de l’équipe impossible.")}</span>
          <button type="button" className={shared.secondaryButton} onClick={() => refetch()}>
            Réessayer
          </button>
        </div>
      ) : null}

      <div className={styles.teamToolbar}>
        <label className={styles.search}>
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Nom, téléphone ou e-mail"
            aria-label="Rechercher un membre"
          />
        </label>

        <select
          className={styles.stateSelect}
          value={stateFilter}
          onChange={(event) => setStateFilter(event.target.value as StateFilter)}
          aria-label="Filtrer par état"
        >
          {(Object.keys(STATE_FILTERS) as StateFilter[]).map((key) => (
            <option key={key} value={key}>
              {STATE_FILTERS[key]}
            </option>
          ))}
        </select>

        <div className={styles.roleFilters} role="group" aria-label="Filtrer par rôle">
          <button
            type="button"
            className={styles.roleFilter}
            aria-pressed={roleFilter === "all"}
            onClick={() => setRoleFilter("all")}
          >
            Tous <span>{accounts.length}</span>
          </button>
          {ROLE_ORDER.filter((role) => stats.byRole.get(role)).map((role) => (
            <button
              key={role}
              type="button"
              className={styles.roleFilter}
              aria-pressed={roleFilter === role}
              onClick={() => setRoleFilter(role)}
            >
              {ROLE_INFO[role].label} <span>{stats.byRole.get(role)}</span>
            </button>
          ))}
        </div>

      </div>

      {!isLoading && data && visible.length === 0 ? (
        <div className={styles.emptyTeam}>
          <UsersRound size={22} aria-hidden="true" />
          <p>
            {filtered
              ? "Aucun membre ne correspond à ces filtres."
              : "Aucun compte pour le moment. Ajoutez le premier membre de l’équipe."}
          </p>
          {filtered ? (
            <button type="button" className={shared.secondaryButton} onClick={resetFilters}>
              Effacer les filtres
            </button>
          ) : null}
        </div>
      ) : (
        <div className={shared.tableWrapper} aria-busy={isFetching}>
          <table className={`${shared.table} ${styles.teamTable}`}>
            <thead>
              <tr>
                <th scope="col">Membre</th>
                <th scope="col">Rôle</th>
                <th scope="col">Accès</th>
                <th scope="col">Dernière connexion</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <SkeletonRows rows={4} columns={5} />
              ) : (
                visible.map((account) => (
                  <MemberRow
                    key={account.id}
                    account={account}
                    isSelf={account.id === currentUserId}
                    manageable={canManage(account)}
                    pending={pendingId === account.id}
                    disabled={pendingId !== null}
                    onToggle={() => handleToggle(account)}
                    onResetPassword={() => setResetTarget(account)}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {data && data.total > accounts.length ? (
        <p className={styles.tableNote}>
          Seuls les {accounts.length} premiers comptes sur {data.total} sont affichés ; les chiffres
          ci-dessus, hors total, portent sur ces comptes.
        </p>
      ) : null}

      {creating ? (
        <Dialog
          title="Ajouter un membre"
          description="Le compte est créé avec un mot de passe temporaire, à changer à la première connexion."
          busy={isCreating}
          onClose={() => setCreating(false)}
        >
          <CreateAccountForm
            roles={CREATABLE_ROLES}
            create={createAccount}
            busy={isCreating}
            onCancel={() => setCreating(false)}
            onCreated={(account) => {
              setCreating(false);
              notify(createdMessage(account), "success");
            }}
          />
        </Dialog>
      ) : null}

      {resetTarget ? (
        <ResetPasswordDialog account={resetTarget} onClose={() => setResetTarget(null)} />
      ) : null}
    </section>
  );
}

function MemberAvatar({ account }: { readonly account: AdminAccount }) {
  return (
    <span className={styles.memberAvatar} data-tone={roleInfo(account.role)?.tone} aria-hidden="true">
      {initialsOf(account.firstName, account.lastName)}
    </span>
  );
}

function RolePill({ role }: { readonly role: string }) {
  const info = roleInfo(role);
  const Icon = info?.icon;
  return (
    <span className={styles.rolePill} data-tone={info?.tone}>
      {Icon ? <Icon size={13} aria-hidden="true" /> : null}
      {info?.label ?? getAdminRoleLabel(role)}
    </span>
  );
}

function MemberRow({
  account,
  isSelf,
  manageable,
  pending,
  disabled,
  onToggle,
  onResetPassword,
}: {
  readonly account: AdminAccount;
  readonly isSelf: boolean;
  readonly manageable: boolean;
  readonly pending: boolean;
  readonly disabled: boolean;
  readonly onToggle: () => void;
  readonly onResetPassword: () => void;
}) {
  const name = fullName(account);

  return (
    <tr className={account.isActive ? undefined : styles.rowInactive}>
      <td>
        <div className={styles.member}>
          <MemberAvatar account={account} />
          <div className={styles.memberText}>
            <span className={styles.memberName}>
              {name}
              {isSelf ? <span className={styles.youTag}>Vous</span> : null}
            </span>
            <span className={styles.memberPhone}>{account.phone}</span>
          </div>
        </div>
      </td>
      <td>
        <RolePill role={account.role} />
      </td>
      <td>
        <div className={styles.statusList}>
          <span className={styles.status} data-tone={account.isActive ? "success" : "danger"}>
            {account.isActive ? "Actif" : "Désactivé"}
          </span>
          {account.passwordChangeRequired ? (
            <span className={styles.status} data-tone="warning">
              Mot de passe temporaire
            </span>
          ) : (
            <small className={shared.mutedText}>Mot de passe personnel</small>
          )}
        </div>
      </td>
      <td data-label="Dernière connexion">
        <span className={account.lastLoginAt ? styles.lastLogin : styles.lastLoginNever}>
          {formatDate(account.lastLoginAt)}
        </span>
      </td>
      <td>
        {manageable ? (
          <div className={shared.rowActions}>
            <button
              type="button"
              className={shared.secondaryButton}
              onClick={onResetPassword}
              disabled={disabled}
              aria-label={`Nouveau mot de passe temporaire pour ${name}`}
            >
              <KeyRound size={15} aria-hidden="true" />
              Mot de passe
            </button>
            <button
              type="button"
              className={account.isActive ? shared.dangerButton : shared.primaryButton}
              onClick={onToggle}
              disabled={disabled}
              aria-label={`${account.isActive ? "Désactiver" : "Réactiver"} le compte de ${name}`}
            >
              {account.isActive ? <UserX size={15} aria-hidden="true" /> : <UserCheck size={15} aria-hidden="true" />}
              {pending ? "En cours…" : account.isActive ? "Désactiver" : "Réactiver"}
            </button>
          </div>
        ) : isSelf ? (
          <span className={styles.protected}>
            <UserRound size={14} aria-hidden="true" />
            Votre compte
          </span>
        ) : (
          <span className={styles.protected} title="Les comptes super admin ne se gèrent pas depuis cet écran.">
            <Lock size={14} aria-hidden="true" />
            Compte protégé
          </span>
        )}
      </td>
    </tr>
  );
}

function ResetPasswordDialog({
  account,
  onClose,
}: {
  readonly account: AdminAccount;
  readonly onClose: () => void;
}) {
  const [resetPassword, { isLoading }] = useResetAdminAccountPasswordMutation();
  const [form, setForm] = useState({ newPassword: "", confirmPassword: "" });
  const [error, setError] = useState<string | null>(null);
  const name = fullName(account);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const newPassword = form.newPassword.trim();
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`Le mot de passe temporaire doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.`);
      return;
    }
    if (newPassword !== form.confirmPassword.trim()) {
      setError("La confirmation ne correspond pas au nouveau mot de passe.");
      return;
    }

    try {
      await resetPassword({ userId: account.id, newPassword }).unwrap();
      notify(
        `Mot de passe temporaire défini pour ${name}. Il devra le changer à la prochaine connexion.`,
        "success"
      );
      onClose();
    } catch (caught) {
      setError(getApiErrorMessage(caught, "Modification du mot de passe impossible."));
    }
  };

  return (
    <Dialog
      compact
      title="Nouveau mot de passe temporaire"
      description="La personne devra le changer à sa prochaine connexion."
      busy={isLoading}
      onClose={onClose}
    >
      <form className={styles.form} onSubmit={handleSubmit}>
        <div className={styles.dialogTarget}>
          <MemberAvatar account={account} />
          <div className={styles.memberText}>
            <span className={styles.memberName}>{name}</span>
            <span className={styles.memberPhone}>{account.phone}</span>
          </div>
          <RolePill role={account.role} />
        </div>
        <PasswordInput
          label="Nouveau mot de passe"
          hint={`${MIN_PASSWORD_LENGTH} caractères minimum.`}
          value={form.newPassword}
          onChange={(event) => {
            setForm((prev) => ({ ...prev, newPassword: event.target.value }));
            setError(null);
          }}
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          maxLength={128}
          disabled={isLoading}
          autoFocus
          required
        />
        <PasswordInput
          label="Confirmation"
          value={form.confirmPassword}
          onChange={(event) => {
            setForm((prev) => ({ ...prev, confirmPassword: event.target.value }));
            setError(null);
          }}
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          maxLength={128}
          disabled={isLoading}
          required
        />
        {error ? (
          <p className={`${styles.message} ${styles.messageError}`} role="alert">
            <CircleAlert size={16} aria-hidden="true" />
            {error}
          </p>
        ) : null}
        <div className={styles.dialogFooter}>
          <button type="button" className={shared.secondaryButton} onClick={onClose} disabled={isLoading}>
            Annuler
          </button>
          <button type="submit" className={shared.primaryButton} disabled={isLoading}>
            {isLoading ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
