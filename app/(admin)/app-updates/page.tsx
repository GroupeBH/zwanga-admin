"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { BellRing, CheckCircle2, ExternalLink, Megaphone, RefreshCw, Smartphone, Store, Undo2 } from "lucide-react";

import {
  useDispatchAppReleaseMutation,
  useGetAppReleasesQuery,
  useGetAppUpdateStatusQuery,
  usePublishAppReleaseMutation,
  useWithdrawAppReleaseMutation,
  type AppRelease,
} from "@/lib/features/appUpdates/appUpdatesApi";
import { updateDeliveryMessage } from "@/lib/features/appUpdates/delivery";
import {
  APP_PLATFORM,
  activeRelease,
  checkNewRelease,
  displayBuild,
  releaseName,
  releaseStatus,
  type AppPlatform,
} from "@/lib/features/appUpdates/releaseState";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { Skeleton } from "@/app/components/ui/Skeleton";

import shared from "../styles/page.module.css";
import styles from "./page.module.css";
import { UpdateCampaigns } from "./UpdateCampaigns";

const PLATFORMS: AppPlatform[] = ["android", "ios"];
const formatDate = (value: string) =>
  Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }) : "—";

export default function AppUpdatesPage() {
  const service = useGetAppUpdateStatusQuery(undefined, { refetchOnFocus: true, refetchOnReconnect: true });
  const enabled = service.data?.enabled === true;
  const releases = useGetAppReleasesQuery(undefined, { skip: !enabled, pollingInterval: 15_000, skipPollingIfUnfocused: true });
  const list = releases.data ?? [];
  const [platform, setPlatform] = useState<AppPlatform>("android");
  const form = useRef<HTMLElement>(null);

  const announce = (value: AppPlatform) => {
    setPlatform(value);
    form.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className={shared.page}>
      <header className={styles.header}>
        <div>
          <h1>Mises à jour de l’application</h1>
          <p className={shared.mutedText}>
            Quand une nouvelle version est en ligne sur Google Play ou l’App Store, prévenez les personnes qui ont encore
            une ancienne version : un message s’affiche dans l’app et une notification leur est envoyée.
          </p>
        </div>
        <Link className={shared.secondaryButton} href="/stores?tab=versions">
          <Store size={16} aria-hidden="true" />
          Versions sur les stores
        </Link>
      </header>

      <ol className={styles.steps} aria-label="Comment ça marche">
        <li>
          <span>1</span>
          <div>
            <strong>Publier sur le store</strong>
            <small>L’équipe technique met la version en ligne sur Google Play ou l’App Store.</small>
          </div>
        </li>
        <li>
          <span>2</span>
          <div>
            <strong>Annoncer ici</strong>
            <small>
              {service.data?.automaticFromStores
                ? "Les versions importées des stores sont annoncées automatiquement. Vous pouvez aussi l’annoncer à la main."
                : "Indiquez le numéro de version une fois qu’elle est téléchargeable par tous."}
            </small>
          </div>
        </li>
        <li>
          <span>3</span>
          <div>
            <strong>Les utilisateurs sont prévenus</strong>
            <small>Seuls les appareils avec une version plus ancienne reçoivent le message.</small>
          </div>
        </li>
      </ol>

      {service.isLoading ? (
        <Skeleton height={180} radius="var(--radius-lg)" />
      ) : service.error ? (
        <div role="alert" className={styles.alert}>
          <p>{getApiErrorMessage(service.error, "Impossible de vérifier le service des annonces.")}</p>
          <button type="button" className={shared.secondaryButton} onClick={() => void service.refetch()}>
            <RefreshCw size={14} aria-hidden="true" />
            Réessayer
          </button>
        </div>
      ) : !enabled ? (
        <section className={styles.notice} role="status">
          <h2>Les annonces de mise à jour sont désactivées</h2>
          <p>
            Le serveur n’envoie pas encore ces messages. Demandez à l’équipe technique d’activer le réglage
            <code> APP_UPDATES_ENABLED </code> du backend puis de redémarrer le service. Rien ne peut être envoyé d’ici là.
          </p>
          <button type="button" className={shared.secondaryButton} onClick={() => void service.refetch()}>
            Vérifier à nouveau
          </button>
        </section>
      ) : (
        <>
          <section className={styles.block} aria-labelledby="current-title">
            <div className={shared.sectionHeader}>
              <div>
                <h2 id="current-title">En ce moment</h2>
                <p className={shared.mutedText}>Une seule annonce est active par plateforme : la plus récente remplace la précédente.</p>
              </div>
              <button type="button" className={shared.secondaryButton} disabled={releases.isFetching} onClick={() => void releases.refetch()}>
                <RefreshCw size={14} aria-hidden="true" />
                {releases.isFetching ? "Actualisation…" : "Actualiser"}
              </button>
            </div>
            {releases.error ? (
              <p role="alert" className={styles.alert}>{getApiErrorMessage(releases.error, "Impossible de charger les annonces.")}</p>
            ) : releases.isLoading ? (
              <Skeleton height={150} radius="var(--radius-lg)" />
            ) : (
              <div className={styles.platformGrid}>
                {PLATFORMS.map((item) => (
                  <PlatformCard key={item} platform={item} release={activeRelease(item, list)} onAnnounce={() => announce(item)} />
                ))}
              </div>
            )}
          </section>

          <section ref={form} className={styles.block} aria-labelledby="publish-title">
            <ReleaseForm platform={platform} onPlatform={setPlatform} releases={list} listReady={!!releases.data} />
          </section>

          <UpdateCampaigns releases={list} />

          <section className={styles.block} aria-labelledby="history-title">
            <h2 id="history-title">Historique des annonces</h2>
            {!list.length ? (
              <p className={shared.emptyState}>{releases.isFetching ? "Chargement…" : "Aucune version annoncée pour le moment."}</p>
            ) : (
              <div className={shared.tableWrapper}>
                <table className={shared.table}>
                  <thead>
                    <tr>
                      <th>Version</th>
                      <th>Annoncée le</th>
                      <th>Origine</th>
                      <th>État</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((release) => {
                      const status = releaseStatus(release, list);
                      return (
                        <tr key={release.id}>
                          <td>
                            <strong>{releaseName(release)}</strong>
                            {release.notes ? <small className={styles.rowNote}>{release.notes}</small> : null}
                          </td>
                          <td>{formatDate(release.publishedAt)}</td>
                          <td>{release.source === "store" ? "Import automatique du store" : "Annonce manuelle"}</td>
                          <td>
                            <span className={`${shared.badge} ${status.tone === "success" ? shared.badgeSuccess : status.tone === "warning" ? shared.badgeWarning : ""}`}>
                              {status.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function PlatformCard({ platform, release, onAnnounce }: { platform: AppPlatform; release: AppRelease | null; onAnnounce: () => void }) {
  const [dispatch, dispatching] = useDispatchAppReleaseMutation();
  const [withdraw, withdrawing] = useWithdrawAppReleaseMutation();
  const lock = useRef(false);
  const info = APP_PLATFORM[platform];
  const busy = dispatching.isLoading || withdrawing.isLoading;

  const resend = async () => {
    if (!release || lock.current) return;
    lock.current = true;
    try {
      notify(updateDeliveryMessage(await dispatch(release.id).unwrap()), "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "Impossible de préparer les notifications."), "error");
    } finally {
      lock.current = false;
    }
  };
  const remove = async () => {
    if (!release || lock.current) return;
    const confirmed = await confirmAction({
      title: `Retirer l’annonce ${info.label} ${release.version} ?`,
      message: "Le message de mise à jour ne s’affichera plus dans l’app. Les notifications déjà reçues ne peuvent pas être rappelées.",
      confirmLabel: "Retirer l’annonce",
      tone: "danger",
    });
    if (!confirmed) return;
    lock.current = true;
    try {
      await withdraw(release.id).unwrap();
      notify("Annonce retirée.", "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "Impossible de retirer l’annonce."), "error");
    } finally {
      lock.current = false;
    }
  };

  return (
    <article className={`${styles.platformCard} ${release ? styles.platformActive : ""}`}>
      <header>
        <Smartphone size={18} aria-hidden="true" />
        <strong>{info.label}</strong>
        <span>{info.store}</span>
      </header>
      {release ? (
        <>
          <p className={styles.bigVersion}>
            {release.version}
            <small>build {displayBuild(release.build)}</small>
          </p>
          <p className={shared.mutedText}>
            <CheckCircle2 size={14} aria-hidden="true" /> Annoncée le {formatDate(release.publishedAt)}
            {release.source === "store" ? " · import automatique" : ""}
          </p>
          <div className={styles.cardActions}>
            <button type="button" className={shared.secondaryButton} disabled={busy} onClick={() => void resend()}
              title="Prépare les notifications pour les appareils qui n’ont pas encore été prévenus. Aucun doublon n’est envoyé.">
              <BellRing size={14} aria-hidden="true" />
              {dispatching.isLoading ? "Préparation…" : "Relancer les notifications"}
            </button>
            <button type="button" className={shared.secondaryButton} disabled={busy} onClick={() => void remove()}>
              <Undo2 size={14} aria-hidden="true" />
              Retirer
            </button>
          </div>
        </>
      ) : (
        <>
          <p className={styles.noRelease}>Aucune annonce active</p>
          <p className={shared.mutedText}>Les utilisateurs {info.label} ne voient aucun message de mise à jour.</p>
          <div className={styles.cardActions}>
            <button type="button" className={shared.secondaryButton} onClick={onAnnounce}>
              <Megaphone size={14} aria-hidden="true" />
              Annoncer une version
            </button>
          </div>
        </>
      )}
    </article>
  );
}

function ReleaseForm({ platform, onPlatform, releases, listReady }: {
  platform: AppPlatform;
  onPlatform: (platform: AppPlatform) => void;
  releases: AppRelease[];
  listReady: boolean;
}) {
  const [publish, publishing] = usePublishAppReleaseMutation();
  const [version, setVersion] = useState("");
  const [build, setBuild] = useState("");
  const [notes, setNotes] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [failure, setFailure] = useState("");
  const lock = useRef(false);
  const info = APP_PLATFORM[platform];
  const current = activeRelease(platform, releases);
  const check = checkNewRelease({ platform, version, build }, releases);
  const problem =
    check.kind === "invalid"
      ? check.field === "version"
        ? "Le numéro de version doit ressembler à 1.5.0 (chiffres séparés par des points)."
        : "Le numéro de build doit être un nombre, par ex. 42."
      : check.kind === "duplicate"
        ? check.release.available
          ? `Cette version est déjà annoncée depuis le ${formatDate(check.release.publishedAt)}. Utilisez « Relancer les notifications » si besoin.`
          : "Cette version a déjà été annoncée puis retirée ou remplacée : elle ne peut pas être annoncée de nouveau."
        : check.kind === "older"
          ? `Une version plus récente a déjà été annoncée (${releaseName(check.release)}). Vérifiez les numéros saisis.`
          : "";
  const ready = check.kind === "ok" && confirmed && !publishing.isLoading;
  const edit = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setConfirmed(false);
    setFailure("");
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready || lock.current) return;
    const confirmedSend = await confirmAction({
      title: `Annoncer ${info.label} ${version.trim()} ?`,
      message: `Les utilisateurs ${info.label} qui ont une version plus ancienne verront un message de mise à jour dans l’app et recevront une notification.`,
      confirmLabel: "Annoncer la mise à jour",
    });
    if (!confirmedSend) return;
    lock.current = true;
    setFailure("");
    try {
      const release = await publish({ platform, version: version.trim(), build: build.trim(), notes: notes.trim(), storeAvailabilityConfirmed: true }).unwrap();
      notify(
        release.available
          ? `Mise à jour annoncée. ${updateDeliveryMessage(release.dispatch)}`
          : "Cette version avait déjà été retirée : aucune annonce n’a été envoyée.",
        release.available ? "success" : "info",
      );
      setVersion("");
      setBuild("");
      setNotes("");
      setConfirmed(false);
    } catch (error) {
      setFailure(getApiErrorMessage(error, "Impossible d’enregistrer l’annonce. Réessayez : la même version ne sera pas annoncée deux fois."));
    } finally {
      lock.current = false;
    }
  };

  return (
    <form onSubmit={submit} className={styles.form}>
      <div>
        <h2 id="publish-title">Annoncer une nouvelle version</h2>
        <p className={shared.mutedText}>Cette action ne publie rien sur les stores : elle prévient les utilisateurs d’une version déjà disponible.</p>
      </div>

      <fieldset className={styles.choice} disabled={publishing.isLoading}>
        <legend>Plateforme</legend>
        {PLATFORMS.map((item) => {
          const active = activeRelease(item, releases);
          return (
            <label key={item} className={item === platform ? styles.choiceActive : undefined}>
              <input type="radio" name="platform" value={item} checked={item === platform} onChange={() => edit(onPlatform)(item)} />
              <strong>{APP_PLATFORM[item].label} · {APP_PLATFORM[item].store}</strong>
              <small>{active ? `Actuellement annoncée : ${active.version} (build ${displayBuild(active.build)})` : "Aucune version annoncée"}</small>
            </label>
          );
        })}
      </fieldset>

      <fieldset className={styles.fields} disabled={publishing.isLoading}>
        <div className={styles.grid}>
          <label className={check.kind === "invalid" && check.field === "version" ? styles.invalid : undefined}>
            <span>Numéro de version <em aria-hidden="true">*</em></span>
            <input value={version} maxLength={32} inputMode="decimal" placeholder={current ? `après ${current.version}` : "1.5.0"} onChange={(event) => edit(setVersion)(event.target.value)} />
            <small>Celui affiché sur la fiche du store, par ex. 1.5.0.</small>
          </label>
          <label className={check.kind === "invalid" && check.field === "build" ? styles.invalid : undefined}>
            <span>Numéro de build <em aria-hidden="true">*</em></span>
            <input value={build} maxLength={32} inputMode="numeric" placeholder={platform === "ios" ? "12" : "42"} onChange={(event) => edit(setBuild)(event.target.value)} />
            <small>{info.buildHint}</small>
          </label>
        </div>
        <label>
          <span>Nouveautés à montrer aux utilisateurs</span>
          <textarea value={notes} maxLength={500} rows={3} placeholder="Ex. : Paiement plus rapide et corrections de bugs." onChange={(event) => edit(setNotes)(event.target.value)} />
          <small className={styles.counter}>{notes.length} / 500 · facultatif</small>
        </label>

        {problem ? <p role="alert" className={styles.alert}>{problem}</p> : null}
        {!listReady ? <p className={shared.mutedText}>L’historique n’est pas chargé : le serveur vérifiera lui-même que la version est nouvelle.</p> : null}

        <div className={styles.preview} aria-label="Aperçu dans l’application">
          <span className={styles.previewLabel}>Aperçu dans l’app</span>
          <div className={styles.previewCard}>
            <strong>Nouvelle version disponible</strong>
            <p>Zwanga {version.trim() || "x.y.z"} est disponible sur {info.store}.</p>
            {notes.trim() ? <p className={styles.previewNotes}>{notes.trim()}</p> : null}
            <span className={styles.previewButton}>Mettre à jour</span>
          </div>
        </div>

        <a className={styles.storeLink} href={info.url} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={14} aria-hidden="true" />
          Vérifier que la version est en ligne sur {info.store}
        </a>
        <label className={styles.confirm}>
          <input type="checkbox" checked={confirmed} disabled={check.kind !== "ok"} onChange={(event) => setConfirmed(event.target.checked)} />
          <span>Je confirme que cette version est téléchargeable par tous les utilisateurs {info.label}, sans déploiement progressif en cours.</span>
        </label>
        {failure ? <p role="alert" className={styles.alert}>{failure}</p> : null}
        <button className={shared.primaryButton} disabled={!ready} type="submit">
          <Megaphone size={16} aria-hidden="true" />
          {publishing.isLoading ? "Enregistrement…" : "Annoncer la mise à jour"}
        </button>
      </fieldset>
    </form>
  );
}
