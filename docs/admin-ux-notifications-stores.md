# Notifications, Stores et navigation admin — 19 novembre 2026

## Parcours de mise à jour

La rubrique **Applications mobiles** regroupe les annonces, Stores & Distribution
et la supervision mobile, selon les permissions renvoyées par le serveur.
Les titres de la barre supérieure identifient la rubrique courante sur toutes
les pages. La palette de navigation accepte plusieurs mots, sans dépendre des
accents ou de leur ordre. Un écran d’erreur commun propose de réessayer ou de
revenir au tableau de bord. Les feuilles de style existantes sont conservées.

Dans **Mises à jour**, vérifier d’abord la disponibilité publique de la version,
puis enregistrer l’annonce. Après validation de la transaction, le backend
prépare immédiatement les notifications dans la file existante. Il ne contacte
pas le fournisseur push dans cette transaction. Le traitement périodique reste
en secours, avec des clés d’événement uniques pour éviter les doublons.

Le bouton **Préparer les notifications** permet de relancer une préparation pour
une annonce active. Il ne recrée pas les notifications déjà préparées. Un zéro
peut signifier que les appareils sont déjà ciblés, à jour ou non abonnés. Une
préparation partielle est signalée comme telle. Le nombre préparé ne prouve ni
la réception sur le téléphone ni la lecture.

`GET /app-updates/status` expose l’activation du service et des annonces issues
des stores. `POST /app-updates/releases/:id/dispatch` prépare une annonce active.
Ces deux routes demandent un administrateur. Les destinataires, consentements,
versions et jetons restent contrôlés par les règles existantes de livraison.

## Parcours Stores

Les filtres, l’onglet et la page sont conservés dans l’URL. Le retour du navigateur
restaure la vue. Un bouton réinitialise les filtres. Les dates impossibles,
inversées, futures ou dépassant 93 jours ne déclenchent pas les appels concernés.
Les résultats d’anciens filtres ne sont plus présentés comme ceux de la nouvelle
sélection. Les échecs de lecture proposent de réessayer.

L’interface explique la différence entre dernier import, planification arrêtée,
accès serveur incomplet et erreur de fournisseur. Une lecture du catalogue Google
non autorisée est refusée avant de créer une tâche vouée à l’échec. Elle nécessite
toujours l’autorisation serveur dédiée prévue par l’intégration existante ; le
correctif n’active pas d’écriture dans les consoles Apple ou Google.

## Configuration et limites de validation

Dans la configuration locale inspectée, `APP_UPDATES_ENABLED` n’était pas défini
et `STORE_SYNC_ENABLED` était désactivé. Ce constat local ne certifie pas la
configuration du serveur déployé. Les annonces nécessitent
`APP_UPDATES_ENABLED=true` et un redémarrage du backend. La synchronisation
planifiée nécessite `STORE_SYNC_ENABLED=true`, ainsi que les accès et intégrations
déjà requis. Les synchronisations manuelles sont distinctes de cette planification.

Aucun de ces réglages n’a été activé automatiquement, aucune migration n’est
nécessaire et aucun push réel n’a été envoyé pendant les tests. Les accès réels
Apple/Google, les identités serveur et la réception sur appareils restent à
contrôler dans l’environnement de déploiement. Aucun déploiement effectué.

Validation locale : 55 tests backend et 19 tests admin ciblés réussis ; vérification
TypeScript backend et build de production admin réussis. Les tests de livraison
utilisent des dépendances simulées, pas des jetons d’utilisateurs.

Essai navigateur du build de production : neuf scénarios réussis, sans erreur
JavaScript — publication et préparation immédiate, relance sans doublon,
absence de destinataires, service désactivé, restauration des filtres depuis
l’URL, dates invalides, réinitialisation, catalogue Google non autorisé et
recherche globale de rubriques. Les API de cet essai sont simulées.

---

# Vérification des intégrations Stores — 20 novembre 2026

## Ce qui est intégré

Le module Nest `StoreManagementModule` est importé par `AdminModule`. Les routes authentifiées `/admin/stores` sont raccordées aux connecteurs réels et au worker ; aucune statistique fictive n’est ajoutée.

