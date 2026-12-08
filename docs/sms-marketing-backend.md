# Prompt backend : SMS marketing par Mobishastra

Date : 27 novembre 2026. Dépôt cible : `zwanga-backend`. L'écran est déjà livré
dans `zwanga-admin` (page `/sms-marketing`) et branché sur le contrat
ci-dessous. Les types exacts sont dans
`zwanga-admin/lib/features/smsMarketing/smsMarketingApi.ts`.

Ce document est la consigne pour la personne ou l'agent qui réalise la partie
serveur. Il fixe les décisions déjà prises, le contrat d'API, le modèle de
données, l'envoi par Mobishastra, la désinscription, la sécurité et les tests.

---

## 1. Mission et décisions prises

Permettre à l'équipe d'envoyer des **SMS promotionnels personnalisés** aux
utilisateurs de Zwanga, par campagne, avec le fournisseur déjà utilisé pour les
OTP : **Mobishastra**, via `MobishastraSmsService` et le proxy de sortie à IP
fixe.

Décisions validées par le mainteneur :

1. **Audience** : tous les comptes passagers et conducteurs actifs qui ont un
   numéro, **sauf les désinscrits**.
   - Chaque SMS contient un **lien court de désinscription**.
   - L'équipe peut aussi désinscrire ou réinscrire un numéro à la main.
   - Il n'existe pas de consentement explicite préalable.
2. **Envoi direct** : un administrateur habilité prépare et envoie seul, sans
   approbation par une seconde personne. Il y a deux garde-fous serveur :
   - un **SMS de test de la révision courante** vers le numéro du compte
     connecté est obligatoire avant l'envoi ;
   - l'envoi transmet le **nombre de destinataires affiché**, et le serveur
     refuse si l'audience réelle a trop changé.
3. Les **SMS transactionnels** (OTP, sécurité) ne passent pas par ce module et
   ne sont jamais bloqués par une désinscription.

### Interdits

- Ne pas modifier le transport OTP existant ni son comportement :
  `MobishastraSmsService.sendCode`, les budgets OTP et les messages OTP.
  Ajouter une méthode distincte d'envoi de texte libre, ou un service frère qui
  partage la configuration.
- Ne jamais écrire à un numéro qui n'appartient pas à un compte Zwanga. La
  liste nominative est rapprochée des comptes existants.
- Ne jamais renvoyer automatiquement un SMS dont l'acceptation est incertaine
  (expiration du délai, réponse ambiguë) : comme pour l'OTP, le délai peut
  expirer après une acceptation. Il ne doit jamais y avoir de double SMS.
- Aucun numéro, texte de message, identifiant ou mot de passe Mobishastra dans
  les journaux ou les traces. L'API unitaire porte les secrets dans la query :
  supprimer l'instrumentation de cet appel, comme le fait `sendCode`.
- Aucun envoi réel pendant le développement ou les tests : fournisseur simulé.
  Un envoi réel n'a lieu qu'après une autorisation explicite du mainteneur,
  vers un numéro de test contrôlé.
- Module désactivé par défaut : `SMS_MARKETING_ENABLED=false`.

### À lire avant de coder

- `src/otp/mobishastra-sms.service.ts` : transport, contrôle de la réponse et
  confidentialité ;
- `src/otp/mobishastra-proxy.ts` ;
- `docs/auth/otp-providers.md`, section « Endpoint confirmé et
  confidentialité » ;
- `infra-aws/environments/mobishastra-proxy/README.md` : le proxy Squid
  n'autorise que `mshastra.com` et `valuesms.ae` ;
- `docs/mobile-operations.md` : campagnes push (brouillon, révision, intention
  idempotente, annulation sans rappel), dont s'inspirer ;
- `src/store-management/store.worker.ts` et `store.repository.ts` : file
  PostgreSQL avec baux et `SKIP LOCKED`, sûre avec plusieurs tâches ECS ;
- `docs/finance/README.md`. Les crédits SMS ne sont pas de l'argent client,
  mais ils engagent un coût.

---

## 2. Vérifications préalables chez Mobishastra

Le PDF **Mobishastra API v1.3**, fourni par l'opérateur, n'est pas dans le
dépôt. Seules ses pages 13 et 14 (envoi unitaire) ont été utilisées. Avant de
coder l'envoi, demander le PDF au mainteneur et confirmer :

