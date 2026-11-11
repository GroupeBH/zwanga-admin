"use client";

import { useRef, useState, type FormEvent } from "react";
import { CheckCircle2, UserCheck } from "lucide-react";
import {
  useAddCompanyManagerMutation,
  useCreateCompanyOrganizationMutation,
  type AccountChoice,
  type CompanyActivity,
  type CompanyManagerRole,
  type PartnerOrganization,
} from "@/lib/features/partners/fieldAgentsApi";
import { getApiErrorMessage, isMissingRouteError } from "@/lib/utils/apiErrors";
import Dialog from "../terrain-agents/Dialog";
import FieldAgentForm, { type AccountFormCopy, type AccountRole } from "../terrain-agents/FieldAgentForm";
import shared from "../styles/page.module.css";
import form from "../terrain-agents/field-agents.module.css";
import styles from "./companies.module.css";

/** Le serveur ne propose pas encore ces routes (B6 a B8 a deployer dans zwanga-backend). */
export const SERVER_PENDING = "Le serveur Zwanga ne propose pas encore cette action : la mise à jour « entreprises » du backend doit d’abord être déployée.";

export const MANAGER_ROLES: AccountRole[] = [
  { value: "ORG_ADMIN", label: "Responsable", help: "Représente l’entreprise auprès de Zwanga et gère son espace partenaire." },
  { value: "ORG_MANAGER", label: "Gestionnaire", help: "Suit l’activité de l’entreprise au quotidien dans son espace partenaire." },
];
export const MANAGER_ROLE_LABEL: Record<string, string> = Object.fromEntries(MANAGER_ROLES.map((role) => [role.value, role.label]));

const ACTIVITIES: { value: CompanyActivity; label: string; help: string }[] = [
  { value: "FLEET_OWNER", label: "Flotte de véhicules", help: "L’entreprise met des véhicules à disposition sur Zwanga." },
  { value: "AFFILIATE", label: "Affiliation", help: "L’entreprise parraine des membres et gagne sur leur activité." },
];

const COMPANY_COPY: AccountFormCopy = {
  roleLegend: "Rôle dans l’entreprise",
  addLabel: "Rattacher à l’entreprise",
  alreadyMember: "Déjà rattaché",
  errorFallback: "Rattachement impossible.",
  addedExisting: (name, role) => `${name} est maintenant ${role.toLowerCase()} de l’entreprise. Son compte et son PIN restent inchangés.`,
  addedNew: (name, role) => `${name} : compte créé, ${role.toLowerCase()} de l’entreprise. Il se connecte au portail partenaire avec son téléphone et son PIN initial.`,
};

/** Erreur lisible quand la route n'existe pas encore, sinon l'erreur du serveur telle quelle. */
const explain = (failure: unknown) => (isMissingRouteError(failure) ? { data: { message: SERVER_PENDING } } : failure);

function useAddManager(organizationId: string) {
  const [add, { isLoading }] = useAddCompanyManagerMutation();
  const submit = async (payload: { role: string } & AccountChoice) => {
    try {
      return await add({ organizationId, ...payload, role: payload.role as CompanyManagerRole }).unwrap();
    } catch (failure) {
      throw explain(failure);
    }
  };
  return [submit, isLoading] as const;
}

type Added = { userId: string; name: string; text: string };

