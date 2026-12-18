# Confirmations financières — 15 décembre 2026

Statut : changements et tests locaux. Aucun déploiement, SMS ni paiement réel.

## Parcours concernés

- Fiche utilisateur > Portefeuille et rubrique Jetons : ajustement réservé au
  super-admin, action OTP `wallet_adjustment`, cible = utilisateur.
- Agents terrain > Classement : bonus réservé au super-admin, action
  `field_performance_bonus`, sans `targetId`. Plafond de 5 000 jetons = 50 000 FC.
- Retrait conducteur > Libérer : `driver_payout_resolve`, cible = retrait.
- Retrait conducteur > Clôturer un succès tardif : `driver_payout_close`.
- Les trois actions OTP préexistantes (versement direct et relances) sont conservées.
  Le rapprochement sans nouvel envoi reste disponible aux admins autorisés.

Finaliser les paramètres, demander explicitement le code, puis confirmer.
Toute modification du destinataire, du montant, du mois, de l'action ou de la
preuve invalide le code saisi. Le choix « libérer » n'est pas un nouvel envoi.
Les attestations métier et la relecture du dossier avant mutation sont conservées.
Les contrôles serveur demeurent l'autorité, même si l'interface est contournée.

## Reprises et confidentialité

L'OTP reste uniquement en mémoire du formulaire et n'est jamais ajouté au
stockage de session. Les actions Redux DevTools des six mutations financières
masquent le code et les métadonnées HTTP. Les ajustements dont la réponse est
perdue conservent leur identifiant et paramètres métier dans le stockage de
session du super-admin/utilisateur cible. Un refus de code ne supprime pas
cette clé : il faut réessayer la même opération avec un nouveau code, pas créer
un deuxième ajustement. Une autre opération réussie obtient une nouvelle clé.

## Vérifications locales

Node 24.22.1, exécution séquentielle :

```powershell
node --max-old-space-size=512 --test --test-concurrency=1 'tests/*.test.cjs' 'lib/features/finance/*.test.cjs' 'lib/features/users/*.test.cjs'
node --max-old-space-size=768 node_modules/typescript/bin/tsc --noEmit --incremental false
```

349 tests réussis (dont 76 financiers ciblés) et TypeScript réussi. Cas couverts :
rôles, absence/refus du code, correspondance du corps OTP/mutation, double clic,
changement d'action/preuve, plafond, réponse perdue/reprise, statut devenu payé.
Prestataires et HTTP simulés ; pas de recette navigateur authentifiée, de build
Next production ni de test de réception d'un SMS. Aucun fichier CSS modifié.

Livrer avec le backend compatible, puis faire une recette contrôlée avec le
super-admin autorisé. Ne jamais retirer les contrôles backend pour rétablir une
ancienne interface. Voir `docs/finance/admin-finance-step-up.md` dans le backend
pour les contrats et réserves de l'audit : rapprochement prestataire terminal,
gel du classement mensuel et second approbateur ne sont pas ajoutés ici.