| Point | Ce qu'il faut établir | Si absent |
| --- | --- | --- |
| Envoi en lot | Une API multi-destinataires est-elle utilisable par le proxy (`mshastra.com`, `valuesms.ae`) ? Un résultat par numéro ? | Envois unitaires `sendurl.aspx`, à débit limité (§ 6) |
| Unicode | Paramètre nécessaire pour les caractères hors GSM ; Mobishastra facture-t-il **é, è, à** en GSM (160) ou en Unicode (70) ? | Envoyer les messages non ASCII en Unicode et le signaler : l'admin compte en GSM 03.38 et devra être aligné |
| Messages longs | Concaténation automatique au-delà de 160 caractères ; facturation par segment | Refuser plus d'un segment tant que ce n'est pas confirmé |
| Accusés de réception | Callback ou interrogation de statut, contenu, authentification | `delivered` reste 0 ; l'admin l'explique déjà |
| Solde de crédit | API de consultation | `credits.balance: null` |
| Expéditeur | Le Sender ID actuel est-il autorisé pour du promotionnel en RDC, ou en faut-il un dédié ? | `SMS_MARKETING_SENDER_ID` séparé, refus d'envoi sinon |
| Codes d'erreur | Crédit insuffisant, numéro invalide, pays non activé, expéditeur refusé | Correspondance avec les codes du § 3.6 |

Le cadre réglementaire des SMS commerciaux en RDC (ARPTC, opérateurs) n'a pas
été vérifié. Le signaler au mainteneur ; ne rien affirmer dans la
documentation.

---

## 3. Contrat d'API

Préfixe : `/admin/sms-marketing`, sous `api/v1`.

Toutes les routes exigent `@Auth()`. Les permissions sont calculées par le
serveur et renvoyées dans `status.permissions`. L'admin s'y fie pour afficher
les boutons, mais **chaque route les vérifie elle-même**.

| Permission | Rôles par défaut | Autorise |
| --- | --- | --- |
| `sms.read` | admin, super_admin, marketer | lire le statut, les campagnes, les destinataires et les désinscriptions |
| `sms.write` | admin, super_admin, marketer | créer, modifier, dupliquer, estimer, s'envoyer un test |
| `sms.send` | admin, super_admin | lancer, planifier, reprendre, annuler |
| `sms.optouts.manage` | admin, super_admin | désinscrire, réinscrire |

Toutes les erreurs portent un `message` en français, compréhensible par un
non-technicien, et un `code` stable (§ 3.6).

### 3.1 Statut

`GET /status` renvoie `SmsServiceStatus` :

```ts
{
  enabled: boolean;                 // SMS_MARKETING_ENABLED
  provider: "mobishastra";
  configured: boolean;              // identifiants, expéditeur et proxy valides (sans appel réseau)
  senderId: string | null;
  credits: { balance: number | null; checkedAt: string | null }; // cache ≤ 15 min, jamais bloquant
  sendingWindow: { start: "08:00"; end: "20:00"; timezone: "Africa/Kinshasa" };
  frequencyCapDays: number;         // défaut 3
  maxRecipientsPerCampaign: number; // défaut 50 000
  maxSegments: number;              // 4, ou 1 tant que la concaténation n'est pas confirmée (§ 2)
  optOut: { suffixExample: string; suffixLength: number }; // ex. " Stop SMS: zwanga.cd/s/Ab3dE9xK"
  placeholders: { key: string; label: string; example: string; maxLength: number }[];
  permissions: string[];
  testPhone: string | null;         // numéro du compte connecté, masqué : "+243 81••••567"
}
```

- `placeholders` contient, pour commencer, uniquement
  `{ key: "prenom", label: "Prénom", example: "Jean", maxLength: 20 }`.
  `{prenom}` vaut le premier mot de `firstName`, tronqué à 20 caractères.
  Vide, il est supprimé avec l'espace qui le précède, et « Bonjour , » devient
  « Bonjour, ».
- `suffixExample` est la mention réellement ajoutée à chaque SMS, avec un code
  d'exemple de même longueur. Elle doit rester en **alphabet GSM**.

### 3.2 Audience

