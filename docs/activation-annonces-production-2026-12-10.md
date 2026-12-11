# Activation des annonces de mise à jour — 10 décembre 2026

## Résultat

Activation terminée en production le 10 décembre 2026. Les deux déploiements ECS sont `COMPLETED` :

| Service | Ancienne définition | Définition active | Tâches saines |
| --- | --- | --- | --- |
| API | `zwanga-api-production-api:51` | `zwanga-api-production-api:52` | 2 sur 2 |
| Worker | `zwanga-api-production-jobs:5` | `zwanga-api-production-jobs:7` | 1 sur 1 |

Les deux services injectent les paramètres SSM `/zwanga-api/production/env/APP_UPDATES_ENABLED=true` et `/zwanga-api/production/env/APP_UPDATES_FROM_STORES_ENABLED=false`. Ils ont été créés par l'utilisateur en type `String`, adapté à ces deux valeurs non sensibles. Le rôle d'exécution ECS a été vérifié en simulation IAM : accès autorisé aux deux paramètres.

L'image applicative est restée épinglée au digest déjà déployé : `sha256:0b8e22de7c45104d505a34acd9e1d125f07303a947d5d96b38e9974741c73075`. La comparaison des définitions confirme que les changements de configuration portent uniquement sur les deux réglages d'annonces. Les ressources et nombres de tâches sont conservés.

Contrôle HTTP à 13 h 31, heure de Kinshasa :

- Deux cibles ALB saines ; `/health/live` et `/health` répondent HTTP 200 avec `status: ok`.
- `/api/v1/app-updates/latest?platform=android&version=0.0.0&build=0.0.0` répond HTTP 200, `enabled: true`, `release: null`.
- Le même contrôle pour iOS répond HTTP 200, `enabled: true`, `release: null`.
- Les journaux récents contrôlés du nouveau worker et des deux nouvelles instances API ne contiennent pas d'erreur ni d'avertissement lié aux annonces. Ce contrôle est ponctuel.

Dans l'admin, cliquer sur **Vérifier à nouveau** ou recharger la page. Les annonces issues des imports stores restent désactivées ; les annonces manuelles sont disponibles.

## État initial, avant l'ajout des paramètres

- Région `eu-central-1`, cluster `zwanga-api-production-cluster`.
- API `zwanga-api-production-api` : 2 tâches sur 2, définition active `:51` ; `APP_UPDATES_ENABLED` et `APP_UPDATES_FROM_STORES_ENABLED` absents des variables et références SSM.
- Worker `zwanga-api-production-jobs` : 1 tâche sur 1, définition active `:5` ; `BULLMQ_ENABLED=true`, `APP_UPDATES_ENABLED=false`.
- Aucun paramètre SSM sous `/zwanga-api/production/env/APP_UPDATES*` au moment du contrôle.
- L'admin lit `GET /app-updates/status`. Le backend ne renvoie `enabled: true` que si `APP_UPDATES_ENABLED` vaut exactement `true`.

Ces observations expliquaient l'écran de l'admin. L'utilisateur a ensuite créé les paramètres SSM avec les valeurs `true` et `false` ci-dessus et demandé de poursuivre l'activation.

## Contrôle effectué avant la bascule

Une tâche ECS ponctuelle a utilisé l'image déjà en production et une connexion PostgreSQL TLS vérifiée. Le script a imposé `default_transaction_read_only=on`, une transaction `REPEATABLE READ READ ONLY` et des délais de requête ; il n'a pas démarré Nest ni les planificateurs. Résultat :

- Toutes les migrations attendues par l'image déployée étaient déjà appliquées.
- Aucune version active dans `app_store_releases`.
- Aucune campagne active encore éligible selon la fenêtre de sept jours.
- Aucune notification `app_update`, quel que soit son statut.

La tâche de contrôle `09e94aa77e5046feb44f4cb53f7cad18` s'est terminée avec le code 0 et a été confirmée `STOPPED`. Aucun identifiant d'utilisateur ni jeton n'a été extrait dans le compte rendu.

Requêtes de référence pour une prochaine intervention, à exécuter sur une connexion de lecture seule :

```sql
BEGIN READ ONLY;
SET LOCAL statement_timeout = '5s';
SELECT to_regclass('public.app_store_releases') AS releases,
       to_regclass('public.app_update_clients') AS clients,
       to_regclass('public.app_update_installations') AS installations,
       to_regclass('public.app_update_campaigns') AS campaigns;
COMMIT;
```

```sql
BEGIN READ ONLY;
SET LOCAL statement_timeout = '5s';
SELECT r.platform, r.version, r.build,
       COALESCE(to_jsonb(r)->>'comparison', 'version_build') AS comparison,
       r."publishedAt"
FROM app_store_releases AS r
WHERE r.available = true
ORDER BY r.platform, r."publishedAt" DESC
LIMIT 20;

SELECT m.id, m."releaseId", m."createdAt"
FROM app_update_campaigns AS m
WHERE m.active = true AND m."createdAt" > now() - interval '7 days'
ORDER BY m."createdAt" DESC
LIMIT 20;
COMMIT;
```

Lors d'une future activation, si une annonce active existe, examiner sa version, sa disponibilité publique et les destinataires éligibles avant de passer le réglage à `true`. Le worker balaie les annonces actives toutes les 30 secondes et peut mettre en file des notifications dès son redémarrage. Les clés d'événement évitent les doublons, mais ne rendent pas un envoi déjà effectué réversible. Si une requête retourne 20 lignes, sa liste est tronquée : consulter le reste avant de décider.

## Déploiement effectué

1. Lecture des paramètres SSM, des services, de leurs images et des dernières définitions ECS ; vérification des droits du rôle d'exécution.
2. Contrôle PostgreSQL ci-dessus, puis préparation de copies des définitions actives avec uniquement les deux références SSM ajoutées. L'ancienne variable directe `APP_UPDATES_ENABLED=false` du worker a été retirée pour éviter une configuration ambiguë.
3. Enregistrement et déploiement du worker `:7`, puis attente de sa stabilité et vérification de sa santé.
4. Enregistrement et déploiement de l'API `:52`, puis vérification des deux tâches, de l'ALB et des réponses HTTP.
5. Confirmation finale de l'état `COMPLETED` des deux services, sans tâche en attente.

L'intervention a enregistré directement des définitions ECS issues des configurations actives. Aucun build, push, changement de code backend, migration ou `terraform apply` n'a été exécuté. L'auto-découverte SSM prévue dans `infra-aws/ssm.tf` permet au prochain plan Terraform de retrouver ces paramètres ; le script `infra-aws/scripts/deploy-jobs.cjs` propage les réglages de l'API au worker lors des déploiements applicatifs.

## Repli

Remettre `APP_UPDATES_ENABLED=false` dans SSM et redéployer **worker et API** afin que leurs nouvelles tâches relisent le paramètre. Vérifier ensuite `GET /app-updates/status`. Les notifications déjà envoyées ne peuvent pas être rappelées ; le code revalide le réglage lors de la livraison des notifications encore en attente.

## Limites de validation

Le contrôle HTTP a porté sur la route publique `/app-updates/latest`. La page admin authentifiée n'a pas été rejouée et aucune réception push sur téléphone n'a été testée. Aucune annonce ni campagne n'a été créée par l'intervention ; le contrôle préalable ne trouvait aucun destinataire à notifier, car aucune version n'était active.
