# Cartes des trajets admin

## Accès

- Dans **Trajets**, ouvrir **Voir la carte des trajets en cours** (`/trips?vue=carte`).
- Voitures, motos et tricycles ont chacun une icône. Un filtre permet de choisir le type de véhicule.
- Cliquer sur un véhicule sélectionne son trajet. **Voir le trajet et son itinéraire** ouvre la fiche (`/trips?fiche=UUID`).
- La fiche affiche le départ, l’arrivée, le tracé routier Google en orange, le véhicule si son GPS est récent et les quelques positions GPS conservées en bleu.

## Configuration

Dans `.env.local` (ignoré par Git), ou dans les variables de compilation de l’admin :

```dotenv
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=cle_publique_autorisee_pour_le_web
# Facultatif : identifiant de carte de votre projet Google Cloud.
NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID=votre_map_id
```

La clé publique mobile a été réutilisée dans le fichier local, conformément au choix de l’utilisateur. Le navigateur doit pouvoir utiliser **Maps JavaScript API** sur le domaine admin. La configuration des domaines en production reste à vérifier. Les variables `NEXT_PUBLIC_*` sont intégrées au build Next.js : recompiler après leur modification.

Le composant utilise Advanced Markers et `DEMO_MAP_ID` en l’absence d’identifiant de carte configuré. La politique globale `Referrer-Policy: no-referrer` reste inchangée ; seul le chargement du script Google envoie l’origine du site. Documentation Google : [chargement JavaScript](https://developers.google.com/maps/documentation/javascript/load-maps-js-api), [Advanced Markers](https://developers.google.com/maps/documentation/javascript/advanced-markers/add-marker).

Les tracés utilisent le service backend `GoogleMapsService.getDirections` déjà présent, avec sa clé serveur `GOOGLE_MAPS_API_KEY` et son cache. Cette clé serveur reste dans le backend. Aucune clé Routes API supplémentaire n’est nécessaire pour cette implémentation.

## Données et actualisation

- `GET /admin/trip-map/ongoing` : tous les trajets `ongoing`, indépendamment de la pagination de la liste. Aucun appel Google Directions dans cette requête.
- `GET /admin/trip-map/:id` : points de départ/arrivée, position courante et échantillons GPS récents du trajet.
- `GET /admin/trip-map/:id/route` : tracé Google calculé à partir des coordonnées enregistrées, distance, durée et attribution.
- Endpoints réservés aux admins et super admins, réponses privées sans cache navigateur. Aucune migration nécessaire.
- Le navigateur actualise les positions toutes les 5 secondes. Une position de plus de 90 secondes n’est plus affichée. Une erreur, une déconnexion ou 15 secondes sans réponse récente masquent les marqueurs de véhicules.
- Les trajets sans GPS restent dans la liste. Leur point de départ n’est jamais présenté comme une position actuelle.
- Le tracé Google est chargé séparément : les rafraîchissements GPS ne recalculent pas l’itinéraire.
- L’historique existant conserve quelques points récents pendant 6 heures, pas l’intégralité du chemin parcouru. Le tracé routier est un itinéraire calculé, pas une preuve du parcours réel. L’estimation utilise le mode voiture du service existant, y compris pour les deux-roues/tricycles.

## Vérification locale du 9 décembre 2026

- TypeScript admin et backend : vérifiés.
- Tests PostGIS/HTTP isolés : ensemble des trajets, fraîcheur GPS, fin de trajet, historique, itinéraire, erreurs Google, UUID et autorisation admin.
- Tests admin ciblés : fraîcheur, icônes, indépendance de pagination et régressions des filtres et fiches financières.
- Chromium avec API de trajets simulée et Google Maps réel : icônes, sélection, filtre, déplacement GPS, coupure réseau, erreur API, fiche et largeur mobile. Clé mobile acceptée sur localhost.
- Appel réel de l’adaptateur backend Google Directions pour deux coordonnées de test à Kinshasa : tracé et attribution reçus. Aucune lecture ou modification de trajets réels pour ces essais.

Ces vérifications ne constituent pas un déploiement ni une validation du domaine de production. Déployer ensemble les endpoints backend et la version admin configurée.