`POST /audience/estimate` reçoit `{ audience: SmsAudience, message: string }`
et renvoie `SmsAudienceEstimate`.

```ts
SmsAudience = {
  roles: ("passenger" | "driver")[];   // vide = les deux ; jamais admin/super_admin/marketer
  phoneVerifiedOnly: boolean;           // défaut true
  activeWithinDays?: number | null;     // lastLoginAt ≥ maintenant − N jours (1..365)
  inactiveForDays?: number | null;      // lastLoginAt < maintenant − N jours, ou jamais connecté
  signedUpFrom?: string | null;         // AAAA-MM-JJ Kinshasa, inclus
  signedUpTo?: string | null;
  trips: "any" | "none" | "atLeastOne"; // trajet terminé, comme passager ou conducteur
  proSubscription: "any" | "active" | "none"; // abonnement Pro actif aujourd'hui (conducteurs)
  kyc: "any" | "approved" | "pending";  // dernier document KYC
  phones?: string[] | null;             // liste nominative E.164, 10 000 au plus ; si présente, remplace les filtres
}
```

- **Rôle conducteur** : utiliser la règle existante du dépôt (voir
  `docs/finance/driver-role-consistency.md`), sans en inventer une autre.
- **Exclusions** : `excluded` compte chaque personne écartée, une seule fois,
  dans le premier motif applicable, dans cet ordre :
  1. `inactiveAccount` : `deletedAt` renseigné, `isActive=false` ou statut
     `suspended`/`inactive` ;
  2. `noPhone`, puis `invalidPhone` (hors E.164) ;
  3. `unverifiedPhone`, si `phoneVerifiedOnly` est demandé ;
  4. `optedOut` ;
  5. `frequencyCap` : un SMS marketing `sent` ou `delivered` dans les
     `frequencyCapDays` derniers jours ;
  6. `duplicates` et `unknownPhones`, pour la liste nominative.
- **Coût** : `segments` est le total réel de SMS, calculé avec les vrais
  prénoms et la mention de désinscription. `credits` = segments ×
  `SMS_MARKETING_CREDITS_PER_SEGMENT` (défaut 1).
- **Performance** : une seule requête agrégée en lecture, qui ne renvoie
  aucune donnée personnelle. Moins de 3 s sur le volume de production, sinon
  ajouter les index nécessaires (§ 4). Limite : 30 estimations par minute par
  compte.

### 3.3 Campagnes

| Route | Corps | Effet |
| --- | --- | --- |
| `GET /campaigns?page&limit&status` | | `Paged<SmsCampaign>`, la plus récente d'abord |
| `POST /campaigns` | `{ requestId, name, message, audience }` | crée un brouillon ; idempotent par `requestId` et acteur |
| `GET /campaigns/:id` | | `SmsCampaign` |
| `PUT /campaigns/:id` | `{ revision, name, message, audience }` | brouillon uniquement ; `revision` +1, ce qui invalide le test |
| `POST /campaigns/:id/test` | `{ revision, requestId }` | envoie la révision au numéro du compte connecté, avec son prénom ; enregistre `test = { sentAt, revision }` seulement si Mobishastra accepte. 5 tests par heure et par compte |
| `POST /campaigns/:id/launch` | `{ revision, requestId, scheduledAt, expectedRecipients }` | voir § 3.4 |
| `POST /campaigns/:id/resume` | `{ revision }` | `paused` vers `sending`, après vérification du motif de la pause |
| `POST /campaigns/:id/cancel` | `{ revision }` | `scheduled`/`sending`/`paused` vers `cancelled` ; les destinataires `queued` passent en `skipped` ; rien n'est rappelé |
| `POST /campaigns/:id/duplicate` | `{ requestId }` | nouveau brouillon avec le même nom suivi de « (copie) », le même message et la même audience |
| `GET /campaigns/:id/recipients?page&limit&status` | | `Paged<SmsRecipient>`, numéro masqué |

`SmsCampaign` reprend le type de l'admin :

- `stats` est `null` pour un brouillon ;
- `failures` regroupe les échecs par `code` ;
- `estimate` est la dernière estimation enregistrée ;
- `createdBy` et `launchedBy` contiennent `{ id, name }` ;
- `message` est conservé **sans** la mention de désinscription.

