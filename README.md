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
| `assets/payments.js` | Paiement en ligne des factures (carte sur chaque facture) |
| `api/stripe-connect.js` | Relie le compte Stripe de l'artisan (Stripe Connect) |
| `api/stripe-invoice.js` | Crée le lien de paiement d'une facture et vérifie s'il est payé |
| `api/stripe-subscribe.js` | Abonnement à Chantio (page de paiement Stripe + espace client) |
| `api/_stripe.js` | Outils communs Stripe (pas une route) |
| `paiement-ok.html` | Page « merci » affichée au client après paiement |

## Modifier le site

1. Modifiez les fichiers (directement sur GitHub avec le crayon ✏️, ou sur votre ordinateur).
2. Enregistrez (« Commit changes »).
3. Vercel met le site en ligne automatiquement en 1 minute environ.

## Réglages côté Vercel (déjà faits, ne pas mettre dans le code)

- `ANTHROPIC_API_KEY` : clé de l'assistant IA (secrète).
- `CLERK_PUBLISHABLE_KEY` : clé publique Clerk pour les comptes. Elle n'est plus utilisée : la clé est maintenant écrite dans `index.html` (`window.CHANTIO_CONFIG`), qui passe en priorité.

Ne mettez jamais de clé secrète (`sk-…`) dans les fichiers du dépôt.

## Paiements Stripe

Deux circuits, avec la même clé :

1. **Factures des artisans** (Stripe Connect) : sur chaque facture, l'artisan relie une fois son compte Stripe, crée un lien de paiement et l'envoie à son client. Le client paie par carte, Apple Pay, Google Pay ou SEPA. **L'argent arrive sur le compte Stripe de l'artisan**, pas sur celui de Chantio. Le lien ne sert qu'une fois. « Vérifier le paiement » passe la facture électronique en « Encaissée ».
2. **Abonnement à Chantio** (onglet Abonnement) : Solo / Équipe / Entreprise, mensuel ou annuel, TVA 20 % incluse dans le montant payé. L'argent arrive sur le compte Stripe de Chantio. « Gérer mon abonnement » ouvre l'espace client Stripe (carte, factures, résiliation).

### Mise en route (une seule fois)

1. Stripe → **Connect** → « Commencer » pour activer Connect sur le compte Chantio (en mode test d'abord).
2. Stripe → Développeurs → Clés API → copier la **clé secrète** (`sk_test_…`).
3. Vercel → projet → Settings → Environment Variables → ajouter `STRIPE_SECRET_KEY` = cette clé, puis **Redeploy**.
4. Pour « Gérer mon abonnement » : Stripe → Paramètres → Billing → **Portail client** → Enregistrer (une fois).
5. Tester avec la carte `4242 4242 4242 4242`, une date future et n'importe quel code.
6. Pour encaisser pour de vrai : activer le compte Stripe, refaire 1 à 4 en **mode live** avec `sk_live_…`.

Réglage facultatif : `STRIPE_APP_FEE_PERCENT` (ex. `1`) prend une commission de 1 % pour Chantio sur chaque facture payée. Vide = aucune commission.

Tant que `STRIPE_SECRET_KEY` n'est pas réglée, la carte « Paiement en ligne » affiche « Bientôt » et l'onglet Abonnement utilise les liens de `assets/billing.js` (vides = « bientôt disponible »).

### Limites à connaître

- Comme le reste de Chantio, les liens de paiement et le compte Stripe relié sont gardés **dans le navigateur** de l'artisan. Sur un autre appareil, il colle son identifiant `acct_…` (« Déjà relié sur un autre appareil ? »).
- Le paiement n'est pas détecté tout seul : il est vérifié à l'ouverture de la facture ou avec « Vérifier le paiement ». L'artisan clique ensuite sur « Marquer payée ».
- L'abonnement actif est mémorisé dans le navigateur après le paiement. Il ne bloque pas encore l'accès aux fonctions (il faudrait une base de données pour ça).