/** Etape 2 commune : rattacher des comptes a l'entreprise, un par un. */
function ManagersStep({ company, memberIds, cancelLabel, onDone, onCancel, onAdded, onBusyChange }: {
  company: PartnerOrganization;
  memberIds: string[];
  cancelLabel?: string;
  onDone?: () => void;
  onCancel: () => void;
  onAdded: (added: Added) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [submit, pending] = useAddManager(company.id);
  return (
    <FieldAgentForm
      organizationId={company.id}
      memberIds={memberIds}
      roles={MANAGER_ROLES}
      copy={COMPANY_COPY}
      onCreate={async (payload) => {
        const result = await submit(payload);
        onAdded({ userId: result.userId, name: result.name, text: MANAGER_ROLE_LABEL[payload.role] ?? payload.role });
        return result;
      }}
      pending={pending}
      onFeedback={() => undefined}
      onDone={onDone}
      onCancel={onCancel}
      cancelLabel={cancelLabel}
      onBusyChange={onBusyChange}
    />
  );
}

/** Creation d'une entreprise par Zwanga (active d'emblee), puis rattachement de ses responsables. */
export function CreateCompanyDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (company: PartnerOrganization) => void }) {
  const [create, { isLoading: creating }] = useCreateCompanyOrganizationMutation();
  const [company, setCompany] = useState<PartnerOrganization | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [legalName, setLegalName] = useState("");
  const [activities, setActivities] = useState<CompanyActivity[]>([]);
  const [error, setError] = useState("");
  const [added, setAdded] = useState<Added[]>([]);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    if (displayName.trim().length < 2) return setError("Indiquez le nom de l’entreprise (2 caractères minimum).");
    if (!activities.length) return setError("Choisissez au moins une activité.");
    submitting.current = true;
    setError("");
    try {
      const result = await create({
        displayName: displayName.trim(),
        ...(legalName.trim() ? { legalName: legalName.trim() } : {}),
        partnerTypes: activities,
      }).unwrap();
      setCompany(result);
      onCreated(result);
    } catch (failure) {
      setError(getApiErrorMessage(explain(failure), "Création de l’entreprise impossible."));
    } finally {
      submitting.current = false;
    }
  }

  if (company) {
    return (
      <Dialog title={`Responsables de « ${company.displayName} »`} description="Rattachez les personnes qui géreront l’espace de l’entreprise. Vous pourrez en ajouter d’autres plus tard." busy={busy} onClose={onClose}>
        <div className={styles.created} role="status">
          <CheckCircle2 size={18} aria-hidden="true" />
          <div><strong>Entreprise créée et active</strong><p>Ses responsables pourront se connecter au portail partenaire dès leur rattachement.</p></div>
        </div>
        {added.length > 0 && (
          <ul className={styles.added} aria-label="Personnes rattachées">
            {added.map((item) => <li key={item.userId}><UserCheck size={16} aria-hidden="true" /><span><b>{item.name}</b> <small>· {item.text}</small></span></li>)}
          </ul>
        )}
        <ManagersStep
          company={company}
          memberIds={added.map((item) => item.userId)}
          cancelLabel={added.length ? "Terminer" : "Plus tard"}
          onCancel={onClose}
          onAdded={(item) => setAdded((current) => [...current, item])}
          onBusyChange={setBusy}
        />
      </Dialog>
    );
  }

  return (
    <Dialog title="Nouvelle entreprise" description="Zwanga crée l’espace de l’entreprise : il est actif dès sa création." busy={creating} onClose={onClose}>
      <form className={form.form} onSubmit={submit} noValidate>
        <div className={form.step}>
          <span className={form.stepNumber}>1</span>
          <div className={form.stepBody}>
            <div className={form.fieldGrid}>
              <label className={form.field}>Nom de l’entreprise
                <input value={displayName} onChange={(event) => { setDisplayName(event.target.value); setError(""); }} minLength={2} maxLength={160} autoComplete="off" disabled={creating} required autoFocus placeholder="Ex. Transco Kinshasa" />
                <span className={form.hint}>Affiché dans le portail partenaire.</span>
              </label>
              <label className={form.field}><span>Raison sociale <span className={styles.optional}>(facultatif)</span></span>
                <input value={legalName} onChange={(event) => { setLegalName(event.target.value); setError(""); }} minLength={2} maxLength={200} autoComplete="off" disabled={creating} placeholder="Ex. Transco SARL" />
                <span className={form.hint}>Telle qu’enregistrée au RCCM.</span>
              </label>
            </div>
          </div>
        </div>

        <div className={form.step}>
          <span className={form.stepNumber}>2</span>
          <div className={form.stepBody}>
            <fieldset className={form.roleField} disabled={creating}>
              <legend>Activités de l’entreprise</legend>
              <div className={form.resultList}>
                {ACTIVITIES.map((activity) => (
                  <label key={activity.value} className={form.result}>
                    <input
                      type="checkbox"
                      checked={activities.includes(activity.value)}
                      onChange={(event) => { setError(""); return setActivities((current) => event.target.checked ? [...current, activity.value] : current.filter((value) => value !== activity.value)); }}
                    />
                    <span className={form.resultMain}><strong>{activity.label}</strong><small>{activity.help}</small></span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </div>

        {error && <p role="alert" className={form.inlineAlert}>{error}</p>}

        <div className={form.dialogFooter}>
          <span className={form.selection}>Étape suivante : ses responsables</span>
          <div className={form.dialogActions}>
            <button type="button" className={shared.secondaryButton} disabled={creating} onClick={onClose}>Annuler</button>
            <button type="submit" className={shared.primaryButton} disabled={creating}>{creating ? "Création…" : "Créer l’entreprise"}</button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

/** Rattacher un responsable ou un gestionnaire a une entreprise existante. */
export function AddManagerDialog({ company, memberIds, onClose, onAdded }: { company: PartnerOrganization; memberIds: string[]; onClose: () => void; onAdded: (text: string) => void }) {
  const [busy, setBusy] = useState(false);
  const last = useRef<Added | null>(null);
  return (
    <Dialog title="Rattacher un gestionnaire" description={`À l’entreprise « ${company.displayName} ».`} busy={busy} onClose={onClose}>
      <ManagersStep
        company={company}
        memberIds={memberIds}
        onCancel={onClose}
        onAdded={(item) => { last.current = item; }}
        onDone={() => { if (last.current) onAdded(`${last.current.name} est rattaché à « ${company.displayName} » (${last.current.text.toLowerCase()}).`); onClose(); }}
        onBusyChange={setBusy}
      />
    </Dialog>
  );
}
