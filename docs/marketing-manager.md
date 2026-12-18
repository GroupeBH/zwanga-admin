# Responsable marketing dans le portail Zwanga

Le rôle `marketing_manager` ouvre **Pilotage marketing** à l’adresse `/marketing`. Les comptes **Marketeur** existants conservent leur tableau de bord et leurs droits. Aucun compte ne change de rôle automatiquement.

## Ouvrir l’accès

1. Avant la mise en service, vérifier la migration `1780000172000-MarketingManager` et la compatibilité des workers et de l’API. Un ancien worker peut ignorer les nouveaux critères de ciblage. Les détails techniques figurent dans `docs/marketing-manager.md` du dépôt `zwanga-backend`.
2. En tant que super administrateur, ouvrir **Paramètres → Équipe → Ajouter un membre**. Utiliser un numéro libre et choisir **Responsable marketing**.
3. Transmettre le mot de passe temporaire de manière confidentielle. À la première connexion, ouvrir **Paramètres → Mon compte**. Saisir le mot de passe temporaire dans le premier champ, puis saisir deux fois un nouveau mot de passe différent, de huit caractères au minimum. Les espaces en début et en fin de saisie sont ignorés. Après confirmation, la session se ferme. Se reconnecter avec le nouveau mot de passe pour ouvrir **Pilotage marketing**.
4. Dans **Pilotage marketing → Budget et journal**, le super administrateur fixe le plafond quotidien commun à tous les responsables. Il démarre à **0 crédit**. Les tests SMS consomment aussi ce budget. La journée suit l’heure de Kinshasa. Modifier le plafond conserve les crédits déjà consommés dans la journée.

Le super administrateur peut suspendre le compte ou renouveler son mot de passe depuis **Paramètres**. Les accès aux stores et aux campagnes mobiles dépendent des permissions renvoyées par le serveur. Une attribution personnalisée vide retire ces accès. Le plafond SMS ne limite pas les push.

## Suivre les résultats

- **Vue d’ensemble** compare les inscriptions, les premiers trajets, les abonnements Pro et les retours avec la période précédente de même durée. Après une modification manuelle des dates, utiliser **Appliquer**. Les exports Excel et PDF reprennent les filtres appliqués et tous les intervalles de la période, jusqu’à 366 jours inclus.
- **Zones et agents** regroupe les départs et les performances de parrainage. Le serveur masque les volumes d’une zone sous cinq comptes distincts. Un volume masqué ne vaut pas zéro.
- **Audiences** estime les comptes par profil, segment et zone de départ sur les 90 derniers jours. La zone ne décrit pas le domicile. Chaque canal vérifie ensuite ses propres critères de contact.
- **Promotions** permet de soumettre une offre ou de retirer sa propre proposition en attente. Un super administrateur distinct de l’auteur rend une décision motivée. L’approbation ne modifie aucun paiement.
- **Budget et journal** affiche les crédits et les actions enregistrées. Seul le super administrateur modifie le plafond.

## Préparer une campagne

Les liens **Préparer un SMS** et **Préparer un push** ouvrent un formulaire prérempli. L’ouverture du lien ne sauvegarde et n’envoie rien. Vérifier le profil, le segment et la zone avant de sauvegarder.

- Le responsable sélectionne des comptes avec téléphone vérifié pour les SMS. Les imports de numéros, les listes de destinataires et les désinscriptions individuelles lui sont fermés. Un groupe témoin facultatif permet de comparer les trajets terminés sur sept jours. L’écart reste provisoire tant que la période d’observation est ouverte.
- Les push se limitent à la catégorie marketing. Vérifier l’environnement sélectionné, qui démarre sur `staging` pour un nouveau brouillon. Une personne distincte de l’auteur doit approuver la campagne avant son lancement.
- La gestion des utilisateurs, les dossiers KYC et les paiements restent hors de cet espace.

## Vérifier localement

Depuis `zwanga-admin`, les tests ciblés et la compilation s’exécutent avec les commandes suivantes.

```powershell
node --test tests/marketingManager.test.cjs tests/passwordChange.test.cjs tests/authGuard.test.cjs tests/smsMarketing.test.cjs lib/features/mobileOperations/mobileOperations.test.cjs lib/features/stores/stores.test.cjs
npm.cmd run build
```

Ces commandes ne valident ni la migration en production ni la délivrabilité des SMS ou des push.
