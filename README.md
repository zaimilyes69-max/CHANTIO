# Chantio

Gestion de chantier pour artisans du BTP : clients, chantiers, devis, factures (avec facturation électronique), planning, abonnement et compte utilisateur.

Site en ligne : https://chantio-ivory.vercel.app

## Comment c'est organisé

| Fichier | Rôle |
|---|---|
| `index.html` | Page d'entrée, charge tous les scripts |
| `assets/app-7.js` | L'application (compilée) |
| `assets/theme.css` | Design (couleurs, mobile, barre du bas) |
| `assets/motion.css`, `assets/motion.js` | Animations |
| `assets/holo.js` | Maison holographique de l'écran d'accueil |
| `assets/billing.js` | Onglet Abonnement (formules, moyens de paiement) |
| `assets/einvoice.js` | Facturation électronique (Factur-X, statuts) |
| `assets/auth.js` | Onglet Mon compte (connexion / inscription via Clerk) |
| `api/assistant.js` | Assistant IA (appelle l'API Anthropic côté serveur) |
| `api/config.js` | Donne au navigateur la clé publique Clerk |
| `api/stripe-webhook.js` | Reçoit les événements Stripe (paiement, renouvellement, résiliation) et écrit l'état de l'abonnement dans le compte Clerk |
| `lib/clerk-auth.js` | Vérifie côté serveur le compte connecté (jeton Clerk), l'abonnement et le plafond quotidien de l'assistant IA |
| `api/admin.js` + `assets/admin.js` | Page **Gestion** (`#gestion`), réservée au propriétaire : comptes inscrits, abonnements, nommer ou retirer un administrateur |
| `assets/access.js` | Accès réservé : compte obligatoire + abonnement Stripe (essai gratuit de 2 jours géré par Stripe : 0 € puis prélèvement automatique, résiliable à tout moment) |

## Modifier le site

1. Modifiez les fichiers (directement sur GitHub avec le crayon ✏️, ou sur votre ordinateur).
2. Enregistrez (« Commit changes »).
3. Vercel met le site en ligne automatiquement en 1 minute environ.

## Réglages côté Vercel (déjà faits, ne pas mettre dans le code)

- `ANTHROPIC_API_KEY` : clé de l'assistant IA (secrète). L'assistant ne marche que si `CLERK_SECRET_KEY` est aussi réglée : il est réservé aux abonnés (60 messages par jour et par compte, modifiable avec `ASSISTANT_DAILY_LIMIT`).
- `CLERK_PUBLISHABLE_KEY` : clé publique Clerk pour les comptes. Elle n'est plus utilisée : la clé est maintenant écrite dans `index.html` (`window.CHANTIO_CONFIG`), qui passe en priorité.

- `STRIPE_SECRET_KEY` : clé secrète Stripe (secrète).
- `STRIPE_WEBHOOK_SECRET` : secret de signature du webhook Stripe `…/api/stripe-webhook` (secret).
- `CLERK_SECRET_KEY` : clé secrète Clerk, pour écrire l'abonnement dans le compte (secrète).

Ne mettez jamais de clé secrète (`sk-…`) dans les fichiers du dépôt.

## Administrateurs

Deux rôles, du plus haut au plus bas : `owner` (propriétaire : Jabir) puis `admin`. Les deux ont accès à tout.

Un administrateur a accès à tout Chantio (et à l'assistant IA) sans abonnement.
Pour donner le rôle : tableau de bord Clerk → **Users** → choisir le compte → **Metadata** →
**Public** → `{"role": "admin"}` → Save. Pour le retirer, supprimer la ligne `role`.
Le compte doit d'abord exister (la personne s'inscrit sur le site). Un client ne peut pas se donner ce rôle :
les métadonnées publiques ne se modifient que depuis le tableau de bord ou le serveur.
