import { minor, type ContractConfig } from './types';

// Working copy for legal review only. The API rejects unresolved fields.
export const contractDraft = `Préambule
Zwanga accomplit les démarches demandées par le Conducteur, avance les frais officiels et reçoit le prix convenu par échéances.

1. Objet
Le Conducteur mandate Zwanga pour les documents énumérés dans « Documents demandés et prestations ». Il règle le prix selon l’annexe 1.

2. Documents demandés
Seuls les documents chiffrés dans ce contrat sont inclus. Un changement de tarif avant paiement est justifié et constaté par avenant signé des deux parties. Tout ajout requiert un avenant et un nouvel échéancier. Tout document finalement non payé est retiré du coût des documents et le prix est recalculé.

3. Prix
Le prix comprend les coûts officiels, les frais de dossier, les frais d’échelonnement et la taxe détaillés au décompte. Le prix est ferme sous réserve de l’article 8. Zwanga remet les justificatifs des frais officiels.

4. Paiement
Le solde, les dates, les moyens de paiement et la devise sont indiqués au décompte, aux modalités de paiement et en annexe 1. [Règle de change applicable, le cas échéant]. Aucun paiement en espèces à un agent sans reçu Zwanga. Chaque versement donne lieu à un reçu et le solde est consultable dans l’application.

5. Mandat
Le Conducteur donne mandat à Zwanga d’effectuer en son nom les démarches, paiements officiels et retraits auprès des administrations, services et assureurs concernés. Ce mandat prend fin à la remise du dernier document.

6. Engagements de Zwanga
Zwanga dépose les dossiers dans les [délai] jours ouvrables après réception des pièces complètes, paie directement les services concernés, tient le Conducteur informé et lui remet ses originaux contre reçu. En cas de délai administratif ou de refus imputable au véhicule ou au Conducteur, les frais officiels déjà acquittés et les frais de dossier restent dus.

7. Engagements du Conducteur
Le Conducteur fournit les pièces exactes et complètes de l’annexe 3 dans les [délai] jours suivant la signature, se présente aux examens et convocations, présente le véhicule au contrôle et paie à chaque échéance. Il signale sous sept jours tout changement de coordonnées, vente, vol ou destruction du véhicule. Il ne cède pas le contrat sans accord écrit de Zwanga.

8. Retard de paiement
[Rappels, délai, pénalité éventuelle et plafond ou absence de pénalité.]

9. Défaut
[Cas de défaut, mise en demeure écrite, délai de régularisation et recours autorisés.]
Les documents appartiennent au Conducteur. Aucun original n’est retenu en garantie.

10. Garanties
Aucune caution ni retenue automatique sur les gains au titre de ce contrat.

11. Paiement anticipé
Paiement anticipé total ou partiel sans pénalité. En cas de paiement intégral anticipé, les frais d’échelonnement sont réduits au prorata des mois restants. [Modalités de régularisation.]

12. Vente ou perte du véhicule
En cas de vente, le solde devient exigible sauf reprise acceptée par écrit par Zwanga. En cas de vol ou destruction, les parties conviennent d’un nouvel échéancier.

13. Durée et renonciation
Le contrat prend effet à la signature des deux parties après vérification des originaux et s’achève au paiement complet. Le Conducteur peut renoncer à un document avant paiement des frais officiels correspondants. Le montant est alors retiré du coût des documents et les frais de dossier déjà engagés restent dus.

14. Données personnelles
Zwanga utilise les données et pièces pour exécuter le contrat et les transmet aux seuls services et assureurs concernés. [Information et modalités de contact validées.]

15. Modification
Toute modification fait l’objet d’un avenant écrit et signé des deux parties.

16. Droit applicable et litiges
Droit de la République démocratique du Congo et Actes uniformes de l’OHADA. Les parties recherchent une solution amiable pendant [délai] jours. À défaut, le litige est porté devant [juridiction compétente].

17. Lecture et exemplaires
Le contrat est expliqué dans la langue choisie avant signature. Deux originaux, un par signataire.`;

export const configFields = [
  ['office', 'Siège de BISOTECH GIE', 240], ['rccm', 'RCCM', 80],
  ['nationalId', 'Identification nationale', 80], ['taxId', 'Numéro impôt', 80],
  ['representative', 'Représentant habilité', 160], ['capacity', 'Fonction', 100],
] as const;
export const rates = [['dossierRateBps', 'Dossier'], ['creditRateBps', 'Échelonnement'], ['taxRateBps', 'TVA sur les deux frais']] as const;

export function readConfig(data: FormData) {
  const config = {} as ContractConfig;
  for (const [name] of configFields) config[name] = String(data.get(name) ?? '').trim();
  for (const [name] of rates) {
    config[name] = minor(String(data.get(name) ?? ''));
    if (config[name] > 10000) throw new Error('Le taux doit être compris entre 0 et 100 %.');
  }
  return config;
}

export function calculateContractFees(config: ContractConfig, prices: string[]) {
  const base = prices.reduce((total, price) => total + minor(price), 0);
  if (base > 1_000_000_000) throw new Error('Montant trop élevé.');
  const rate = (value: number, bps: number) => Math.floor((value * bps + 5000) / 10000);
  const dossier = rate(base, config.dossierRateBps), credit = rate(base, config.creditRateBps);
  const tax = rate(dossier + credit, config.taxRateBps);
  return { dossier, credit, tax, fees: dossier + credit + tax, total: base + dossier + credit + tax };
}
