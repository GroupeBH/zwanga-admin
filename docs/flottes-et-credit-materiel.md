# Flottes partenaires et crédit matériel

## 25 novembre 2026 — Rubrique « Zwanga Services »

Le menu regroupe les services sous l'intitulé **Zwanga Services** :

- **Équipements** (`/zwanga-services/equipements`) et **Véhicules à crédit** (`/zwanga-services/vehicules`) : le même espace de travail que l'ancien crédit matériel (`AssetCreditsWorkspace.tsx`), limité aux biens de la rubrique, avec un onglet Catalogue. `/asset-credits` redirige vers Équipements.
- **Gestion du crédit** (`/zwanga-services/credits`) :
  - débiteurs en retard, regroupés par personne, sur les deux sources (offres de l'équipe et achats du catalogue Zwanga Pro) ;
  - échéancier de chaque contrat et démarche conseillée selon l'ancienneté du retard ;
  - rééchelonnement, approbation et restitution du bien pour les achats du catalogue ;
  - demandes de financement et supervision comptable.

  `/zwanga-pro` redirige vers cette page.
- **Démarches et documents** (`/pro-services`) et **Catalogue et tarifs** (`/zwanga-pro/catalogue`) gardent leur adresse.

Les paliers de relance (0–7, 8–30, 31–60, plus de 60 jours) sont des valeurs par défaut définies dans `lib/features/credit/recovery.ts`.

Limites actuelles du serveur :
- aucun journal des actions de recouvrement : appels, visites et promesses ne sont pas historisés ;
- le montant en retard d'un achat du catalogue ne se lit que dans son contrat ;
- le débiteur d'un achat du catalogue n'est connu que lorsqu'il est en retard ;
- aucun rééchelonnement en ligne pour les offres de l'équipe.

Routes backend déjà existantes, désormais utilisées :
- `POST /zwanga-pro/admin/contracts/:id/reschedules` ;
- `POST /zwanga-pro/admin/reschedules/:id/approve` ;
- `PATCH /zwanga-pro/admin/contracts/:id/execution` (`returned`).

Tests : `tests/creditRecovery.test.cjs`.

## 15 novembre 2026 — Catalogue, taux, coûts et échéances du crédit

Le formulaire `app/(admin)/asset-credits/page.tsx`, les types/modèles `lib/features/assetCredits`, `lib/credit-cost.ts` et le composant `ContractCosts.tsx` suivent maintenant les six biens ouverts par le serveur, taux obligatoire par offre, prix + frais fixes = total, minimums hebdomadaires/mensuels facultatifs et conditions de remise. Le parcours téléphone sans taux pouvait échouer sur le nouveau backend. Catégorie interurbaine reconnue dans les types admin. Permissions ADMIN/SUPER_ADMIN inchangées, pas de droit KYC/conduite accordé par le financement.

Après réponse incertaine, formulaire figé et même UUID/contenu pour réessayer. Limite : rechargement complet perd cet UUID, consulter les contrats avant de recréer. Pas de débit automatique à date fixe : les remboursements existants couvrent les minimums. TypeScript global et 70 tests passent, y compris cinq tests du vrai formulaire transpilé. Pas de parcours navigateur/backend réel dans ces tests du portail. Schéma/backend 13000 requis avant livraison, sans déploiement réalisé. Détails et preuves backend/mobile séparées : `../zwanga/docs/credit-couts-navigation-2026-11-15.md`.

Ces deux écrans suivent les modules ajoutés à `zwanga-backend` les 13 et 14 novembre 2026, dans les dossiers `src/partners/fleet-registry.*`, `fleet-payments.*` et `src/asset-credit/`. Ils ne fonctionnent qu'une fois ces migrations déployées. Avant cela, chaque écran affiche que le serveur ne propose pas encore la fonction.

## Contrôle des flottes (`/fleet-registry`)

Une flotte enregistre un véhicule dans le portail partenaire. Zwanga contrôle les pièces hors logiciel, puis rattache ce véhicule au véhicule actif de même plaque dans l'application.

- **Routes** :
  - `GET /partners/fleet-registry/review` : 100 véhicules au plus, les plus anciens d'abord ;
  - `POST /partners/fleet-registry/:id/review` avec `{ appVehicleId, verificationReference }`.
- **Rôles** : ADMIN et SUPER_ADMIN.
- **Choix du véhicule Zwanga** : l'écran recherche les véhicules actifs (`GET /admin/vehicles?isActive=true&search=`) avec les 4 premiers caractères de la plaque. Il ne laisse choisir qu'une plaque identique une fois les espaces retirés, comme le serveur. Marque, modèle et couleur sont comparés pour aider le contrôle.
- **Conducteur éligible** : le titulaire du véhicule Zwanga choisi est le seul conducteur qui pourra accepter un contrat de la flotte, et son identité doit être vérifiée. Après validation, l'écran affiche son identifiant, à transmettre au responsable de la flotte : le portail le demande pour proposer le contrat. Une route backend pour éviter cette étape est demandée (voir `zwanga-partner/docs/integration-zwanga-backend.md`).
- **Effets** : la validation ne change ni la propriété du véhicule, ni ses droits de course, ni le dispatch.

## Crédit matériel (`/asset-credits`)

Téléphones financés pour les conducteurs. La règle est 5 % de commission Zwanga plus 5 % de remboursement par trajet, jusqu'au solde du capital. Seul le téléphone est ouvert ; véhicule et équipement sont prévus mais fermés.

- **Droits**, fournis par `GET /asset-credits/access` :
  - lecture : ADMIN (`canRead`) ;
  - émission d'offre et remise du matériel : SUPER_ADMIN (`canManage`).
  Le serveur vérifie les mêmes rôles.
- **Candidatures** : `GET /asset-credits/admin-requests`. « Préparer une offre » ouvre le formulaire pour ce conducteur.
- **Offre** : `POST /asset-credits/admin` avec :
  - `mutationId`, un UUID gardé pendant toute la saisie ;
  - `driverId` ;
  - `assetKind: "phone"` ;
  - `label` ;
  - `principalMinor`, en centimes CDF, saisi en FC entiers ;
  - `terms`, 50 caractères au moins, avec un modèle qui reprend la politique du serveur ;
  - `validationReference`, interne et jamais montrée au conducteur.

  Après une réponse incertaine, un renvoi avec le même contenu ne crée pas de second contrat. En revanche, l'identifiant d'opération est perdu si la page est rechargée.
- **Contrats** :
  - liste : `GET /asset-credits/admin` ;
  - détail avec les mouvements : `GET /asset-credits/admin/:id`.

  Le restant est calculé comme capital moins remboursé. La part « due » après un trajet cash non prélevé y est comprise.
- **Remise** : `POST /asset-credits/admin/:id/activate` avec `{ assetReference, deliveryReference }`, seulement pour un contrat accepté par le conducteur. Un même appareil (numéro de série ou IMEI) ne peut être financé qu'une fois.
- **Noms des conducteurs** : ils sont lus avec `GET /users/:id/public`, car le crédit ne renvoie que l'identifiant. Cette route est limitée à 30 lectures par minute.

## Autres adaptations au backend du 13 novembre

- **Jetons** : nouveaux types d'écriture filtrables et libellés, dont `asset_credit_repayment` (remboursement du crédit matériel), `withdrawal`, `withdrawal_refund`, `cash_commission` et `cash_commission_refund`.
- **Utilisateurs** : activité déclarée du conducteur (`driverCategory` : particulier ou transport rémunéré). Elle est déclarative et sans effet sur le dispatch ; absente pour les anciens comptes.
- **Zwanga Services** : quand le titulaire modifie entièrement un dossier documents avant d'accepter le devis, le dossier repasse « reçu ». L'écran signale alors qu'un nouveau devis est nécessaire.

Tests : `node --test tests/assetCredit.test.cjs` couvre les montants, le restant dû, les libellés et la comparaison des plaques.
