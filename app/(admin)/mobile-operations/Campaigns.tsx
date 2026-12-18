"use client";
import { canAccessMarketing, isMarketingManager } from "@/lib/features/auth/adminRoles";
import { clearCampaignTarget, readTarget } from "@/lib/features/marketing/marketing";
import { TargetFields, TargetLabel } from "../marketing/TargetFields";
import { useRef, useState } from "react";
import { useGetCurrentUserProfileQuery } from "@/lib/features/profile/profileApi";
import {
  useGetMobileCampaignsQuery,
  useSaveMobileCampaignMutation,
  useGetMobileCampaignPreviewQuery,
  useGetMobileCampaignStatsQuery,
  useActOnMobileCampaignMutation,
  type MobileCampaign,
  type CampaignInput,
} from "@/lib/features/mobileOperations/mobileOperationsApi";
import {
  campaignActions,
  createRequestIntent,
  dateLabel,
  isoDateTime,
  localDateTime,
  numberLabel,
  stateLabel,
} from "@/lib/features/mobileOperations/mobilePresentation";
import { DataTable, Field, Pager, QueryState, useOperation } from "./ui";
import shared from "../styles/page.module.css";

import { confirmAction } from "@/app/components/ui/Feedback";

const kinds = {
  information: "Information",
  signup: "Inscription",
  feature: "Fonctionnalité",
  update: "Mise à jour",
  maintenance: "Maintenance",
  operational: "Opérationnel",
  marketing: "Marketing",
};
const populations = {
  all: "Toutes les installations",
  anonymous: "Sans compte",
  linked: "Compte associé",
  driver: "Conducteurs",
  passenger: "Passagers",
};

function CampaignAudience({ audience }: { audience: CampaignInput["audience"] }) {
  return (
    <>
      {audience.environment} · {audience.platform ?? "Android et iOS"} · {populations[audience.population]}
      <TargetLabel target={audience} />
      {audience.belowBuild ? ` · build < ${audience.belowBuild}` : ""}
      {audience.inactiveDays ? ` · inactivité ≥ ${audience.inactiveDays} jours` : ""}
    </>
  );
}

