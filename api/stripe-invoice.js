// Chantio — lien de paiement en ligne pour une facture.
// Le lien est créé sur le compte Stripe de l'artisan : le client paie, l'argent arrive chez l'artisan.
// Le lien ne sert qu'une fois (désactivé après le paiement) et n'expire pas.
//
// POST /api/stripe-invoice { account, num, amount, client? } → { id, url }
//      amount = montant TTC en centimes
// GET  /api/stripe-invoice?account=acct_…&link=plink_…  → { paid, pending, paidAt, amount }
// POST /api/stripe-invoice { action: "disable", account, link }       → { ok }  (ancien lien remplacé)

const { stripe, siteUrl, isAccount, handler, bad } = require('./_stripe');

const isLink = v => /^plink_[A-Za-z0-9]{6,}$/.test(String(v || ''));
const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

// Commission Chantio facultative (en %), réglée sur Vercel. 0 ou vide = aucune commission.
const feePct = () => {
  const p = parseFloat(String(process.env.STRIPE_APP_FEE_PERCENT || '0').replace(',', '.'));
  return isFinite(p) && p > 0 && p < 20 ? p : 0;
};

module.exports = handler(async (req, b) => {
  if (req.method === 'GET') {
    const { account, link } = req.query || {};
    if (!isAccount(account) || !isLink(link)) throw bad('params');
    const list = await stripe('GET', 'checkout/sessions', { payment_link: link, limit: 10 }, account);
    const all = list.data || [];
    const s = all.find(x => x.payment_status === 'paid');
    if (s) return { paid: true, paidAt: s.created ? new Date(s.created * 1000).toISOString() : null, amount: s.amount_total };
    // Prélèvement SEPA : le client a validé, mais l'argent n'arrive que quelques jours plus tard
    return { paid: false, pending: all.some(x => x.status === 'complete') };
  }

  if (!isAccount(b.account)) throw bad('account');

  if (b.action === 'disable') {
    if (!isLink(b.link)) throw bad('link');
    await stripe('POST', `payment_links/${b.link}`, { active: 'false' }, b.account);
    return { ok: true };
  }

  const amount = Math.round(Number(b.amount));
  if (!Number.isFinite(amount) || amount < 50) throw bad('amount', 'Montant trop faible (minimum 0,50 €).');
  if (amount > 99999999) throw bad('amount', 'Montant trop élevé.');
  const num = clip(b.num, 40) || 'sans numéro';
  const client = clip(b.client, 80);

  const price = await stripe('POST', 'prices', {
    currency: 'eur',
    unit_amount: amount,
    product_data: { name: `Facture ${num}` + (client ? ` — ${client}` : '') }
  }, b.account);

  const fee = feePct();
  const link = await stripe('POST', 'payment_links', {
    line_items: [{ price: price.id, quantity: 1 }],
    restrictions: { completed_sessions: { limit: 1 } },
    after_completion: { type: 'redirect', redirect: { url: `${siteUrl(req)}/paiement-ok.html?facture=${encodeURIComponent(num)}` } },
    metadata: { facture: num, origine: 'chantio' },
    payment_intent_data: { description: `Facture ${num}`, metadata: { facture: num } },
    application_fee_amount: fee ? Math.round(amount * fee / 100) : undefined
  }, b.account);

  return { id: link.id, url: link.url };
});
