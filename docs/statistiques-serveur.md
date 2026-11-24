# Statistiques serveur, recherche globale et actions groupées

17 novembre 2026. Ces écrans utilisent les routes ajoutées à `zwanga-backend` le 6 novembre 2026 : `src/admin/admin-analytics.*`, `GET /safety/admin/reports/stats` et `POST /admin/bookings/bulk-status`. Le serveur fait toutes les agrégations dans PostgreSQL, sur toute la base. Les pages ne recalculent plus rien sur un échantillon de 500 ou 1 000 trajets.

## Écrans

| Écran | Route | Ce qui change |
|---|---|---|
| Analyses (`/analytics`) | `GET /admin/analytics/overview?compare=previous`, `GET /admin/payments/stats`, `GET /safety/admin/reports/stats` | Trois onglets : trajets, paiements, signalements. Chaque onglet a une période, une comparaison avec la période précédente et un export CSV des chiffres du serveur. L'onglet Paiements regroupe par jour, par prestataire ou par opérateur et montre l'ancienneté des versements en attente. |
| Évaluations (`/evaluations`) | `GET /admin/ratings/stats` | Note moyenne et répartition des notes réellement laissées. Classement des conducteurs avec leur vraie note. La « note estimée » (3,5 + complétés / total × 1,5) est supprimée. |
| Promotions (`/promotions`) | `GET /admin/promotions/stats` | Activité des conducteurs, récompenses de parrainage et de fidélité. Les codes promo et niveaux de fidélité de démonstration sont retirés, ainsi que la règle de parrainage écrite en dur. |
| Tableau de bord (`/dashboard`) | `GET /admin/analytics/overview` (7 jours) | La courbe d'activité, les liaisons et les conducteurs les plus actifs viennent du serveur. L'échantillon reste utilisé si la route manque. |
| Recherche (`/search`) | `GET /admin/search` et `GET /admin/users?search=` | La barre du haut mène à une recherche globale : personnes (nom, e-mail, téléphone), trajets (identifiant), paiements (référence), tickets (identifiant ou objet). Chaque résultat ouvre la fiche correspondante. Paiements accepte maintenant `?q=`. |
| Réservations (`/bookings`) | `POST /admin/bookings/bulk-status` | Accepter ou rejeter une sélection envoie une requête par lot de 50. Chaque réservation garde son résultat ; celles refusées restent cochées avec le premier motif. Sur un backend antérieur (404), l'écran revient à un appel par réservation. |

## Règles

- **Période** : 7 jours, 30 jours, 90 jours, 12 mois ou dates libres. Les dates sont des jours UTC, fin incluse, sur 366 jours au plus, comme côté serveur. Une période invalide est refusée avant l'appel.
- **Taux vides** : un taux sans population (`null`) s'affiche « — », jamais 0 %. Un volume se compare en pourcentage, un taux en points.
- **Devises** : les montants de devises différentes ne sont jamais additionnés. Les nombres de transactions, si.
- **Opérateur** : l'opérateur affiché est celui déclaré par le prestataire. « Non communiqué » veut dire qu'il ne l'a pas transmis ; il n'est jamais déduit du numéro.
- **Limite d'appels** : 20 par minute et par administrateur pour les statistiques. Seul l'onglet affiché est chargé et le cache dure 2 minutes.
- **Repères** des évaluations : note inférieure à 3,5 sur au moins 3 notes, ou plus de 25 % d'annulations sur au moins 4 trajets. Ce sont des repères pour l'équipe ; aucune sanction n'est automatique.
- **Backend antérieur** : une route absente (404) affiche « Le serveur Zwanga ne fournit pas encore … », sans chiffres inventés.

## Vérifications

- Code : `lib/features/analytics/analyticsModel.ts` et `analyticsApi.ts`, `app/components/stats/StatsKit.tsx`.
- Tests : `node --test tests/analytics.test.cjs`, qui couvre les périodes, les taux nuls, les évolutions, les âges, les libellés et l'échappement CSV.
- Parcours navigateur sur un build de production, avec le réseau simulé : ordinateur et 390 px, backend à jour et backend antérieur (404).

**Non traité** : l'historique des modifications d'une zone (`GET /admin/zones/:id/audit`) n'est pas encore affiché. La page Zones était en cours de modification dans une autre session.
