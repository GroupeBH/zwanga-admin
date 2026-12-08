"use client";

import { useEffect, useState } from "react";
import { UserX } from "lucide-react";

import {
  SMS_PERMISSIONS,
  useAddSmsOptOutMutation,
  useGetSmsOptOutsQuery,
  useRemoveSmsOptOutMutation,
  type SmsOptOut,
  type SmsServiceStatus,
} from "@/lib/features/smsMarketing/smsMarketingApi";
import { formatKinshasa, hasPermission, parsePhoneList } from "@/lib/features/smsMarketing/smsPresentation";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { notify, promptText } from "@/app/components/ui/Feedback";
import { Skeleton } from "@/app/components/ui/Skeleton";

import shared from "../styles/page.module.css";
import styles from "./sms.module.css";
import { Pagination } from "../stores/StorePagination";

const SOURCE_LABEL: Record<SmsOptOut["source"], string> = {
  link: "Lien dans un SMS",
  team: "Équipe Zwanga",
  support: "Demande au support",
};

/**
 * Les personnes qui ne veulent plus de SMS promotionnels. Elles continuent de
 * recevoir les SMS indispensables (codes de connexion, sécurité).
 */
export function OptOuts({ status }: { status: SmsServiceStatus }) {
  const [page, setPage] = useState(1);
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [phone, setPhone] = useState("");
  const [source, setSource] = useState<"team" | "support">("support");
  const [reason, setReason] = useState("");
  const list = useGetSmsOptOutsQuery({ page, limit: 25, ...(search ? { search } : {}) });
  const [add, adding] = useAddSmsOptOutMutation();
  const [remove, removing] = useRemoveSmsOptOutMutation();
  const canManage = hasPermission(status, SMS_PERMISSIONS.optOuts);
  const parsed = parsePhoneList(phone);
  const valid = parsed.valid.length === 1 && !parsed.invalid.length ? parsed.valid[0] : null;

  // La recherche part 400 ms après la dernière frappe.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typed.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [typed]);

  const submit = async () => {
    if (!valid || !reason.trim()) return;
    try {
      await add({ phone: valid, source, reason: reason.trim() }).unwrap();
      notify("Numéro désinscrit : il ne recevra plus de SMS promotionnels.", "success");
      setPhone("");
      setReason("");
    } catch (error) {
      notify(getApiErrorMessage(error, "La désinscription n’a pas pu être enregistrée."), "error");
    }
  };
  const resubscribe = async (item: SmsOptOut) => {
    const why = await promptText({
      title: "Réinscrire ce numéro ?",
      message: `${item.phone} recevra de nouveau les SMS promotionnels. Ne le faites qu’à la demande de la personne elle-même.`,
      label: "Comment la personne l’a-t-elle demandé ?",
      placeholder: "Appel au support du 27 novembre",
      confirmLabel: "Réinscrire",
      required: true,
    });
    if (!why?.trim()) return;
    try {
      await remove({ id: item.id, reason: why.trim() }).unwrap();
      notify("Numéro réinscrit.", "success");
    } catch (error) {
      notify(getApiErrorMessage(error, "La réinscription n’a pas pu être enregistrée."), "error");
    }
  };

  return (
    <>
      {canManage ? (
        <section className={shared.section} aria-labelledby="optout-add">
          <h2 id="optout-add">Désinscrire un numéro</h2>
          <p className={styles.muted}>
            Pour une personne qui le demande par téléphone, WhatsApp ou au support. Le lien présent dans chaque SMS le fait
            automatiquement.
          </p>
          <div className={shared.toolbar}>
            <label className={shared.filterField}>
              <span className={shared.filterLabel}>Numéro</span>
              <input type="tel" value={phone} placeholder="0812345678" onChange={(event) => setPhone(event.target.value)} />
            </label>
            <label className={shared.filterField}>
              <span className={shared.filterLabel}>Demande reçue par</span>
              <select value={source} onChange={(event) => setSource(event.target.value as "team" | "support")}>
                <option value="support">Le support</option>
                <option value="team">L’équipe Zwanga</option>
              </select>
            </label>
            <label className={`${shared.filterField} ${styles.grow}`}>
              <span className={shared.filterLabel}>Précision</span>
              <input type="text" maxLength={200} value={reason} placeholder="Appel du client le 27 novembre" onChange={(event) => setReason(event.target.value)} />
            </label>
            <button type="button" className={shared.primaryButton} disabled={!valid || !reason.trim() || adding.isLoading} onClick={() => void submit()}>
              <UserX size={16} aria-hidden="true" /> Désinscrire
            </button>
          </div>
          {phone.trim() && !valid ? <p className={styles.alertText}>Saisissez un seul numéro valide, par exemple 0812345678 ou +243812345678.</p> : null}
        </section>
      ) : null}

      <section className={shared.section} aria-labelledby="optout-list" aria-busy={list.isFetching}>
        <div className={styles.detailHead}>
          <div>
            <h2 id="optout-list">Numéros désinscrits</h2>
            <p className={styles.muted}>Ils sont exclus de toutes les campagnes, même d’une liste nominative.</p>
          </div>
          <label className={shared.filterField}>
            <span className={shared.filterLabel}>Rechercher</span>
            <input type="search" value={typed} placeholder="Numéro ou nom" onChange={(event) => setTyped(event.target.value)} />
          </label>
        </div>
        {list.error ? (
          <p role="alert" className={styles.alert}>{getApiErrorMessage(list.error, "Liste indisponible pour le moment.")}</p>
        ) : !list.currentData ? (
          <Skeleton height={200} radius="var(--radius-md)" />
        ) : !list.currentData.items.length ? (
          <p className={styles.muted}>{search ? "Aucun numéro désinscrit ne correspond." : "Personne ne s’est désinscrit pour le moment."}</p>
        ) : (
          <>
            <div className={shared.tableWrapper}>
              <table className={shared.table}>
                <thead>
                  <tr><th>Numéro</th><th>Comment</th><th>Date</th>{canManage ? <th /> : null}</tr>
                </thead>
                <tbody>
                  {list.currentData.items.map((item) => (
                    <tr key={item.id}>
                      <td>{item.phone}<span className={styles.cellSub}>{item.name ?? "Compte inconnu"}</span></td>
                      <td>
                        {SOURCE_LABEL[item.source]}
                        <span className={styles.cellSub}>
                          {item.source === "link" ? (item.campaignName ? `Campagne « ${item.campaignName} »` : "") : [item.createdBy?.name, item.reason].filter(Boolean).join(" · ")}
                        </span>
                      </td>
                      <td>{formatKinshasa(item.createdAt)}</td>
                      {canManage ? (
                        <td>
                          <button type="button" className={shared.secondaryButton} disabled={removing.isLoading} onClick={() => void resubscribe(item)}>Réinscrire</button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination total={list.currentData.total} page={page} limit={25} onPage={setPage} unit="numéro" />
          </>
        )}
      </section>
    </>
  );
}
