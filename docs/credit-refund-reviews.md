# Revue financière des retours Zwanga Pro

Lot local du 15 décembre 2026, sans déploiement ni mouvement financier réel.

## Navigation et habilitations

Gestion du crédit → **Retours et revue financière** : `/zwanga-pro/refund-reviews`.
La cloche sait ouvrir `?review=<UUID>` pour une alerte `zwanga_pro_refund_review`.
La file conserve aussi les dossiers approuvés en attente d'exécution.

Le backend expose `refundRead` et `refundWrite` dans `/zwanga-pro/admin/access`.
Gestionnaires/comptables globaux et super-admins peuvent proposer ; les auditeurs
lisent seulement. Le détail fournit les permissions tenant compte du proposant,
de l'auteur du retour et du bénéficiaire. Les gardes UI sont ergonomiques ;
l'autorisation finale reste contrôlée en base, sous verrou côté backend.

## Opérations

- Ancien retour/refus sans dossier : ouverture explicite avec motif.
- Proposition : restitution et réduction de dette en **FC**, saisies explicites
  (0 est permis), converties en centimes CDF sans arrondi. Le solde serveur fixe
  les plafonds ; les subventions et remises ne gonflent pas la restitution.
- Décision : motif et second responsable indépendant, sur la proposition et la
  révision affichées. Une situation modifiée exige une nouvelle proposition.
- Historique : propositions et décisions immuables, pagination par UUID.
- Après 409 : actualiser et relire, aucun nouvel essai automatique. Après perte
  de réponse : vérifier le même envoi avec la même clé, ou actualiser pour lire
  le résultat. Les clés/données du formulaire ne sont pas persistées au navigateur.

**Approuvé — non exécuté** n'est pas un reçu de remboursement. Aucun bouton de
virement, débit, crédit de portefeuille, effacement de dette ou reprise de
recouvrement n'est ajouté. L'exécution compensatoire reste un lot séparé.

## Compatibilité et vérification

Pré-requis backend : migration additive `1780000168000-CreditRefundReviews`,
module `financing/refunds` et nouvelles permissions d'accès/détail. Déployer le
backend avant cet admin ; une version plus ancienne laisse la rubrique fermée.
Aucune variable d'environnement supplémentaire.

Tests dédiés : `node --test tests/creditRefundReviews.test.cjs` (règles, contrats API,
interactions et rendu simulés). Vérification de types : `tsc --noEmit`.
Résultats du lot : 23 tests dédiés et 430 tests dans la suite admin étendue
(`tests` et `lib`, 58 fichiers, séquentiellement), tous réussis ; TypeScript réussi.
Les classes CSS existantes sont réutilisées ; aucune feuille de style modifiée.

La recette visuelle avec deux responsables locaux, et la livraison réelle des
notifications, restent à effectuer. Aucun test sur les données de production.
Le contrat détaillé et les preuves backend figurent dans le dépôt frère :
`zwanga-backend/docs/finance/credit-refund-reviews.md`.
