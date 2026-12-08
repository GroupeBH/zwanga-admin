# Prompt backend : états financiers périodiques

Date : 26 novembre 2026. Dépôt cible : `zwanga-backend`. Écran déjà livré dans
`zwanga-admin` (page `/etats-financiers`), branché sur le contrat ci-dessous.

Ce document est la consigne à transmettre à la personne ou à l'agent qui
réalise la partie serveur. Il est autonome : il fixe le contrat, les règles de
valorisation, chaque ligne des états et sa formule, les contrôles de qualité,
les exports et les tests attendus.

---

## 1. Mission

Ajouter au backend un calcul **en lecture seule** des états financiers de
gestion de Zwanga sur une période choisie, avec comparaison facultative :

1. **Compte de résultat** : produits et charges de Zwanga sur la période.
2. **Flux de trésorerie** : argent réellement encaissé et décaissé par les
   prestataires de paiement sur la période.
3. **Situation de fin de période** : ce que Zwanga doit (jetons, gains,
   parrainage, acomptes) et ce qu'on lui doit (crédits, commissions espèces) à
   la date de fin.
4. **Détail par activité** : le résultat et la trésorerie ventilés par activité.

Plus deux exports du même contenu : classeur Excel (`.xls` SpreadsheetML, comme
les autres exports) et PDF.

Ce sont des **états de gestion** calculés à partir des données de la
plateforme, pas des états certifiés SYSCOHADA. Ils ne connaissent pas les frais
hors plateforme (salaires, loyers, frais bancaires, frais des prestataires de
paiement). L'écran et les exports le disent ; ne pas le cacher.

### Interdits

- **Aucune écriture** : aucune table modifiée, aucune écriture de registre,
  aucun appel à un prestataire de paiement. Le calcul tourne dans une
  transaction `READ ONLY`.
- Aucune modification d'un flux financier existant, d'une règle de prix, d'une
  commission ou d'un taux.
- Pas de migration dans ce lot. Si `EXPLAIN ANALYZE` montre un balayage complet
  coûteux, proposer l'index dans un lot séparé, avec méthode `down`, sans
  l'appliquer.