function CampaignForm({
  campaign,
  saved,
  close,
}: {
  campaign?: MobileCampaign;
  saved: (id: string) => void;
  close: () => void;
}) {
  const {data:profile}=useGetCurrentUserProfileQuery();
  const manager=isMarketingManager(profile?.user.role);
  const canSegment=canAccessMarketing(profile?.user.role);
  const [title, setTitle] = useState(campaign?.title ?? ""),
    [body, setBody] = useState(campaign?.body ?? "");
  const [kind, setKind] = useState<CampaignInput["kind"]>(
    campaign?.kind ?? (manager?"marketing":"information"),
  );
  const [audience, setAudience] = useState<CampaignInput["audience"]>(
    ()=>{
      if(campaign) return campaign.audience;
      const transfer = canSegment && typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("nouvelle") === "1";
      const target = transfer ? readTarget(window.location.search) : null;
      return {environment:"staging",population:target?.role??(target?"linked":"all"),
        segment:target?.segment,zoneId:target?.zoneId};
    },
  );
  const promotional= !["update","maintenance","operational"].includes(kind);
  const [expiresAt, setExpiresAt] = useState(() =>
    localDateTime(
      campaign?.expiresAt ?? new Date(Date.now() + 86400000).toISOString(),
    ),
  );
  const intent = useRef(createRequestIntent()),
    [save] = useSaveMobileCampaignMutation(),
    op = useOperation();
  return (
    <section className={shared.section}>
      <h2>{campaign ? "Modifier la campagne" : "Nouveau brouillon"}</h2>
      <p>
        Un autre administrateur devra approuver. Aucun message n’est envoyé lors
        de l’enregistrement.
      </p>
      {op.notice}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void op.run(async () => {
            const expiry = isoDateTime(expiresAt);
            if (
              Date.parse(expiry) <= Date.now() ||
              Date.parse(expiry) > Date.now() + 30 * 86400000
            )
              throw new Error(
                "L’expiration doit être dans les 30 prochains jours.",
              );
            if (audience.belowBuild && !audience.platform)
              throw new Error(
                "Choisissez une plateforme pour le seuil de build.",
              );
            const values = {
              title: title.trim(),
              body: body.trim(),
              kind,
              audience,
              expiresAt: expiry,
            };
            const key = JSON.stringify(values);
            const result = await save({
              ...values,
              id: campaign?.id ?? intent.current.id(key),
              ...(campaign ? { revision: campaign.revision } : {}),
            }).unwrap();
            intent.current.complete(key);
            saved(result.id);
          }, "Brouillon enregistré.");
        }}
      >
        <fieldset disabled={op.busy} className={shared.section}>
          <div className={shared.toolbar}>
            <Field label="Titre">
              <input
                required
                minLength={3}
                maxLength={90}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </Field>
            <Field label="Type">
              <select
                value={kind}
                onChange={(e) =>
                  setKind(e.target.value as CampaignInput["kind"])
                }
              >
                {Object.entries(kinds).filter(([key])=>!manager||!["update","operational","maintenance"].includes(key)).map(([value, label]) => (
                  <option key={value} value={value} disabled={!!(audience.segment||audience.zoneId) && ["update","maintenance","operational"].includes(value)}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Plateforme">
              <select
                value={audience.platform ?? ""}
                onChange={(e) =>
                  setAudience({
                    ...audience,
                    platform:
                      (e.target.value as "android" | "ios") || undefined,
                    belowBuild: e.target.value
                      ? audience.belowBuild
                      : undefined,
                  })
                }
              >
                <option value="">Android et iOS</option>
                <option value="android">Android</option>
                <option value="ios">iOS</option>
              </select>
            </Field>
            <Field label="Environnement ciblé">
              <select
                value={audience.environment}
                onChange={(e) =>
                  setAudience({
                    ...audience,
                    environment: e.target
                      .value as CampaignInput["audience"]["environment"],
                  })
                }
              >
                <option value="staging">Staging</option>
                <option value="development">Développement</option>
                <option value="production">Production</option>
              </select>
            </Field>
            <Field label="Population">
              <select
                value={audience.population}
                onChange={(e) =>
                  setAudience({
                    ...audience,
                    population: e.target
                      .value as CampaignInput["audience"]["population"],
                  })
                }
              >
                {Object.entries(populations).map(([v, l]) => (
                  <option key={v} value={v} disabled={v==="anonymous" && !!(audience.segment||audience.zoneId)}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Build inférieur à (facultatif)">
              <input
                disabled={!audience.platform}
                maxLength={32}
                pattern="[0-9]+(\.[0-9]+)*"
                value={audience.belowBuild ?? ""}
                onChange={(e) =>
                  setAudience({
                    ...audience,
                    belowBuild: e.target.value || undefined,
                  })
                }
              />
            </Field>
            <Field label="Inactivité minimum (jours, facultatif)">
              <input
                type="number"
                min={1}
                max={365}
                value={audience.inactiveDays ?? ""}
                onChange={(e) =>
                  setAudience({
                    ...audience,
                    inactiveDays: e.target.value
                      ? Number(e.target.value)
                      : undefined,
                  })
                }
              />
            </Field>
            <Field label="Expiration (heure locale)">
              <input
                type="datetime-local"
                required
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
              />
            </Field>
          </div>
          {canSegment && promotional && audience.population!=="anonymous" &&
            <TargetFields value={audience} change={next=>setAudience({...audience,...next,
              population:audience.population==="all"&&(next.segment||next.zoneId)?"linked":audience.population})}/>}
          <Field label="Message">
            <textarea
              required
              minLength={3}
              maxLength={300}
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </Field>
          {campaign && (
            <p>
              La modification retire l’approbation précédente et remet la
              campagne en brouillon.
            </p>
          )}
          <div className={shared.toolbar}>
            <button className={shared.primaryButton}>
              Enregistrer le brouillon
            </button>
            <button
              type="button"
              className={shared.secondaryButton}
              onClick={close}
            >
              Annuler
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
function CampaignDetail({
  id,
  permissions,
  sendingEnabled,
  edit,
  close,
}: {
  id: string;
  permissions: string[];
  sendingEnabled: boolean;
  edit: (c: MobileCampaign) => void;
  close: () => void;
}) {
  const detail = useGetMobileCampaignPreviewQuery(id, {
    refetchOnMountOrArgChange: true,
  });
  const stats = useGetMobileCampaignStatsQuery(id, {
    pollingInterval: 15000,
    skipPollingIfUnfocused: true,
  });
  const { data: profile } = useGetCurrentUserProfileQuery();
  const [action] = useActOnMobileCampaignMutation(),
    op = useOperation(),
    [scheduledAt, setScheduledAt] = useState("");
  const campaign = detail.currentData?.campaign;
  const allowed = campaign
    ? campaignActions(campaign, permissions, profile?.user.id, sendingEnabled)
    : null;
  const busy = op.busy || detail.isFetching || !!detail.error;
  const act = async (kind: "approve" | "launch" | "cancel") => {
    if (!campaign || !allowed?.[kind] || busy) return;
    const message = kind === "cancel" ? (
      "Annuler les prochains envois ? Les notifications déjà transmises ne peuvent pas être rappelées."
    ) : (
      <>
        {kind === "approve"
          ? `Approuver « ${campaign.title} » pour cette audience ?`
          : `Envoyer « ${campaign.title} » ${scheduledAt ? "à la date choisie" : "maintenant"} ?`}
        <br />
        <CampaignAudience audience={campaign.audience} />
        {kind === "launch" && <><br />Les messages transmis ne peuvent pas être rappelés.</>}
      </>
    );
    if (!(await confirmAction({ message }))) return;
    void op.run(
      async () => {
        const at =
          kind === "launch" && scheduledAt
            ? isoDateTime(scheduledAt)
            : undefined;
        if (
          at &&
          (Date.parse(at) <= Date.now() ||
            Date.parse(at) >= Date.parse(campaign.expiresAt))
        )
          throw new Error(
            "Planifiez l’envoi dans le futur et avant l’expiration.",
          );
        await action({
          id,
          action: kind,
          revision: campaign.revision,
          confirmed: true,
          ...(at ? { scheduledAt: at } : {}),
        }).unwrap();
      },
      kind === "launch"
        ? "Campagne planifiée. Le suivi indique l’avancement réel des envois."
        : "Modification enregistrée.",
    );
  };
  return (
    <section className={shared.section}>
      <header className={shared.sectionHeader}>
        <h2>Détail de la campagne</h2>
        <button
          disabled={op.busy}
          className={shared.secondaryButton}
          onClick={close}
        >
          Fermer
        </button>
      </header>
      <QueryState
        loading={detail.isFetching}
        error={detail.error}
        retry={detail.refetch}
      />
      {op.notice}
      {campaign && (
        <>
          <h3>{campaign.title}</h3>
          <p style={{ whiteSpace: "pre-wrap" }}>{campaign.body}</p>
          <p>
            {stateLabel(campaign.state)} · Révision {campaign.revision} ·{" "}
            {kinds[campaign.kind]} · Expire le {dateLabel(campaign.expiresAt)}
          </p>
          <p>
            <CampaignAudience audience={campaign.audience} />
          </p>
          <p>
            Estimation actuelle :{" "}
            {numberLabel(detail.currentData?.eligibleInstallations)}{" "}
            installations. Le consentement et l’éligibilité sont revérifiés au
            moment de l’envoi.
          </p>
          <div className={shared.toolbar}>
            <button
              className={shared.secondaryButton}
              disabled={busy}
              onClick={() => detail.refetch()}
            >
              Actualiser l’estimation et l’état
            </button>
            {allowed?.edit && (
              <button
                className={shared.secondaryButton}
                disabled={busy}
                onClick={() => edit(campaign)}
              >
                Modifier le brouillon
              </button>
            )}
            {allowed?.approve && (
              <button
                className={shared.secondaryButton}
                disabled={busy}
                onClick={() => act("approve")}
              >
                Approuver
              </button>
            )}
            {allowed?.launch && (
              <>
                <Field label="Planifier (vide = maintenant)">
                  <input
                    type="datetime-local"
                    value={scheduledAt}
                    disabled={busy}
                    onChange={(e) => setScheduledAt(e.target.value)}
                  />
                </Field>
                <button
                  className={shared.primaryButton}
                  disabled={busy}
                  onClick={() => act("launch")}
                >
                  Confirmer l’envoi
                </button>
              </>
            )}
            {allowed?.cancel && (
              <button
                className={shared.secondaryButton}
                disabled={busy}
                onClick={() => act("cancel")}
              >
                Annuler la campagne
              </button>
            )}
          </div>
          {campaign.state === "draft" &&
            campaign.createdBy === profile?.user.id && (
              <p className={shared.helpText}>
                Un autre administrateur disposant du droit d’approbation doit
                valider ce brouillon, y compris pour un Super Admin.
              </p>
            )}
        </>
      )}
      <h3>Suivi des notifications</h3>
      <QueryState
        loading={stats.isFetching}
        error={stats.error}
        retry={stats.refetch}
      />
      {stats.currentData && (
        <DataTable
          columns={["Indicateur", "Nombre"]}
          rows={(
            [
              ["Notifications créées", stats.currentData.queued],
              [
                "Acceptées par le fournisseur",
                stats.currentData.providerAccepted,
              ],
              ["Échecs enregistrés", stats.currentData.failed],
              ["Envois écartés", stats.currentData.suppressed],
              ["Échecs permanents", stats.currentData.permanentFailures],
              ["Jetons invalides", stats.currentData.invalidTokens],
              [
                "Ouvertures signalées par l’app",
                stats.currentData.instrumentedOpens,
              ],
              ["Livrées au téléphone", null],
              ["Lues par une personne", null],
            ] as const
          ).map(([label, value]) => ({
            key: label,
            cells: [label, numberLabel(value)],
          }))}
        />
      )}
      <p className={shared.helpText}>
        « Acceptée par le fournisseur » ne signifie pas reçue ou lue. «
        Traitement terminé » signifie que le parcours des destinataires est
        terminé, pas que tous les téléphones ont reçu le message.
      </p>
    </section>
  );
}
export function MobileCampaignsPanel({
  permissions,
  sendingEnabled,
}: {
  permissions: string[];
  sendingEnabled: boolean;
}) {
  const [page, setPage] = useState(1),
    [selected, setSelected] = useState(""),
    [form, setForm] = useState<MobileCampaign | "new" | "invalid" | null>(()=>{
      if(typeof window==="undefined" || !permissions.includes("mobile.campaigns.create"))return null;
      const params=new URLSearchParams(window.location.search);
      if (params.get("nouvelle") !== "1") return null;
      return readTarget(window.location.search) ? "new" : "invalid";
    });
  const closeForm = () => {
    clearCampaignTarget();
    setForm(null);
  };
  const q = useGetMobileCampaignsQuery(
    { page, limit: 25 },
    { pollingInterval: 15000, skipPollingIfUnfocused: true },
  );
  return (
    <>
      {!sendingEnabled && (
        <p className={shared.helpText}>
          L’envoi est désactivé côté serveur (MOBILE_CAMPAIGNS_ENABLED). Les
          brouillons restent disponibles.
        </p>
      )}
      <section className={shared.section}>
        <header className={shared.sectionHeader}>
          <h2>Campagnes mobiles</h2>
          {permissions.includes("mobile.campaigns.create") && (
            <button
              className={shared.primaryButton}
              disabled={!!form}
              onClick={() => {
                setForm("new");
                setSelected("");
              }}
            >
              Nouveau brouillon
            </button>
          )}
        </header>
        <QueryState loading={q.isFetching} error={q.error} retry={q.refetch} />
        {q.currentData && (
          <>
            <DataTable
              columns={["Campagne", "Cible", "État", "Expiration", "Action"]}
              rows={q.currentData.items.map((c) => ({
                key: c.id,
                cells: [
                  c.title,
                  `${c.audience.environment} · ${c.audience.platform ?? "Android et iOS"} · ${populations[c.audience.population]}`,
                  stateLabel(c.state),
                  dateLabel(c.expiresAt),
                  <button
                    key="detail"
                    disabled={!!form}
                    className={shared.secondaryButton}
                    onClick={() => setSelected(c.id)}
                  >
                    Consulter
                  </button>,
                ],
              }))}
            />
            <Pager
              page={page}
              more={q.currentData.items.length === 25}
              busy={q.isFetching || !!form}
              change={setPage}
            />
          </>
        )}
      </section>
      {form === "invalid" && (
        <p role="alert">
          Critères d’audience invalides.{" "}
          <button type="button" className={shared.secondaryButton} onClick={closeForm}>
            Retour aux campagnes
          </button>
        </p>
      )}
      {form && form !== "invalid" && permissions.includes("mobile.campaigns.create") && (
        <CampaignForm
          key={typeof form === "string" ? form : `${form.id}/${form.revision}`}
          campaign={typeof form === "string" ? undefined : form}
          close={closeForm}
          saved={(id) => {
            closeForm();
            setSelected(id);
          }}
        />
      )}
      {selected && !form && (
        <CampaignDetail
          key={selected}
          id={selected}
          permissions={permissions}
          sendingEnabled={sendingEnabled}
          edit={(c) => setForm(c)}
          close={() => setSelected("")}
        />
      )}
    </>
  );
}
