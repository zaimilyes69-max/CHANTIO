# Chantio

Gestion de chantier pour artisans du BTP : clients, chantiers, devis, factures (avec facturation électronique), planning, abonnement et compte utilisateur.

Site en ligne : https://chantio.xyz (l’adresse chantio-ivory.vercel.app redirige vers chantio.xyz, sauf /api)

## Comment c'est organisé

| Fichier | Rôle |
|---|---|
| `index.html` | **Page d'accueil** (chantio.xyz) : présentation de Chantio, tarifs, FAQ. C'est la page que Google montre. Les anciennes adresses avec `#…` (ex. `/#compte`, liens d'invitation) sont renvoyées vers `/app` |
| `app.html` | **L'application** (chantio.xyz/app), charge tous les scripts. Non indexée par Google (`noindex`) |
| `logo.png` | Logo carré 600×600, utilisé par Google (données structurées « Organization » dans `index.html`). Quand les pages LinkedIn/Facebook/Instagram de Chantio existent, ajouter leurs liens dans `"sameAs"` de ce bloc |
| `assets/maison.js` | Maison 3D filaire qui se décompose au défilement (même modèle que `assets/holo.js`). Plus affichée sur la page d'accueil depuis la refonte sobre de décembre 2026 ; fichier gardé au cas où |
| `assets/logo-header-dark.png` | Logo de la barre du haut en version foncée, pour les fonds clairs (page d'accueil). `assets/logo-header.png` reste la version claire, pour les fonds sombres |
| `llms.txt` + `pricing.md` | Résumé de Chantio et tarifs en texte simple, lus par les IA (ChatGPT, Perplexity, Claude…). **À mettre à jour à chaque changement de prix ou de formule**, comme la page d'accueil et les CGV |
| `manifest.webmanifest` + `sw.js` + `assets/pwa.js` + `icons/` + `apple-touch-icon.png` | **Appli installable (PWA)** : on peut mettre Chantio sur l'écran d'accueil du téléphone et l'ouvrir en plein écran, sans la barre du navigateur. `manifest.webmanifest` donne le nom, les couleurs, l'icône et la page d'ouverture (`/app`) ; `icons/` contient les icônes Android (192, 512 et « maskable » pour les icônes rondes), `apple-touch-icon.png` (180×180) celle de l'iPhone. `sw.js` (le « service worker ») garde une copie des fichiers sur le téléphone : l'appli s'ouvre plus vite et reste consultable sans réseau. Il ne garde jamais `/api`, les comptes (Clerk), les paiements (Stripe) ni la base (Supabase). Les fichiers avec `?v=…` sont servis directement depuis le téléphone : **changer le `?v=` dans `app.html` quand on modifie l'un d'eux**. Après une grosse modification de `sw.js`, augmenter `VERSION` en haut du fichier. `assets/pwa.js` enregistre `sw.js` sur chaque page |
| `og-image.png` | Image affichée quand on partage le lien (WhatsApp, Facebook, LinkedIn) |
| `assets/app-7.js` | L'application (compilée) |
| `assets/theme.css` | Design (couleurs, mobile, barre du bas) |
| `assets/theme-mode.js` + `assets/dark.css` | **Mode clair / sombre** : bouton lune / soleil dans la barre du haut (accueil, appli, pages légales). Sans choix, suit le réglage du téléphone ou de l'ordinateur ; le choix est gardé dans le navigateur (`chantio-theme`). Les couleurs sombres de l'appli sont dans `dark.css`, celles de l'accueil et des pages légales dans leur propre `<style>`. L'aperçu des devis et factures reste blanc (c'est la feuille imprimée) |
| `assets/motion.css`, `assets/motion.js` | Animations |
| `assets/holo.js` | Maison holographique de l'écran d'accueil |
| `assets/billing.js` | Onglet Abonnement (formules, moyens de paiement) |
| `assets/einvoice.js` | Facturation électronique (Factur-X, statuts) |
| `assets/auth.js` | Onglet Mon compte (connexion / inscription via Clerk) |
| `api/config.js` | Donne au navigateur la clé publique Clerk |
| `api/stripe-webhook.js` | Reçoit les événements Stripe (paiement, renouvellement, résiliation) et écrit l'état de l'abonnement dans le compte Clerk |
| `lib/clerk-auth.js` | Vérifie côté serveur le compte connecté (jeton Clerk), et l'abonnement |
| `api/admin.js` + `assets/admin.js` | Page **Gestion** (`#gestion`, onglet visible seulement par les propriétaires) : comptes inscrits avec filtres, tri, recherche et export CSV ; fiche de chaque compte pour nommer un propriétaire, nommer ou retirer un administrateur, bloquer, débloquer ou supprimer |
| `assets/sync.js` + `supabase.sql` | Sauvegarde en ligne : les données de chaque compte (clients, chantiers, devis, factures…) sont enregistrées dans la base **Supabase** (projet « chantio » de Jabir, table `chantio_data`, une ligne par compte). Chaque compte ne voit que ses données (Row Level Security + connexion Clerk). L'adresse et la clé publique sont dans `app.html` |
| `assets/team.js` + `api/team-access.js` + `supabase-equipe.sql` | **Partage d'équipe** (section « Mon équipe » de la page Mon compte) : le patron (formule Équipe : 5 comptes, Entreprise : illimité) crée son équipe et invite ses collègues par lien (`chantio.xyz/#equipe/CODE`, valable 14 jours, une seule fois). Tous les membres travaillent sur les mêmes données (table `teams`), fusionnées automatiquement si plusieurs personnes modifient en même temps. `/api/team-access` vérifie côté serveur que l'abonnement du patron est actif et qu'il reste une place |
| `assets/access.js` | Accès réservé : compte obligatoire + abonnement Stripe (essai gratuit de 2 jours géré par Stripe : 0 € puis prélèvement automatique, résiliable à tout moment) |

## Modifier le site

1. Modifiez les fichiers (directement sur GitHub avec le crayon ✏️, ou sur votre ordinateur).
2. Enregistrez (« Commit changes »).
3. Vercel met le site en ligne automatiquement en 1 minute environ.

### Installer Chantio sur son téléphone

- **iPhone** (Safari) : ouvrir chantio.xyz/app → bouton Partager → « Sur l'écran d'accueil ».
- **Android** (Chrome) : ouvrir chantio.xyz/app → menu ⋮ → « Installer l'application » (ou la proposition qui s'affiche en bas).

## Réglages côté Vercel (déjà faits, ne pas mettre dans le code)

- `CLERK_PUBLISHABLE_KEY` : clé publique Clerk pour les comptes. Elle n'est plus utilisée : la clé est maintenant écrite dans `app.html` (`window.CHANTIO_CONFIG`), qui passe en priorité.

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
