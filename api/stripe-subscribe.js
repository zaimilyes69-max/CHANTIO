// Chantio — abonnement des artisans à Chantio (paiement sur le compte Stripe de Chantio).
//
// POST /api/stripe-subscribe { plan: "solo"|"equipe"|"pro", cycle: "mois"|"an", email? } → { url }
//      Ouvre une page de paiement Stripe (carte, Apple Pay / Google Pay, SEPA selon vos réglages Stripe).
// GET  /api/stripe-subscribe?session_id=cs_…  → { active, plan, cycle, customer, status }
// POST /api/stripe-subscribe { action: "portal", customer } → { url }
//      Espace client Stripe : changer de carte, télécharger les factures, résilier.

const { stripe, siteUrl, handler, bad } = require('./_stripe');

// Prix hors taxes (€) — mêmes chiffres que l'onglet Abonnement. Annuel = 10 mois (2 mois offerts).
const PLANS = { solo: { name: 'Solo', m: 19 }, equipe: { name: 'Équipe', m: 49 }, pro: { name: 'Entreprise', m: 99 } };
const TVA = 0.20;

module.exports = handler(async (req, b) => {
  if (req.method === 'GET') {
    const id = String((req.query || {}).session_id || '');
    if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(id)) throw bad('session');
    const s = await stripe('GET', `checkout/sessions/${id}`, { expand: ['subscription'] });
    const sub = s.subscription && typeof s.subscription === 'object' ? s.subscription : null;
    const status = sub?.status || (s.payment_status === 'paid' ? 'active' : s.status);
    return {
      active: ['active', 'trialing'].includes(status),
      status,
      plan: s.metadata?.plan || '',
      cycle: s.metadata?.cycle || '',
      customer: typeof s.customer === 'string' ? s.customer : s.customer?.id || ''
    };
  }

  if (b.action === 'portal') {
    if (!/^cus_[A-Za-z0-9]+$/.test(String(b.customer || ''))) throw bad('customer');
    const p = await stripe('POST', 'billing_portal/sessions', { customer: b.customer, return_url: `${siteUrl(req)}/#abonnement` });
    return { url: p.url };
  }

  const plan = PLANS[b.plan];
  const cycle = b.cycle === 'an' ? 'an' : 'mois';
  if (!plan) throw bad('plan');
  const ht = cycle === 'an' ? plan.m * 10 : plan.m;
  const ttc = Math.round(ht * (1 + TVA) * 100); // centimes
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(b.email || '')) ? String(b.email).slice(0, 200) : undefined;

  const s = await stripe('POST', 'checkout/sessions', {
    mode: 'subscription',
    locale: 'fr',
    customer_email: email,
    billing_address_collection: 'required',
    tax_id_collection: { enabled: 'true' },
    allow_promotion_codes: 'true',
    line_items: [{
      quantity: 1,
      price_data: {
        currency: 'eur',
        unit_amount: ttc,
        recurring: { interval: cycle === 'an' ? 'year' : 'month' },
        product_data: { name: `Chantio ${plan.name} (${cycle === 'an' ? 'annuel' : 'mensuel'}) — ${ht} € HT + TVA 20 %` }
      }
    }],
    metadata: { plan: b.plan, cycle },
    subscription_data: { metadata: { plan: b.plan, cycle } },
    success_url: `${siteUrl(req)}/?abo=ok&session_id={CHECKOUT_SESSION_ID}#abonnement`,
    cancel_url: `${siteUrl(req)}/#abonnement`
  });
  return { url: s.url };
});
