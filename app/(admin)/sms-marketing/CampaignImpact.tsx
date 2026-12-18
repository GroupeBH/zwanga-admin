import { useRef } from "react";
import { confirmAction, notify } from "@/app/components/ui/Feedback";
import { getApiErrorMessage } from "@/lib/utils/apiErrors";
import { createRequestIntent } from "@/lib/features/mobileOperations/mobilePresentation";
import { numberFr as n, percent } from "@/lib/features/marketing/marketing";
import { useSmsPerformanceQuery } from "@/lib/features/marketing/marketingApi";
import { useTestSmsCampaignMutation, type SmsCampaign } from "@/lib/features/smsMarketing/smsMarketingApi";
import { QueryState } from "../marketing/Shared";
import shared from "../styles/page.module.css";
import styles from "./sms.module.css";

export function CampaignImpact({ id, live }: { id: string; live: boolean }) {
  const query = useSmsPerformanceQuery(id, {
    refetchOnMountOrArgChange: true,
    pollingInterval: live ? 30000 : 0,
    skipPollingIfUnfocused: true,
  });
  const data = query.currentData;
  return (
    <section className={shared.section}>
      <div className={styles.detailHead}>
        <h2>Trajets dans les 7 jours après lancement</h2>
        <button
          type="button"
          className={shared.secondaryButton}
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          Actualiser
        </button>
      </div>
      {query.error || !data ? (
        <QueryState query={query} />
      ) : (
        <>
          <dl className={styles.stats}>
            <div>
              <dt>Groupe ciblé</dt>
              <dd>
                {n(data.conversions)} / {n(data.assigned)} · {percent(data.conversionPercent)}
              </dd>
            </div>
            {data.controls > 0 && (
              <div>
                <dt>Groupe témoin</dt>
                <dd>
                  {n(data.controlConversions)} / {n(data.controls)} · {percent(data.controlPercent)}
                </dd>
              </div>
            )}
            {data.differencePoints !== null && (
              <div>
                <dt>Écart en points</dt>
                <dd>
                  {data.differencePoints > 0 ? "+" : ""}
                  {n(data.differencePoints)}
                </dd>
              </div>
            )}
          </dl>
          <p className={styles.muted}>
            {!data.mature && "Résultats provisoires. "}Les conversions comptent les personnes ayant terminé au
            moins un trajet, y compris celles dont le SMS a échoué.
          </p>
        </>
      )}
    </section>
  );
}

export function PausedTest({ campaign, disabled }: { campaign: SmsCampaign; disabled: boolean }) {
  const [send, testing] = useTestSmsCampaignMutation();
  const intent = useRef(createRequestIntent());
  async function test() {
    const key = campaign.id + ":" + campaign.revision;
    if (
      !(await confirmAction({
        title: "Tester la campagne suspendue ?",
        message: "Ce test envoie un SMS à votre propre numéro et consomme du crédit.",
        confirmLabel: "Envoyer le test",
      }))
    )
      return;
    try {
      await send({ id: campaign.id, revision: campaign.revision, requestId: intent.current.id(key) }).unwrap();
      intent.current.complete(key);
      notify("SMS de test envoyé. Vérifiez-le avant de reprendre la campagne.", "success");
    } catch (err) {
      notify(getApiErrorMessage(err, "Test non confirmé."), "error");
    }
  }
  return (
    <button
      type="button"
      disabled={disabled || testing.isLoading}
      className={shared.secondaryButton}
      onClick={() => void test()}
    >
      M’envoyer un nouveau test
    </button>
  );
}
