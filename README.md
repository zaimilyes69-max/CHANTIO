# Chantio

Gestion de chantier pour artisans du BTP : clients, chantiers, devis, factures (avec facturation électronique), planning, abonnement et compte utilisateur.

Site en ligne : https://chantio.xyz (l’adresse chantio-ivory.vercel.app redirige vers chantio.xyz, sauf /api)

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
| `api/config.js` | Donne au navigateur la clé publique Clerk |
| `api/stripe-webhook.js` | Reçoit les événements Stripe (paiement, renouvellement, résiliation) et écrit l'état de l'abonnement dans le compte Clerk |
| `lib/clerk-auth.js` | Vérifie côté serveur le compte connecté (jeton Clerk), et l'abonnement |
| `api/admin.js` + `assets/admin.js` | Page **Gestion** (`#gestion`, onglet visible seulement par les propriétaires) : comptes inscrits avec filtres, tri, recherche et export CSV ; fiche de chaque compte pour nommer un propriétaire, nommer ou retirer un administrateur, bloquer, débloquer ou supprimer |
| `assets/sync.js` + `supabase.sql` | Sauvegarde en ligne : les données de chaque compte (clients, chantiers, devis, factures…) sont enregistrées dans la base **Supabase** (projet « chantio » de Jabir, table `chantio_data`, une ligne par compte). Chaque compte ne voit que ses données (Row Level Security + connexion Clerk). L'adresse et la clé publique sont dans `index.html` |
| `assets/access.js` | Accès réservé : compte obligatoire + abonnement Stripe (essai gratuit de 2 jours géré par Stripe : 0 € puis prélèvement automatique, résiliable à tout moment) |

## Modifier le site

1. Modifiez les fichiers (directement sur GitHub avec le crayon ✏️, ou sur votre ordinateur).
2. Enregistrez (« Commit changes »).
3. Vercel met le site en ligne automatiquement en 1 minute environ.

## Réglages côté Vercel (déjà faits, ne pas mettre dans le code)

- `CLERK_PUBLISHABLE_KEY` : clé publique Clerk pour les comptes. Elle n'est plus utilisée : la clé est maintenant écrite dans `index.html` (`window.CHANTIO_CONFIG`), qui passe en priorité.

- `STRIPE_SECRET_KEY` : clé secrète Stripe (secrète).
- `STRIPE_WEBHOOK_SECRET` : secret de signature du webhook Stripe `…/api/stripe-webhook` (secret).
- `CLERK_SECRET_KEY` : clé secrète Clerk, pour écrire l'abonnement dans le compte (secrète).

Ne mettez jamais de clé secrète (`sk-…`) dans les fichiers du dépôt.

## Administrateurs

Deux rôles, du plus haut au plus bas : `owner` (propriétaire : Jabir) puis `admin`. Les deux ont accès à tout.

Un administrateur a accès à tout Chantio sans abonnement.
Pour donner le rôle : tableau de bord Clerk → **Users** → choisir le compte → **Metadata** →
**Public** → `{"role": "admin"}` → Save. Pour le retirer, supprimer la ligne `role`.
Le compte doit d'abord exister (la personne s'inscrit sur le site). Un client ne peut pas se donner ce rôle :
les métadonnées publiques ne se modifient que depuis le tableau de bord ou le serveur.
