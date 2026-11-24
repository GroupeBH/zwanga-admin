# Validation manuelle du téléphone

Dans **Utilisateurs → fiche utilisateur → Vérification du téléphone**, renseigner
le motif du contrôle (10 à 300 caractères), puis cliquer sur **Valider sans OTP**.
La fiche est actualisée après la décision. L’application récupère le nouveau
statut `isPhoneVerified` au prochain chargement du profil. Avec la mise à jour
mobile associée, l’écran OTP relit ce statut toutes les 15 secondes tant que le
compte est bloqué et au premier plan, puis laisse continuer après validation.

L’action est réservée aux administrateurs actifs. La validation d’un compte
back-office (administrateur, super administrateur ou marketeur) demande un super
administrateur. La validation est liée au numéro courant du compte ; si la fiche
est devenue obsolète, recharger la fiche et refaire le contrôle.

Le backend expose `PUT /api/v1/admin/users/:userId/phone-verification` avec un JWT
administrateur et le corps suivant :

```json
{
  "phone": "+243810000000",
  "reason": "Contrôle effectué avec le titulaire au bureau."
}
```

La réponse contient uniquement `userId`, `phone` et `isPhoneVerified: true`.
Une validation répétée du même numéro est sans effet supplémentaire. Un numéro
changé renvoie HTTP 409. Un utilisateur absent renvoie HTTP 404 ; les droits
insuffisants renvoient HTTP 403.

Seul le statut de vérification du téléphone est modifié. Le PIN, le KYC,
l’activation du compte et les autres OTP (récupération/modification du PIN,
opérations financières) suivent leurs contrôles habituels. Un changement de
numéro par l’utilisateur réinitialise la vérification du téléphone.

L’événement `admin.phone.manually_verified` est écrit au niveau `warn` dans les
journaux backend, avec l’administrateur, l’utilisateur cible et le motif. Il
reste visible avec le niveau de logs de production par défaut. Le numéro et les
jetons de session ne sont pas ajoutés à cet événement.

Cette fonctionnalité utilise la colonne existante `isPhoneVerified` et ne demande
aucune migration de base de données. Le backend et l’admin doivent tous deux
être déployés pour rendre l’action disponible.
