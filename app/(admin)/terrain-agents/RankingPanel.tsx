'use client';

import { useRef, useState, type FormEvent } from 'react';
import { Trophy } from 'lucide-react';
import { useGetFieldRankingQuery, useAwardFieldBonusMutation, type FieldRanking } from '@/lib/features/partners/fieldPerformanceApi';
import { confirmAction, notify } from '@/app/components/ui/Feedback';
import { getApiErrorMessage } from '@/lib/utils/apiErrors';
import { useGetCurrentUserProfileQuery } from '@/lib/features/profile/profileApi';
import { FinanceOtpConfirmation } from '../payments/FinanceOtpConfirmation';
import { fieldBonusError, FIELD_BONUS_MAX_TOKENS } from '@/lib/features/partners/fieldBonus';
import shared from '../styles/page.module.css';
import styles from './field-agents.module.css';
import formStyles from './field-management.module.css';
import rankingStyles from './ranking.module.css';

const monthLabel = (period: string) => new Date(`${period}-15T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function BonusForm({ data, disabled, refresh }: { data: FieldRanking; disabled: boolean; refresh: () => void }) {
  const [amount, setAmount] = useState(''), [note, setNote] = useState(''), [problem, setProblem] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const { data: profile } = useGetCurrentUserProfileQuery();
  const authorized = profile?.user.role === 'super_admin';
  const payload = { period: data.period, userId: data.winner?.userId ?? '', amountTokens: Number(amount), note: note.trim() };
  const invalid = fieldBonusError(payload.amountTokens, note);
  const [award, { isLoading }] = useAwardFieldBonusMutation();
  const sending = useRef(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current || disabled || !authorized || !data.winner || data.bonus || invalid || !/^\d{6}$/.test(otpCode)) return;
    sending.current = true; setProblem('');
    try {
      if (!(await confirmAction({ title: 'Attribuer le bonus mensuel', message: `Créditer ${Number(amount).toLocaleString('fr-FR')} PTS à ${data.winner.name} pour ${monthLabel(data.period)} ? Un seul bonus peut être attribué pour ce mois.`, confirmLabel: 'Confirmer le crédit' }))) return;
      await award({ ...payload, otpCode }).unwrap();
      notify('Bonus crédité et enregistré.', 'success'); refresh();
    } catch (error) { setProblem(getApiErrorMessage(error, 'Le bonus n’a pas pu être enregistré. Actualisez avant de réessayer.')); refresh(); }
    finally { sending.current = false; setOtpCode(''); }
  }
  if (!authorized) return <p className={shared.mutedText}>L’attribution du bonus est réservée au super administrateur avec confirmation SMS.</p>;
  return <form onSubmit={submit} className={formStyles.form}>
    <p>Attribuer un bonus à <strong>{data.winner?.name}</strong>, premier avec <strong>{data.winner?.registered} conducteurs inscrits</strong>.</p>
    <label>Montant du bonus (jetons, 1 jeton = 10 FC)<input type="number" required min="0.01" max={FIELD_BONUS_MAX_TOKENS} step="0.01" inputMode="decimal" value={amount} onChange={event => { setAmount(event.target.value); setOtpCode(''); }} disabled={isLoading} /></label>
    <label>Message pour l’agent<textarea required minLength={10} maxLength={500} rows={3} value={note} onChange={event => setNote(event.target.value)} disabled={isLoading} placeholder="Votre message de félicitations pour ce mois" /></label>
    <p className={shared.mutedText}>Le bonus sera ajouté aux gains de parrainage disponibles de l’agent et visible dans son historique. Aucun paiement externe n’est déclenché ici.</p>
    {problem && <p role="alert" className={styles.inlineAlert}>{problem}</p>}
    <p className={shared.mutedText}>Plafond : 5 000 jetons, soit 50 000 FC. {amount && !invalid ? `Montant : ${(Number(amount) * 10).toLocaleString('fr-FR')} FC.` : ''}</p>
    {amount && invalid ? <p role="alert" className={styles.inlineAlert}>{invalid}</p> : null}
    <FinanceOtpConfirmation intent={{ action: 'field_performance_bonus', payload }} code={otpCode} onCode={setOtpCode} disabled={disabled || isLoading || !!invalid || !data.winner || !!data.bonus} />
    <button type="submit" className={shared.primaryButton} disabled={disabled || isLoading || !!invalid || !/^\d{6}$/.test(otpCode)}>{isLoading ? 'Attribution…' : 'Attribuer le bonus surprise'}</button>
  </form>;
}

export default function RankingPanel() {
  const [period, setPeriod] = useState<string>(), [page, setPage] = useState(1);
  const { currentData: data, isFetching, error, refetch } = useGetFieldRankingQuery({ period, page }, { pollingInterval: 60_000, skipPollingIfUnfocused: true, refetchOnFocus: true, refetchOnMountOrArgChange: true });
  return <div className={styles.panelBody} aria-busy={isFetching}>
    <h3>Classement global et bonus mensuel</h3>
    <p className={shared.mutedText}>Tous les agents et superviseurs terrain, toutes équipes confondues. L’équipe sélectionnée en haut ne filtre pas ce classement.</p>
    <div className={formStyles.actions}>
      <label>Mois du classement <input aria-label="Mois du classement" type="month" min="2000-01" max={data?.currentPeriod} value={period ?? data?.period ?? ''} onChange={event => { setPeriod(event.target.value || undefined); setPage(1); }} /></label>
      <button type="button" className={shared.secondaryButton} disabled={isFetching} onClick={() => refetch()}>Actualiser</button>
      {period && <button type="button" className={shared.secondaryButton} onClick={() => { setPeriod(undefined); setPage(1); }}>Mois en cours</button>}
    </div>
    {error && <p role="alert" className={styles.inlineAlert}>{getApiErrorMessage(error, 'Classement indisponible. Réessayez.')}</p>}
    {!data && isFetching && <p>Chargement du classement…</p>}
    {data && <>
      <section className={rankingStyles.bonus} aria-label="Bonus du mois">
        <h4><Trophy size={20} />Bonus surprise · {monthLabel(data.period)}</h4>
        {data.bonus ? <>{data.bonus.amountTokens === undefined
          ? <p><strong>{data.bonus.winnerName}</strong> a reçu le bonus du mois.</p>
          : <><p><strong>{data.bonus.winnerName}</strong> a reçu <strong>{Number(data.bonus.amountTokens).toLocaleString('fr-FR')} PTS</strong> pour {data.bonus.scoreSnapshot} conducteurs inscrits.</p><p>{data.bonus.note}</p></>}<small className={shared.mutedText}>Attribué le {new Date(data.bonus.createdAt).toLocaleString('fr-FR', { timeZone: 'Africa/Kinshasa' })}. Le bénéficiaire reste celui enregistré lors de l’attribution.</small></>
          : data.period === data.currentPeriod ? <p>Le mois est en cours. {data.winner ? `${data.winner.name} mène avec ${data.winner.registered} conducteurs inscrits.` : 'Aucun conducteur inscrit pour le moment.'} Vous pourrez choisir le montant du bonus après la clôture du mois, à l’heure de Kinshasa.</p>
            : data.winner ? <BonusForm key={`${data.period}:${data.winner.userId}`} data={data} disabled={isFetching || Boolean(error)} refresh={refetch} />
              : <p>Aucun agent éligible avec au moins un conducteur inscrit pour ce mois.</p>}
      </section>
      <p className={shared.mutedText}>{data.total} agents · Mis à jour le {new Date(data.generatedAt).toLocaleString('fr-FR', { timeZone: 'Africa/Kinshasa' })}</p>
      <div className={rankingStyles.tableWrap}><table className={rankingStyles.table}><caption>Classement de {monthLabel(data.period)}</caption><thead><tr><th scope="col">Rang</th><th scope="col">Agent</th><th scope="col">Équipe(s)</th><th scope="col">Conducteurs inscrits</th><th scope="col">Dont avec trajet</th></tr></thead><tbody>{data.items.map(row => <tr key={row.userId}><td>{row.rank ?? '—'}</td><th scope="row">{row.name}</th><td>{row.team}</td><td>{row.registered}</td><td>{row.activeDrivers}</td></tr>)}</tbody></table></div>
      {!data.items.length && <p className={shared.mutedText}>Aucun agent sur cette page.</p>}
      <div className={formStyles.actions}><button type="button" className={shared.secondaryButton} disabled={isFetching || page <= 1} onClick={() => setPage(page - 1)}>Précédent</button><span>Page {data.page}</span><button type="button" className={shared.secondaryButton} disabled={isFetching || !data.hasMore} onClick={() => setPage(page + 1)}>Suivant</button></div>
      <p className={shared.mutedText}>Le score compte les comptes conducteurs créés pendant le mois et rattachés à l’agent. Seuls les agents, conducteurs et équipes actifs sont retenus. À égalité : nombre de ces conducteurs avec un trajet terminé avant la fin du mois, puis date à laquelle le score a été atteint. Les rattachements corrigés peuvent actualiser un ancien classement ; un bonus attribué reste définitif.</p>
    </>}
  </div>;
}
