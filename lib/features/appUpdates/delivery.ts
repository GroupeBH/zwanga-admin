export interface UpdateDispatchResult {
  state: 'prepared' | 'disabled' | 'busy' | 'retry_pending';
  queued: number;
}
export function updateDeliveryMessage(result?: UpdateDispatchResult) {
  if (!result) return 'La préparation automatique sera vérifiée au prochain passage du service.';
  if (result.state === 'disabled') return 'Les notifications de mise à jour sont désactivées sur ce serveur.';
  const count = `${result.queued} notification(s) préparée(s).`;
  if (result.state === 'retry_pending') return `${count} La préparation n’est pas terminée ; le service réessaiera automatiquement. Vous pouvez aussi réessayer ici sans créer de doublon.`;
  if (result.state === 'busy') return `${count} Une préparation est déjà en cours. Actualisez dans quelques instants.`;
  if (!result.queued) return 'Aucune nouvelle notification à préparer : les appareils sont déjà ciblés, à jour ou non abonnés aux annonces.';
  return `${count} La livraison push reste progressive ; ce nombre ne prouve pas la réception ni la lecture.`;
}