Validation du message, à chaque création, modification et lancement :

- non vide ;
- `maxSegments` segments au plus dans le cas le plus défavorable (champs à
  leur longueur maximale, mention comprise) ;
- aucun champ `{…}` inconnu ;
- nom de 1 à 80 caractères.

### 3.4 Lancement

Le lancement vérifie, dans une transaction et avec un verrou sur la campagne :

- **Permission et état** : `sms.send`, statut `draft`, `revision` identique.
- **Service** : module activé et fournisseur configuré.
- **Test** : `test.revision === revision`, sinon `SMS_TEST_REQUIRED`.
- **Audience** :
  - recalculée au moment du lancement ;
  - si `|réel − expectedRecipients| > max(10, 10 %)` : 409
    `SMS_AUDIENCE_CHANGED` (« L'audience a changé : 1 230 personnes au lieu de
    1 100. Vérifiez avant d'envoyer. »), sans aucun effet ;
  - si le total dépasse `maxRecipientsPerCampaign` :
    `SMS_AUDIENCE_TOO_LARGE`.
- **Date** :
  - `scheduledAt = null` : départ immédiat ;
  - sinon une date ISO au moins 5 minutes dans le futur et au plus 30 jours
    plus loin ;
  - hors plage d'envoi, l'envoi attend la prochaine ouverture.
- **Idempotence** : par `requestId`. Un même `requestId` renvoie le même
  résultat sans second lancement.

Figer la liste des destinataires :

- **Envoi immédiat** : une ligne `sms_campaign_recipients` par personne
  (`queued`) au lancement, avec le texte rendu, son nombre de segments et son
  code de désinscription.
- **Envoi planifié** : la liste est figée au démarrage et recalculée à ce
  moment-là. L'écart avec l'estimation est conservé dans l'audit.

### 3.5 Désinscriptions

| Route | Corps | Effet |
| --- | --- | --- |
| `GET /opt-outs?page&limit&search` | | `Paged<SmsOptOut>` ; recherche par numéro ou nom ; numéro masqué |
| `POST /opt-outs` | `{ phone, source: "team" \| "support", reason }` | désinscrit ; idempotent ; motif obligatoire (200 caractères au plus) |
| `DELETE /opt-outs/:id` | `{ reason }` | réinscription, à la demande de la personne seulement ; motif obligatoire, audité |

Routes **publiques**, hors de `/admin` :

- **Page** : `GET /sms/s/:code` affiche une page HTML minimale en français,
  sans script ni traceur ni ressource externe : « Ne plus recevoir les SMS
  promotionnels de Zwanga ? », avec un bouton.
- **Confirmation** : `POST /sms/s/:code`. Le premier POST suffit pour qu'une
  personne ne reçoive plus rien. Les POST suivants confirment sans erreur.
- **Pourquoi deux étapes** : les aperçus de liens des messageries chargent la
  page. Un GET ne désinscrit donc jamais.
- **Code** : 8 caractères base62 aléatoires, uniques et valables 12 mois. Il
  n'est rattaché qu'à un destinataire, jamais à un identifiant d'utilisateur
  visible.
- **Code de test** : il affiche la page, n'enregistre rien et l'indique.
- **Limite** : 20 requêtes par minute et par IP. Un code inconnu affiche une
  page neutre : rien ne permet de deviner les codes valides.

La désinscription est rattachée au **numéro normalisé**, et au compte s'il
existe. Elle s'applique à toutes les campagnes, y compris aux listes
nominatives, et survit à la suppression du compte. Source `link` pour le lien
public, avec `campaignName`.

Mention ajoutée à chaque SMS : `" Stop SMS: " + SMS_MARKETING_OPT_OUT_BASE_URL + code`.

- L'URL de base doit être **courte**, sur un domaine Zwanga : chaque caractère
  est facturé. Exemple : `https://zwanga.cd/s/`, servi par le site ou par le
  backend.
- Choisir le domaine avec le mainteneur et le documenter.

### 3.6 Codes d'erreur

| Code | HTTP | Cas |
| --- | --- | --- |
| `SMS_DISABLED` | 503 | module désactivé (routes d'écriture et d'envoi) |
| `SMS_NOT_CONFIGURED` | 503 | identifiants, expéditeur ou proxy manquants |
| `SMS_REVISION_CONFLICT` | 409 | `revision` périmée |
| `SMS_TEST_REQUIRED` | 409 | pas de test réussi pour cette révision |
| `SMS_AUDIENCE_CHANGED` | 409 | écart entre audience attendue et réelle |
| `SMS_AUDIENCE_TOO_LARGE` | 400 | au-delà du maximum |
| `SMS_MESSAGE_TOO_LONG` | 400 | plus de `maxSegments` segments |
| `SMS_UNKNOWN_PLACEHOLDER` | 400 | champ `{…}` inconnu |
| `SMS_NO_TEST_PHONE` | 400 | compte connecté sans numéro |
| `SMS_TEST_RATE_LIMITED` | 429 | plus de 5 tests par heure |
| `SMS_INVALID_STATE` | 409 | action impossible dans l'état actuel |

Codes d'échec par destinataire, dans `failures` et
`SmsRecipient.errorCode`, déjà traduits dans l'admin :

- `PROVIDER_REJECTED`, `PROVIDER_UNAVAILABLE`, `PROVIDER_NOT_CONFIRMED`
  (réponse ambiguë ou délai dépassé, jamais renvoyé) ;
- `INSUFFICIENT_CREDITS`, `INVALID_NUMBER`, `NUMBER_UNREACHABLE`,
  `OPERATOR_REJECTED`, `DELIVERY_EXPIRED` ;
- `OPTED_OUT` (pour `skipped`), `ACCOUNT_CLOSED`, `SENDER_NOT_APPROVED`.

Un autre code s'affiche « Erreur technique (CODE) ».

---

## 4. Modèle de données (migration avec `down`)

- **`sms_campaigns`** :
  - `id uuid` ;
  - `revision int` ;
  - `name`, `message` ;
  - `audience jsonb` ;
  - `status` (`draft`, `scheduled`, `sending`, `paused`, `completed`,
    `cancelled`, `failed`) ;
  - `pauseReason text null` ;
  - `scheduledAt`, `startedAt`, `completedAt`, `cancelledAt` (timestamptz) ;
  - `createdById`, `launchedById` ;
  - `testSentAt`, `testRevision` ;
  - `estimate jsonb` ;
  - `requestKey` unique ;
  - `createdAt`, `updatedAt`.
- **`sms_campaign_recipients`** :
  - `id` ;
  - `campaignId` ;
  - `userId null` ;
  - `phone` (E.164) ;
  - `renderedText` ;
  - `segments` ;
  - `optOutCode` unique ;
  - `status` (`queued`, `sending`, `sent`, `delivered`, `failed`,
    `skipped`) ;
  - `errorCode` ;
  - `providerReference null` ;
  - `leaseId`, `leaseUntil` ;
  - `sentAt`, `deliveredAt`, `createdAt`.

  Contraintes uniques : `(campaignId, phone)` et `(campaignId, userId)`. Index :
  `(campaignId, status)`, `(phone, sentAt)` pour le plafond de fréquence.
  `sending` est un état interne, exposé comme `queued`. Après un délai
  dépassé, la ligne passe en `failed` avec `PROVIDER_NOT_CONFIRMED`, jamais de
  nouveau en `queued`.
- **`sms_opt_outs`** :
  - `id` ;
  - `phone` unique tant qu'elle est active ;
  - `userId null` ;
  - `source` (`link`, `team`, `support`) ;
  - `reason` ;
  - `campaignId null` ;
  - `createdById null` ;
  - `createdAt` ;
  - `removedAt`, `removedById`, `removedReason`.

  Une réinscription conserve l'historique.
- **`sms_audit`** :
  - `actorId` ;
  - `action` ;
  - `campaignId` ;
  - `detail jsonb`, sans numéro en clair ni texte du message ;
  - `createdAt`.
- Index éventuels sur `users` (`lastLoginAt`, `createdAt`) seulement si
  `EXPLAIN ANALYZE` les justifie.

---

## 5. Variables d'environnement

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `SMS_MARKETING_ENABLED` | `false` | active écritures et envois |
| `SMS_MARKETING_SENDER_ID` | `MOBISHASTRA_SENDER_ID` | expéditeur des campagnes, 13 caractères au plus |
| `SMS_MARKETING_SENDING_WINDOW` | `08:00-20:00` | heure de Kinshasa |
| `SMS_MARKETING_FREQUENCY_CAP_DAYS` | `3` | |
| `SMS_MARKETING_MAX_RECIPIENTS` | `50000` | par campagne |
| `SMS_MARKETING_RATE_PER_SECOND` | `2` | débit global, toutes tâches ECS confondues |
| `SMS_MARKETING_DAILY_LIMIT` | `20000` | SMS par jour ; au-delà, l'envoi reprend le lendemain |
| `SMS_MARKETING_CREDITS_PER_SEGMENT` | `1` | |
| `SMS_MARKETING_OPT_OUT_BASE_URL` | aucun (obligatoire pour `configured`) | URL courte |
| `SMS_MARKETING_PAUSE_AFTER_FAILURES` | `20` | échecs fournisseur consécutifs avant la pause |

Les identifiants Mobishastra et le proxy existants sont réutilisés. Documenter
les nouvelles variables dans `.env.example` et dans le guide de production :
noms SSM et nouvelle définition de tâche ECS. Ne rien appliquer sur AWS.

---

## 6. Envoi

- **Planification** : un worker toutes les 10 s.
  - Il démarre les campagnes `scheduled` arrivées à échéance et dans la plage
    horaire.
  - Il réclame des lots de destinataires `queued` (`FOR UPDATE SKIP LOCKED`,
    bail de 2 minutes) en respectant le débit global, coordonné par Redis ou
    PostgreSQL, et la limite quotidienne.
  - Il ne fait rien hors plage, ni si le module est désactivé.
- **Juste avant chaque SMS** : relire la désinscription (sinon `skipped`,
  `OPTED_OUT`) et l'état de la campagne. Une campagne annulée envoie zéro SMS
  de plus.
- **Résultat** :
  - acceptation confirmée : `sent` avec `sentAt` ;
  - refus explicite : `failed` avec le code correspondant ;
  - délai dépassé ou réponse ambiguë : `failed` avec
    `PROVIDER_NOT_CONFIRMED`, **sans nouvel essai**.
- **Pause automatique** : la campagne passe en `paused` avec `pauseReason`
  sur `INSUFFICIENT_CREDITS` ou après `SMS_MARKETING_PAUSE_AFTER_FAILURES`
  échecs fournisseur consécutifs. Les autres campagnes s'arrêtent aussi : le
  problème vient du fournisseur.
- **Fin** : la campagne passe en `completed` quand il ne reste aucun `queued`
  ni `sending`.
- **Accusés de réception**, si Mobishastra les fournit (§ 2) :
  - callback authentifié par un secret dans le chemin, rapproché par
    `providerReference` ;
  - idempotent ;
  - met à jour `delivered`/`deliveredAt`, ou `failed` avec
    `NUMBER_UNREACHABLE`/`DELIVERY_EXPIRED`.
- **Encodage et contenu** : alphabet GSM si possible, sinon le paramètre
  Unicode confirmé au § 2. Le texte est rendu une fois au lancement et figé
  dans `renderedText`.
- **Un seul acteur** : Mobishastra n'envoie jamais de SMS marketing par Keccel
  ni par un autre fournisseur, sans repli automatique.

---

## 7. Tests exigés

- **Unitaires** :
  - rendu de `{prenom}` (vide, long, accents) ;
  - comptage des segments GSM et Unicode, aligné sur
    `zwanga-admin/lib/features/smsMarketing/smsText.ts` : reprendre ses cas de
    test ;
  - validation du message ;
  - plage horaire et fuseau ;
  - génération et unicité des codes de désinscription ;
  - correspondance des réponses Mobishastra avec les codes.
- **PostgreSQL isolé**, avec le harnais existant :
  - chaque filtre d'audience et chaque motif d'exclusion, dans l'ordre du
    § 3.2 ;
  - plafond de fréquence ;
  - figement des destinataires ;
  - concurrence de deux workers : aucun double envoi ;
  - annulation pendant un lot ;
  - pause, puis reprise ;
  - désinscription entre le lancement et l'envoi (`skipped`) ;
  - idempotence de `requestId` et conflits de révision.
- **HTTP et contrôle d'accès** :
  - chaque permission et chaque rôle ;
  - marketer : 403 sur `launch` ;
  - module désactivé : 503 ;
  - `SMS_TEST_REQUIRED` et `SMS_AUDIENCE_CHANGED` sans effet ;
  - routes publiques de désinscription : le GET ne désinscrit pas, POST
    idempotent, code inconnu, limite de requêtes, page sans script.
- **Fournisseur simulé uniquement** : vérifier qu'aucun journal ni aucune trace
  ne contient le numéro, le texte ou le mot de passe (s'inspirer de
  `mobishastra-confidentiality.spec.ts`).
- Build TypeScript de production et suites `src/otp` sans régression.

## 8. Documentation et rapport

- Créer `docs/sms-marketing.md` : règles, états, variables, procédure
  d'activation, rapprochement avec le portail Mobishastra, arrêt d'urgence
  (`SMS_MARKETING_ENABLED=false`, puis renouvellement des tâches).
- Ajouter une entrée au journal technique habituel du dépôt.
- Rapport final à renvoyer :
  1. les fichiers créés ou modifiés ;
  2. les réponses obtenues sur les points du § 2 : lot, Unicode, accusés,
     solde, expéditeur ;
  3. les écarts avec ce contrat, et pourquoi ;
  4. les résultats des tests (commandes et totaux) ;
  5. le débit mesuré avec le fournisseur simulé et le proxy.

  Ne pas déployer, ne pas envoyer de SMS réel et ne rien pousser sans accord
  explicite.

## 9. Critères d'acceptation

- [ ] L'admin `/sms-marketing` fonctionne de bout en bout sans modification de
      code : brouillon, estimation, test, envoi, suivi, annulation,
      duplication, désinscriptions, page Service.
- [ ] Aucun SMS envoyé à un désinscrit, à un compte fermé, à un numéro hors
      Zwanga, ni deux fois au même destinataire pour une campagne.
- [ ] Le lancement exige le test de la révision courante et refuse une
      audience qui a trop changé.
- [ ] Les SMS OTP sont inchangés et ne sont jamais bloqués par ce module.
- [ ] Aucune donnée sensible dans les journaux ou les traces. Tests verts.

## 10. Correctifs locaux après recette BullMQ — 27 novembre 2026

Trois défauts d'interface reproduits contre le backend réel ont été corrigés,
sans changement des styles, du contrat HTTP ni des permissions :

- **Brouillon faussement modifié** : comparaison des champs indépendante de
  l'ordre des clés JSONB ; la réponse de création/mise à jour devient la référence
  du brouillon, y compris les normalisations serveur. Une saisie effectuée pendant
  la requête n'est pas écrasée. Le test SMS de la révision courante reste obligatoire.
- **Liste de numéros vide après rechargement** : synchronisation du texte lors
  du chargement asynchrone de l'audience. Le texte brut en cours de saisie
  (espaces, séparateurs, numéro incomplet) et les changements de mode sont préservés.
- **Destinataire figé « En attente »** : dernier rafraîchissement à la fin,
  l'annulation ou l'échec de la campagne, après une éventuelle requête déjà en
  cours. Aucun polling permanent ajouté ; les pages/filtres réouverts relisent
  aussi leur état serveur.

Vérifications locales :

```bash
node --test tests/smsMarketing.test.cjs
node --max-old-space-size=768 node_modules/typescript/bin/tsc -p tests/smsMarketing.types.json --pretty false
```

22 tests passent (dont 9 régressions ajoutées) et le contrôle TypeScript ciblé
passe. Les 7 scénarios d'intégration backend/BullMQ passent aussi, dont le
parcours navigateur corrigé, sans contournement. La recette inter-dépôts est disponible dans
`zwanga-backend/src/background-jobs/jobs.e2e.spec.ts` : elle exige maintenant un
lancement sans rechargement, la ligne destinataire à jour et une audience
correctement réhydratée. Consulter `zwanga-backend/docs/operations/background-jobs.md`
pour son exécution avec PostgreSQL/Redis jetables et fournisseurs simulés.

Aucun changement de `.env`, envoi SMS réel, push Git ou déploiement effectué.