| Source | Google Play | Apple App Store |
| --- | --- | --- |
| Avis | Android Publisher API | App Store Connect customerReviews |
| Versions | Pistes via un edit temporaire, avec autorisation serveur explicite ; suppression sans commit | appStoreVersions |
| Builds | Consulter les codes de version dans les pistes | Builds / TestFlight |
| Statistiques | CSV du bucket Cloud Storage privé de Play Console | Analytics Reports API : demandes, rapports, instances et segments |
| Qualité | Play Developer Reporting / Android Vitals | Rapports de crashes et Power / Performance |

## Diagnostic visible dans l’administration

`GET /admin/stores/diagnostics` consulte uniquement la configuration et les derniers imports de l’application actuellement configurée. Il ne contacte aucun fournisseur, n’expose aucune clé, aucun texte de réponse à un avis ni paramètre privé de tâche. Accès via les protections existantes `Auth`, rôles administratifs et `store.access`.

Les vues distinguent configuration requise, accès non vérifié, accès à vérifier, accès vérifié et intégration désactivée. Chaque source expose son dernier import et une action selon les droits : importer, ouvrir la configuration ou consulter le suivi. Un import réussi sans ligne est identifié. Un échec sur une source ne rend pas les autres sources inaccessibles.

Le test Apple vérifie séparément les versions et la présence d’une demande de rapports Analytics. Un endpoint Analytics lisible sans demande préalable n’est plus présenté comme prêt à importer. Un succès récent d’import prime sur un ancien test d’accès en erreur.

Google : l’absence du bucket ou de l’autorisation de lecture des pistes bloque ces imports avant leur mise en file ; le planificateur poursuit les autres sources. Les installations Google par pays et par code de version sont des ventilations distinctes : l’interface explique pourquoi croiser ces deux filtres ne produit pas de chiffre.

## Contrôle réel local, en lecture seule

Contrôle exécuté le 20 novembre 2026 avec les paramètres du `.env` local, sans sauvegarde en base ni appel d’écriture aux stores :

- Google : les trois sources testées refusent l’authentification avec `GOOGLE_WIF_TEMPORARY_AWS_CREDENTIALS_REQUIRED`. Le backend local doit disposer d’un rôle AWS ou d’une session AWS temporaire valide pour son mode `aws_wif`. Aucun mécanisme d’authentification n’a été affaibli et aucun secret n’a été modifié.
- Apple : les lectures de la fiche, des avis, des versions, des demandes Analytics et des builds réussissent. Une demande Analytics active, un rapport de téléchargements et une instance quotidienne ont été constatés par lecture de leurs métadonnées. Cela ne valide pas l’import complet des segments ni la présence de chiffres pour chaque période.
- `STORE_SYNC_ENABLED=false` localement : les imports automatiques sont arrêtés.
- Le bucket Google est renseigné et son format est valide. `STORE_GOOGLE_TEMPORARY_EDITS_ENABLED` n’est pas activé localement.

Ce contrôle ne décrit pas la configuration déployée.

## Délais et autorisations des fournisseurs

Apple exige une demande Analytics ; les premiers rapports sont généralement générés sous 24 à 48 heures. [Documentation Apple](https://developer.apple.com/documentation/appstoreconnectapi/downloading-analytics-reports).

Les statistiques Google sont des exports distincts, déposés dans le bucket privé Play Console et susceptibles d’arriver plusieurs jours après la journée mesurée. [Documentation Google](https://support.google.com/googleplay/android-developer/answer/6135870?hl=en-PN).

## Vérifications

Vérifications locales : 63 tests backend (dont 6 de préparation des notifications) et 21 tests admin réussis ; typage backend et build de production admin réussis. Cinq scénarios navigateur avec API simulées : erreur WIF expliquée, consultation sans droit d’écriture, demande Analytics manquante, import ciblé et prévention du double envoi, diagnostic indisponible et nouvelle tentative. Aucun appel réel de création/import en base, aucune notification poussée et aucun déploiement.

---

