// Chantio — relier le compte Stripe de l'artisan (Stripe Connect).
// L'argent des factures va directement sur le compte Stripe de l'artisan, pas sur celui de Chantio.
//
// GET  /api/stripe-connect                      → { enabled, mode }  (Stripe est-il configuré ?)
// GET  /api/stripe-connect?account=acct_…       → { ready, submitted, name }
// POST /api/stripe-connect { action: "create" }               → { account, url }  (nouveau compte + page d'inscription Stripe)
// POST /api/stripe-connect { action: "link", account }        → { url }           (reprendre l'inscription)
// POST /api/stripe-connect { action: "dashboard", account }   → { url }           (ouvrir le tableau de bord Stripe)

const { stripe, enabled, mode, siteUrl, isAccount, handler, bad } = require('./_stripe');

const onboarding = (req, account) => stripe('POST', 'account_links', {
  account,
  type: 'account_onboarding',
  refresh_url: `${siteUrl(req)}/?stripe=reprendre#devis`,
  return_url: `${siteUrl(req)}/?stripe=retour#devis`
});

const main = handler(async (req, b) => {
  if (req.method === 'GET') {
    const account = (req.query || {}).account;
    if (!isAccount(account)) throw bad('account');
    const a = await stripe('GET', `accounts/${account}`);
    return {
      ready: !!a.charges_enabled,
      submitted: !!a.details_submitted,
      name: a.settings?.dashboard?.display_name || a.business_profile?.name || a.email || ''
    };
  }

  if (b.action === 'create') {
    // Compte "complet" : l'artisan a son propre tableau de bord Stripe, paie ses frais Stripe
    // et gère lui-même ses litiges (comme un compte Stripe classique).
    const a = await stripe('POST', 'accounts', {
      country: 'FR',
      default_currency: 'eur',
      controller: {
        stripe_dashboard: { type: 'full' },
        fees: { payer: 'account' },
        losses: { payments: 'stripe' },
        requirement_collection: 'stripe'
      },
      metadata: { origine: 'chantio' }
    });
    const link = await onboarding(req, a.id);
    return { account: a.id, url: link.url };
  }

  if (!isAccount(b.account)) throw bad('account');
  if (b.action === 'link') return { url: (await onboarding(req, b.account)).url };
  if (b.action === 'dashboard') return { url: 'https://dashboard.stripe.com/' + (mode() === 'test' ? 'test/' : '') + 'payments' };
  throw bad('action');
});

module.exports = (req, res) => {
  if (req.method === 'GET' && !(req.query || {}).account) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ enabled: enabled(), mode: enabled() ? mode() : null });
  }
  return main(req, res);
};