- Aucune donnée personnelle dans la réponse ni dans les exports : uniquement
  des agrégats (ni nom, ni téléphone, ni identifiant d'utilisateur).
- Aucun chiffre inventé : une valeur non reconstituable vaut `null`, avec un
  contrôle qui l'explique, jamais `0`.

### À lire avant de coder

- `docs/finance/README.md` : invariants et contenu exigé de toute modification
  financière, même en lecture seule.
- `docs/finance/atomic-token-trip-settlement.md`, `first-trip-subsidy.md`,
  `purchased-token-withdrawals.md`, `referral-program.md`,
  `driver-electronic-trip-payout.md`, `driver-payout-corrections.md`,
  `token-cash-fallback.md`, `cash-subsidy-credit-reliability.md`.
- `docs/financing-architecture.md` et `docs/zwanga-pro-integration.md`.
- Modèles à réutiliser :
  - `src/admin/admin-analytics.service.ts` : instantané `REPEATABLE READ`,
    `SET LOCAL TIME ZONE 'UTC'` et période ;
  - `src/common/pagination/admin-query.ts` : validation des dates ;
  - `src/wallet/financial-integrity-scan.ts` : contrôle des soldes ;
  - `src/financing/collections/collection-balances.sql.ts` : arriérés ;
  - `src/financing/reporting/credit-reporting.service.ts` ;
  - `src/admin/spreadsheet.ts` et `src/admin/admin-spreadsheets.ts` : `.xls` ;
  - `src/store-management/store-exports.service.ts` : PDF `pdf-lib`.

---

## 2. Contrat d'API

### Routes

| Méthode et route | Rôle |
| --- | --- |
| `GET /admin/finance/statements` | Les quatre états en JSON |
| `GET /admin/finance/statements/export?format=xls\|pdf` | Le même contenu en fichier |

Les deux routes acceptent les paramètres suivants :

| Paramètre | Obligatoire | Format |
| --- | --- | --- |
| `from`, `to` | oui | `AAAA-MM-JJ`, jours calendaires de **Kinshasa**, bornes **incluses** |
| `compareFrom`, `compareTo` | non, les deux ou aucun | même format ; c'est l'admin qui calcule la période de comparaison |

Validation, avec une erreur 400 et un `message` en français :

- dates réelles ;
- `from ≤ to` ;
- `to` au plus tard aujourd'hui à Kinshasa ;
- 366 jours au plus ;
- les mêmes règles pour la comparaison ;
- jamais une seule des deux dates de comparaison.

L'admin ramène déjà une fin future à aujourd'hui ; le serveur la refuse quand
même.

Accès :

- `@Auth() @Roles(UserRole.ADMIN)`, qui ouvre l'accès à `admin` et
  `super_admin`. Un `marketer` reçoit un 403.
- `@SensitiveThrottle(10, 60000)` pour le JSON et `@SensitiveThrottle(3, 60000)`
  pour l'export.
- Swagger documenté.

### Fuseau horaire

Kinshasa est en UTC+1, sans heure d'été. Un jour `J` couvre
`[J−1 23:00 UTC, J 23:00 UTC)`. La période devient donc
`[from − 1 h, (to + 1 jour) − 1 h)` en UTC.

- Les colonnes `timestamp` sans fuseau sont stockées en UTC : comparer après
  `SET LOCAL TIME ZONE 'UTC'`.
- Les colonnes `timestamptz` se comparent directement.

Ne pas réutiliser telle quelle `adminRange`, qui suppose des jours UTC.

La **situation** est calculée « au » dernier instant de `to` (et de
`compareTo`), soit `(to + 1 jour) 00:00 Kinshasa`, borne exclue.

### Réponse

Le type exact est dans `zwanga-admin/lib/features/finance/financialStatementsApi.ts`
(`FinancialStatements`) ; le reproduire à l'identique :

```ts
interface StatementLine {
  id: string;               // stable, voir le catalogue § 4
  label: string;            // libellé exact du catalogue
  definition: string;       // 1 à 2 phrases en français courant (catalogue)
  current: number | null;   // CDF arrondis à 2 décimales ; null = non reconstituable
  previous: number | null;  // période de comparaison ; null sans comparaison
  nature: "positive" | "negative" | "neutral";  // sens d'une hausse pour Zwanga
  segment?: "trips" | "subscriptions" | "tokens" | "referral" | "promotions" | "asset_credit" | "pro" | "other" | null;
  count?: number | null;    // opérations retenues sur la période
  tokens?: { current: number | null; previous: number | null } | null; // quantité si valeur en jetons
  source?: "payments" | "tokens" | "subscriptions" | "referrals" | "credits" | "pro" | "trips" | "bookings" | null;
}
interface StatementSection { id: string; label: string; lines: StatementLine[]; total: StatementLine }
interface Statement {
  id: "income" | "cashFlow" | "position";
  title: string; subtitle: string;
  sections: StatementSection[];
  result: StatementLine | null;
}
interface StatementAmount { current: number; previous: number | null }
interface SegmentRow {
  id: StatementLine["segment"]; label: string;
  revenue: StatementAmount; expenses: StatementAmount; result: StatementAmount;
  cashIn: StatementAmount; cashOut: StatementAmount;
}
interface StatementCheck { code: string; severity: "info" | "warning"; message: string; count?: number | null; amount?: number | null; currency?: string | null }
interface OtherCurrencyTotal { currency: string; cashIn: number; cashOut: number; count: number }
interface FinancialStatements {
  period: { from: string; to: string; timezone: "Africa/Kinshasa" };
  comparison: { from: string; to: string } | null;
  currency: "CDF";
  generatedAt: string;          // ISO
  tokenValueCdf: number;        // valeur d'un jeton à la fin de la période
  statements: { income: Statement; cashFlow: Statement; position: Statement };
  segments: SegmentRow[];
  otherCurrencies: OtherCurrencyTotal[];
  checks: StatementCheck[];
}
```

Conventions :

- **Lignes** : toutes les lignes du catalogue sont toujours présentes, même à
  zéro, dans l'ordre du catalogue. Dans une section, les montants sont positifs
  ; seuls les soldes (résultat, flux net) peuvent être négatifs.
- **Sous-totaux** : `total` d'une section = somme de ses lignes. Si une ligne
  vaut `null`, le total exclut cette ligne et le contrôle
  `POSITION_NOT_RECONSTRUCTIBLE` le signale.
- **Nature** : produits, encaissements et créances sont `positive` ; charges,
  décaissements et dettes sont `negative` ; les soldes sont `positive`.
- **Comparaison** : `previous` est calculé avec les mêmes formules sur
  `compareFrom..compareTo`, dans le **même instantané**.

---

## 3. Règles de valorisation communes

### Monnaie et unités

- Les colonnes `numeric(·,2)` sont en CDF.
- Les colonnes `*Minor` sont des centimes de CDF : diviser par 100.
- Tous les montants `wallet_*`, `referral_accounts` et
  `referral_ledger_entries.amountTokens` sont en **jetons**, quelle que soit la
  valeur de la colonne `currency` (le défaut DB `'CDF'` des tables wallet est
  trompeur ; l'application écrit `'PTS'`, les anciennes lignes `'POINTS'`).
- Les montants **USD**, en paiements, abonnements anciens ou
  `pro_service_ledger`, ne sont jamais convertis ni additionnés aux CDF. Ils
  vont dans `otherCurrencies` pour la période principale.

### Valeur des jetons

Il n'y a pas de taux sur `wallet_ledger_entries`. Appliquer dans cet ordre :

1. **Le taux figé de l'opération** quand il existe :
   - `bookings.cashCommissionTokenValue` ;
   - `cash_commissions.moneyPerToken` ;
   - `payment_transactions.amount / tokenQuantity` pour un achat ;
   - `wallet_withdrawals.moneyPerToken` ;
   - `referral_rewards.sourceMoneyPerToken` ;
   - `referral_withdrawals.moneyPerToken` ;
   - `driver_cash_exception_trips.moneyPerToken`.
2. Sinon, un **barème daté** `TOKEN_VALUE_SCHEDULE` défini une seule fois dans
   le code : 100 FC à l'origine, 25 FC (migration `1780000070000`), puis 10 FC
   (migration `1780000080000`, `TOKEN_VALUE_CDF=10`).
   - **Les dates de bascule en production ne sont pas connues.** Les déduire
     des données : premier `bookings.createdAt` avec
     `cashCommissionTokenValue` = 25, puis = 10, recoupé avec le ratio
     `amount / tokenQuantity` des achats.
   - Consigner les dates retenues et la requête utilisée dans la
     documentation.
   - Tant qu'elles ne sont pas confirmées, émettre le contrôle
     `TOKEN_VALUE_SCHEDULE_UNCONFIRMED`.

Un solde de jetons dans la situation est valorisé au taux en vigueur à la date
de fin. Les jetons n'ont jamais été réévalués : 100 jetons achetés à 100 FC
valent aujourd'hui 1 000 FC. C'est voulu, et le contrôle
`TOKEN_VALUE_HISTORY` l'explique.

### Statuts, dates et doublons

- **Paiements** : `payment_transactions.status = 'succeeded'` est le seul
  succès final, daté par `paidAt`.
  - Pour la trésorerie, cette table fait foi, pas les statuts de
    `driver_payouts`, `referral_withdrawals` ou `wallet_withdrawals`, qui
    peuvent diverger (libération puis succès tardif).
  - Une bascule de prestataire réutilise la même ligne : regrouper selon le
    `provider` final.
- **Doublons** : plusieurs `trip_booking` réussis pour une même réservation
  (`relatedEntityId`) ne comptent qu'une fois, le premier `paidAt`. Les autres
  alimentent `DUPLICATE_TRIP_PAYMENTS`.
- **Comptes de test** : il n'existe aucun marqueur de test ou de bac à sable.
  Ne rien exclure sans règle documentée.
- **Comptes supprimés** : les utilisateurs supprimés logiquement (`deletedAt`)
  restent inclus, car leurs opérations ont eu lieu.

---

## 4. Catalogue des lignes

Les libellés, définitions et identifiants ci-dessous sont **le contrat**.
L'écran, l'Excel et le PDF les affichent tels quels.

- Une formule à corriger après lecture du code se corrige, en gardant
  l'identifiant, et se signale dans le rapport final (§ 9).
- Un flux supplémentaire découvert se signale, sans créer d'identifiant
  silencieusement.

### 4.1 Compte de résultat (`income`)

- `title` : « Compte de résultat ».
- `subtitle` : « Ce que Zwanga a gagné et ce que ses promotions lui ont coûté sur la période. »

Section `income.revenue` : « Produits ».

| id | Libellé | Formule (période `[a, b)`) | segment · source | définition affichée |
| --- | --- | --- | --- | --- |
| `income.trip_commissions` | Commissions sur trajets payés en ligne ou en jetons | Σ `driver_earnings.commissionAmount`, `status <> 'cancelled'`, `createdAt` dans la période ; count = lignes `commissionAmount > 0` | trips · trips | « 5 % prélevés sur les trajets réglés par Mobile Money ou en jetons, y compris la part en jetons d'un paiement mixte. » |
| `income.cash_commissions` | Commissions sur trajets payés en espèces | Σ `cash_commissions.commissionAmount`, `state = 'captured'`, jointure stricte `bookings.id = cash_commissions."bookingId"` (exclut les clés de demande et les clés aléatoires) ; date = `COALESCE(bookings."cashReceivedAt", bookings."droppedOffAt")` | trips · trips | « Commission due par le conducteur sur les trajets encaissés en espèces, qu'elle soit déjà payée en jetons ou encore due. » |
| `income.cash_penalties` | Pénalités sur les trajets en espèces | Σ `driver_cash_exception_trips."penaltyAmount" > 0`, `confirmedAt` dans la période (relire la doc des exceptions espèces et ajuster la définition si besoin) | trips · trips | « Pénalités appliquées à partir de la deuxième infraction aux règles des trajets en espèces. » |
| `income.subscriptions_money` | Abonnements Pro payés en Mobile Money | Σ `payment_transactions.amount`, `purpose = 'subscription_pro'`, succès, CDF, `paidAt` | subscriptions · subscriptions | « Abonnements Pro réglés par Mobile Money ; les essais gratuits n'en font pas partie. » |
| `income.subscriptions_tokens` | Abonnements Pro payés en jetons | Σ \|`wallet_ledger_entries.amount`\| de type `subscription_payment` × valeur du jeton à la date ; `tokens` = quantité | subscriptions · subscriptions | « Abonnements Pro réglés avec des jetons, valorisés au prix du jeton du jour du paiement. » |
| `income.financing_fees` | Frais de crédit remboursés | Pour chaque `asset_credits` avec `creditFeeMinor > 0` et `principalMinor > 0` : Σ `asset_credit_entries."amountMinor"` de la période, hors `kind = 'discount'`, reversals compris, × `creditFeeMinor / principalMinor`, ÷ 100 | asset_credit, ou pro pour `policyVersion = 'zwanga-pro-v1'` · credits | « Part des frais de crédit (matériel, véhicules, Zwanga Pro) contenue dans les remboursements reçus sur la période. » |

Total `income.revenue_total` : « Total des produits ».

Section `income.expenses` : « Charges de promotion et de parrainage ».

| id | Libellé | Formule | segment · source | définition |
| --- | --- | --- | --- | --- |
| `income.first_trip_subsidy` | Subventions du premier trajet | Σ `bookings."zwangaSubsidyAmount"` si `firstTripSubsidyApplied`, pour les réservations ayant une ligne `driver_earnings` non annulée ; date = `driver_earnings.createdAt` | promotions · bookings | « Part du premier trajet payée par Zwanga à la place du passager (60 %, au plus 7 500 FC). » |
| `income.welcome_bonus` | Bonus de bienvenue | Σ `welcome_bonus_grants.amount` × valeur du jeton à `createdAt` ; `tokens` = quantité | promotions · tokens | « Jetons offerts après la vérification d'identité, valorisés au prix du jeton du jour. » |
| `income.trip_loyalty` | Récompenses de fidélité | Σ entrées `loyalty_reward` liées à `trip_loyalty_base`, `trip_loyalty_bonus` ou à l'ancien type `booking` × valeur à la date | promotions · tokens | « Jetons offerts après chaque trajet terminé. » |
| `income.subscription_rewards` | Bonus offerts aux abonnés | Σ entrées `subscription_reward` × valeur à la date | promotions · tokens | « 25 jetons offerts à chaque abonnement Pro payé. » |
| `income.referral_rewards` | Commissions de parrainage | Σ `referral_rewards."rewardAmount"` créées dans la période − Σ `rewardAmount` des récompenses `reversed` dont `reversedAt` est dans la période + entrées anciennes `attribution_bonus` de la période × valeur à la date | referral · referrals | « 1 % des abonnements et trajets des filleuls, reversé aux parrains, après déduction des récompenses annulées. » |
| `income.manual_token_credits` | Jetons ajoutés à la main (solde net) | Σ entrées `admin_adjustment` (crédits − débits) × valeur à la date ; jamais négatif dans la section : si le net est négatif, mettre 0 et le signaler dans `MANUAL_ADJUSTMENTS_NET_DEBIT` | tokens · tokens | « Ajustements faits par l'équipe dans les portefeuilles : gestes commerciaux ou corrections. » |
| `income.early_settlement_discounts` | Remises pour remboursement anticipé | Σ `asset_credit_entries."amountMinor"` de `kind = 'discount'`, ÷ 100 | pro · credits | « Réduction accordée quand un conducteur solde son crédit Zwanga Pro en avance. » |

Total `income.expenses_total` : « Total des charges ».

Résultat `income.net_result` : « Résultat de la période » = produits − charges,
`nature: positive`. Définition : « Produits moins charges enregistrés par la
plateforme. Les frais hors plateforme et les frais des prestataires de
paiement n'y figurent pas. »

Ne **pas** compter en produit :

- les paiements de trajet des passagers : seule la commission revient à
  Zwanga ;
- les achats de jetons : c'est une dette envers l'utilisateur ;
- les ventes ou marges Zwanga Pro : le coût d'achat n'est pas figé dans les
  contrats ;
- les ajustements de prix rendus en jetons (`booking_fare_adjustment`) : ils
  sont visibles dans la situation via les jetons.

### 4.2 Flux de trésorerie (`cashFlow`)

- `title` : « Flux de trésorerie ».
- `subtitle` : « L'argent réellement reçu et versé par Mobile Money sur la période. L'argent des trajets payés en espèces reste chez les conducteurs et n'y figure pas. »

Base commune : `payment_transactions`, statut `succeeded`, devise CDF, `paidAt`
dans la période, sauf mention contraire. `source` = payments.

Section `cash.in` : « Encaissements ».

| id | Libellé | Formule | segment | définition |
| --- | --- | --- | --- | --- |
| `cash.in.token_purchases` | Achats de jetons | purpose `wallet_top_up` | tokens | « Jetons achetés par les utilisateurs. Cet argent reste dû en jetons tant qu'ils ne sont pas utilisés. » |
| `cash.in.trip_payments` | Paiements de trajets en ligne | purpose `trip_booking`, une seule fois par réservation | trips | « Trajets réglés par Mobile Money. La part du conducteur lui sera reversée. » |
| `cash.in.subscriptions` | Abonnements Pro | purpose `subscription_pro` | subscriptions | « Abonnements Pro payés par Mobile Money. » |
| `cash.in.other` | Autres paiements reçus | purpose `generic`, ou tout purpose entrant non listé ici (qui déclenche aussi `UNCLASSIFIED_PURPOSES`) | other | « Paiements reçus qui ne relèvent d'aucune catégorie ci-dessus. » |
| `cash.in.services_declared` | Sommes reçues par Zwanga Services (déclarées) | `pro_service_ledger` `kind IN ('deposit','repayment')`, CDF, `createdAt`, ÷ 100 ; `source` = pro | pro | « Acomptes et remboursements enregistrés à la main par l'équipe : argent reçu hors de la plateforme. » |

Total `cash.in_total` : « Total encaissé ».

Section `cash.out` : « Décaissements ».

| id | Libellé | Formule | segment | définition |
| --- | --- | --- | --- | --- |
| `cash.out.driver_payouts` | Versements des gains aux conducteurs | purpose `driver_payout` | trips | « Gains versés aux conducteurs sur leur compte Mobile Money. » |
| `cash.out.referral_payouts` | Retraits de parrainage | purpose `referral_payout` | referral | « Gains de parrainage retirés par les parrains. » |
| `cash.out.token_withdrawals` | Retraits de jetons (ancien service) | purpose `wallet_payout` | tokens | « Retraits de jetons achetés, possibles avant le 14 octobre 2026. » |
| `cash.out.admin_payouts` | Virements libres de Zwanga | purpose `admin_payout` | other | « Virements envoyés par un super-administrateur depuis les fonds Zwanga. » |
| `cash.out.refunds` | Remboursements de paiements | `pawapay_refunds`, `status = 'completed'`, CDF, `completedAt` | other | « Paiements remboursés aux clients par PawaPay. » |
| `cash.out.services_funding` | Avances versées par Zwanga Services (déclarées) | `pro_service_ledger` `kind = 'funding'`, CDF, `createdAt`, ÷ 100 ; `source` = pro | pro | « Avances enregistrées à la main par l'équipe : argent versé hors de la plateforme. » |

Total `cash.out_total` : « Total décaissé ».

Résultat `cash.net` : « Flux net de trésorerie » = encaissé − décaissé.
Définition : « Différence entre l'argent reçu et l'argent versé ; ce n'est pas
le solde des comptes de Zwanga. »

### 4.3 Situation de fin de période (`position`)

- `title` : « Situation de fin de période ».
- `subtitle` : « Ce que Zwanga doit et ce qu'on lui doit, au dernier jour de la période. Ce n'est pas un bilan complet : la trésorerie réelle des comptes n'est pas connue de la plateforme. »

`current` est calculé « au » `to` et `previous` « au » `compareTo`.

Une ligne qui ne peut être reconstituée qu'à l'instant présent vaut `null`
quand la date demandée est passée. Elle est calculée quand la date est
aujourd'hui, car la période en cours se termine aujourd'hui. Le contrôle
`POSITION_NOT_RECONSTRUCTIBLE` liste les lignes concernées.

Section `position.liabilities` : « Ce que Zwanga doit ». `nature` = negative.

| id | Libellé | Formule à la date `t` | segment · source | définition |
| --- | --- | --- | --- | --- |
| `position.tokens_purchased` | Jetons achetés non utilisés | Σ `COALESCE("withdrawableAmount", 0)` des entrées `createdAt < t` × valeur du jeton à `t` ; `tokens` = quantité | tokens · tokens | « Jetons payés par les utilisateurs et pas encore dépensés. » |
| `position.tokens_other` | Jetons offerts ou anciens non utilisés | Σ `amount` − la ligne précédente, en jetons, × valeur à `t` | tokens · tokens | « Jetons offerts (bonus, fidélité) ou dont l'origine n'était pas encore enregistrée, pas encore dépensés. » |
| `position.driver_earnings` | Gains des conducteurs à verser | Σ (`netAmount` − remboursements de crédit déduits avant `t`) des `driver_earnings` non annulés `createdAt < t` − Σ paiements `driver_payout` réussis `paidAt < t`. Les déductions datées se reconstruisent avec `asset_credit_entries.createdAt` (kind `trip_earning`) et `pro_credit_journals.createdAt` (`driver_payable`), car `proRepaymentAmount` n'a pas de date propre. | trips · payments | « Part des conducteurs sur les trajets payés en ligne, moins ce qui leur a déjà été versé. » |
| `position.referral_balances` | Gains de parrainage à verser | Σ `referral_ledger_entries."amountTokens"` des seaux `pending`, `available`, `reserved` avant `t` × taux de retrait (10 FC) ; `tokens` = quantité | referral · referrals | « Gains des parrains pas encore retirés, valorisés au taux de retrait. » |
| `position.pro_deposits` | Acomptes et avances reçus (Zwanga Pro) | solde créditeur de `deposit_liability` + `prepayment_liability` dans `pro_credit_journals` avant `t`, ÷ 100 | pro · credits | « Acomptes et paiements d'avance des conducteurs pas encore affectés à leur crédit. » |
| `position.supplier_payable` | Dû aux fournisseurs (Zwanga Pro) | solde créditeur de `supplier_payable` avant `t`, ÷ 100 | pro · credits | « Prix des produits financés à régler aux fournisseurs. Les paiements aux fournisseurs ne sont pas encore suivis par la plateforme. » |

Total `position.liabilities_total` : « Total de ce que Zwanga doit ».

Section `position.receivables` : « Ce que l'on doit à Zwanga ». `nature` = positive.

| id | Libellé | Formule à la date `t` | segment · source | définition |
| --- | --- | --- | --- | --- |
| `position.credit_outstanding` | Crédits restant à rembourser | pour les `asset_credits` activés avant `t`, hors `declined`/`cancelled` : max(0, `principalMinor` − Σ `asset_credit_entries."amountMinor"` avant `t`) ÷ 100 | asset_credit · credits | « Reste dû sur les crédits matériel, véhicules et Zwanga Pro. » |
| `position.credit_overdue` | dont échéances en retard | arriérés selon `collection-balances.sql.ts` ; **instant présent seulement** | asset_credit · credits | « Partie du reste dû dont l'échéance est dépassée. Incluse dans la ligne précédente : ne pas l'additionner. » |
| `position.cash_commission_debts` | Commissions espèces dues par les conducteurs | Σ `"debtTokens"` × `"moneyPerToken"` des `cash_commissions` `captured` ; **instant présent seulement** | trips · trips | « Commissions sur trajets en espèces que les conducteurs n'ont pas encore payées. » |
| `position.cash_penalty_debts` | Pénalités espèces non réglées | Σ `penaltyAmount` confirmés avant `t` − Σ \|`cash_penalty`\| du registre avant `t` × `moneyPerToken` | trips · trips | « Pénalités appliquées et pas encore payées. » |
| `position.services_advances` | Avances Zwanga Services à récupérer (déclarées) | solde `funding − repayment` selon `pro-service.policy.ts` avant `t`, CDF, ÷ 100 | pro · pro | « Avances accordées hors plateforme et pas encore remboursées. » |

Total `position.receivables_total` : « Total de ce que l'on doit à Zwanga ».
**`position.credit_overdue` est exclu du total**, puisqu'elle est déjà incluse
dans la ligne précédente ; le documenter.

`result` = `null`. Additionner dettes et créances n'aurait pas de sens sans la
trésorerie réelle.

### 4.4 Détail par activité (`segments`)

- **Lignes** : une `SegmentRow` par segment, dans l'ordre `trips`,
  `subscriptions`, `tokens`, `referral`, `promotions`, `asset_credit`, `pro`,
  `other`, même à zéro.
- **Libellés** : « Trajets », « Abonnements », « Jetons », « Parrainage »,
  « Promotions et bonus », « Crédit matériel », « Zwanga Pro », « Autres ».
- **Calcul** :
  - `revenue` = Σ des lignes de `income.revenue` de ce segment ;
  - `expenses` = Σ des lignes de `income.expenses` ;
  - `result` = revenue − expenses ;
  - `cashIn` et `cashOut` = Σ des lignes `cash.in` et `cash.out`.
- **Invariant testé** : la somme des segments égale les totaux des états.

---

## 5. Contrôles de qualité (`checks`)

Chaque contrôle porte un `code` stable, un `message` en français compréhensible
par un administrateur non technique et, quand c'est utile, `count`, `amount` et
`currency`. Ne l'émettre que s'il s'applique.

| code | sévérité | quand | message (à adapter) |
| --- | --- | --- | --- |
| `PERIOD_IN_PROGRESS` | warning | `to` = aujourd'hui | « La période n'est pas terminée : les chiffres s'arrêtent à aujourd'hui et peuvent encore évoluer. » |
| `PENDING_PAYMENTS` | info (warning si créés depuis plus de 24 h) | paiements `pending`/`initiated` créés dans la période | « Des paiements étaient encore en attente : ils ne sont pas comptés. » |
| `PAYOUTS_IN_FLIGHT` | info | versements en cours à la date de fin | « Des versements étaient en cours : leur montant reste compté dans ce que Zwanga doit. » |
| `DUPLICATE_TRIP_PAYMENTS` | warning | plusieurs `trip_booking` réussis pour une réservation | « Des trajets ont été payés plusieurs fois : un seul paiement par trajet est compté, les autres sont à rembourser. » |
| `TOP_UP_WITHOUT_TOKENS` | warning | `wallet_top_up` réussi sans entrée `top_up` | « Des achats de jetons ont été encaissés sans que les jetons soient crédités. » |
| `WALLET_LEDGER_MISMATCH` | warning | `financial-integrity-scan` trouve des écarts entre solde et registre (à l'instant présent) | « Des portefeuilles ont un solde différent de leur historique : la situation en jetons peut être faussée. » |
| `LEGACY_TOKEN_ORIGIN` | info | entrées avec `withdrawableAmount` NULL avant la date de fin | « Des jetons anciens n'ont pas d'origine enregistrée : ils sont classés avec les jetons offerts. » |
| `TOKEN_VALUE_HISTORY` | info | toujours | « Les jetons sont valorisés au prix en vigueur à la date de chaque opération (100, puis 25, puis 10 FC) ; les soldes, au prix du dernier jour. » |
| `TOKEN_VALUE_SCHEDULE_UNCONFIRMED` | warning | dates de bascule non confirmées | « Les dates de changement du prix du jeton restent à confirmer : les montants en jetons anciens sont approximatifs. » |
| `NO_PROVIDER_FEES` | info | toujours | « Les frais facturés par FlexPay et PawaPay ne sont pas enregistrés : ils ne figurent pas dans les charges. » |
| `DECLARED_SERVICE_ENTRIES` | info | entrées `pro_service_ledger` dans la période | « Des montants Zwanga Services ont été saisis à la main par l'équipe : ils ne viennent pas d'un prestataire de paiement. » |
| `PRO_MARGINS_EXCLUDED` | info | contrats Zwanga Pro activés dans la période | « Les ventes Zwanga Pro ne sont comptées que par leurs frais de crédit : le coût d'achat des produits n'est pas figé dans les contrats. » |
| `SUPPLIER_SETTLEMENT_NOT_TRACKED` | info | `position.supplier_payable` > 0 | « Les paiements aux fournisseurs ne sont pas suivis : la somme due peut déjà être partiellement réglée. » |
| `POSITION_NOT_RECONSTRUCTIBLE` | info | au moins une ligne de situation `null` | « Certains soldes ne peuvent être recalculés qu'à la date du jour : … » (lister les libellés) |
| `MANUAL_ADJUSTMENTS_NET_DEBIT` | info | ajustements manuels nets débiteurs | « Les ajustements manuels ont retiré plus de jetons qu'ils n'en ont ajouté. » |
| `UNCLASSIFIED_PURPOSES` | warning | purpose de paiement inconnu du catalogue | « Des paiements d'un type non prévu ont été classés dans "Autres" : à faire vérifier. » |

`otherCurrencies` : totaux USD (ou autre) de la période principale.

- `payment_transactions` réussis : entrée ou sortie selon le `purpose`.
- `pro_service_ledger` : `deposit`/`repayment` en entrée, `funding` en sortie.
- `count` = nombre d'opérations.

---

## 6. Exports

`GET /admin/finance/statements/export` prend les mêmes paramètres que le JSON
et `format=xls|pdf`. Le contenu doit être **identique au JSON** : construire
l'export à partir du même objet calculé.

- **Réponse** : `Content-Disposition: attachment;
  filename="zwanga-etats-financiers-{from}_{to}.{xls|pdf}"` et le bon
  `Content-Type`. En cas d'erreur, du JSON avec `message`, jamais un fichier
  vide.
- **XLS** : SpreadsheetML via `src/admin/spreadsheet.ts`.
  - Feuilles : « Synthèse », « Compte de résultat », « Flux de trésorerie »,
    « Situation », « Par activité », « Contrôles », « Méthode » (une ligne par
    `id` : libellé et définition).
  - Montants en cellules **numériques**, en CDF ; colonnes Période,
    Comparaison, Écart.
  - En-tête : période, comparaison, date de calcul, valeur du jeton, mention
    « États de gestion, non certifiés ».
- **PDF** : `pdf-lib`, A4, plusieurs pages si besoin, contenant :
  - le titre et les périodes ;
  - un tableau par état avec sous-totaux en gras ;
  - les contrôles et la mention de non-certification ;
  - un pied de page avec le numéro de page et la date de calcul.

  Les polices standard (WinAnsi) ne contiennent ni « − » (U+2212) ni l'espace
  fine insécable (U+202F) : remplacer par « - » et une espace simple. Vérifier
  les accents.
- Journaliser chaque export (acteur, période, format) dans l'audit admin
  existant s'il y en a un. Sinon, ajouter une ligne de log applicatif sans
  montant ni donnée personnelle.

---

## 7. Performance et robustesse

- Un seul instantané `REPEATABLE READ READ ONLY` pour les deux périodes et la
  situation, avec `SET LOCAL TIME ZONE 'UTC'` et `statement_timeout` de 15 s
  au plus.
- Requêtes agrégées par famille (paiements, registre de jetons, gains, crédits,
  parrainage) plutôt qu'une requête par ligne.
- Mesurer sur une copie de volume réaliste et noter les temps dans la
  documentation.
- Cache facultatif, de 10 minutes au plus, uniquement pour une période close
  (`to` < aujourd'hui), avec une clé contenant les quatre dates. Jamais de
  cache quand la période inclut aujourd'hui.
- Si le délai est dépassé, répondre 503 avec un `message` en français (« Le
  calcul prend trop de temps : choisissez une période plus courte. »), sans
  état partiel.

---

## 8. Tests exigés

- **Unitaires** :
  - conversion des jours de Kinshasa en bornes UTC, avec le passage de minuit
    et le 31 décembre ;
  - barème des jetons ;
  - catalogue (identifiants uniques, libellés présents, ordre) ;
  - validation des paramètres (400 et messages).
- **PostgreSQL isolé**, avec le harnais existant (`AUDIT_TEST_POSTGRES_BIN`,
  comme `src/store-management/store-postgres.spec.ts`). Un scénario contenant
  au moins une opération de chaque flux, y compris :
  - un trajet électronique, un en jetons, un en espèces et un mixte ;
  - une subvention, un bonus de bienvenue à 25 FC et un à 10 FC, une
    fidélité ;
  - deux abonnements, l'un en argent, l'autre en jetons ;
  - une récompense de parrainage, puis son annulation ;
  - un versement conducteur réussi et un en cours ;
  - un achat de jetons, un double paiement de trajet et un paiement USD ;
  - un crédit avec frais, remboursement, remise et reversal ;
  - une entrée `pro_service_ledger`.

  Vérifier chaque ligne, les totaux, les segments, la situation avant et après
  une opération, une opération à 23 h 30 UTC (qui tombe le lendemain à
  Kinshasa), l'exclusion des USD et le dédoublonnage. Vérifier aussi qu'aucune
  écriture n'a lieu : transaction READ ONLY, comptage des tables inchangé.
- **HTTP/RBAC** :
  - admin et super_admin : 200 ;
  - marketer : 403 ;
  - paramètres invalides : 400 ;
  - export : bon type, bon nom de fichier, XLS bien formé, PDF commençant par
    `%PDF` avec plusieurs pages pour un long contenu.
- Build TypeScript de production et suites `src/admin`, `src/wallet`,
  `src/financing`, `src/driver-settlements`, `src/referrals`, sans régression.

---

## 9. Documentation et rapport

- Créer `docs/finance/financial-statements.md`. Il contient :
  - chaque ligne avec sa formule SQL résumée ;
  - les règles de valorisation et les dates de bascule des jetons retenues,
    avec la requête qui les établit ;
  - les limites ;
  - les temps mesurés ;
  - la procédure de rapprochement avec les exports existants : paiements,
    registre des jetons, crédits.
- Entrée dans `docs/finance/CHANGELOG.md` et lien dans le registre de
  `docs/finance/README.md`, au format exigé par le README.
- Rapport final à renvoyer :
  1. les fichiers créés ou modifiés ;
  2. les écarts avec ce document, ligne par ligne, et pourquoi ;
  3. les dates de bascule des jetons confirmées ou non ;
  4. les flux découverts et non classés ;
  5. les résultats des tests (commandes et totaux) ;
  6. un exemple de réponse JSON anonymisée sur une période réelle, en local ou
     en staging.

  Ne pas déployer et ne rien pousser sans accord explicite.

## 10. Critères d'acceptation

- [ ] Les deux routes respectent le contrat du § 2. L'admin
      `/etats-financiers` les affiche sans modification de code.
- [ ] Les lignes, identifiants et libellés sont ceux du § 4. Les totaux, le
      résultat et les segments sont cohérents (tests d'invariants).
- [ ] Aucune écriture, aucune donnée personnelle, aucun montant USD additionné
      aux CDF, aucune valeur non reconstituable remplacée par 0.
- [ ] Les contrôles du § 5 sont émis dans les cas testés.
- [ ] Les exports XLS et PDF contiennent les mêmes chiffres que le JSON.
- [ ] La documentation et le CHANGELOG financier sont à jour. Les tests
      passent.
