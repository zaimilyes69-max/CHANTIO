// Chantio — Stripe prévient le site à chaque événement d'abonnement (fonction serveur Vercel)
// POST /api/stripe-webhook   (appelé par Stripe uniquement, signature vérifiée)
//
// À chaque paiement, renouvellement, échec ou résiliation, l'état de l'abonnement est recopié
// dans le compte Clerk du client (public_metadata.chantio). Le site lit cet état pour ouvrir
// ou fermer l'accès. Le client est retrouvé grâce à client_reference_id (identifiant Clerk
// ajouté au lien de paiement par assets/billing.js).
//
// Variables à régler dans Vercel (Settings → Environment Variables), jamais dans le code :
//   STRIPE_SECRET_KEY      sk_test_… / sk_live_…   (Stripe → Développeurs → Clés API)
//   STRIPE_WEBHOOK_SECRET  whsec_…                 (Stripe → Développeurs → Webhooks → ce point de terminaison)
//   CLERK_SECRET_KEY       sk_test_… / sk_live_…   (Clerk → Configure → API keys)

const crypto = require('crypto');

const STRIPE = 'https://api.stripe.com/v1';
const CLERK = 'https://api.clerk.com/v1';
const TOLERANCE_S = 300; // signature refusée au-delà de 5 minutes (anti-rejeu)

async function rawBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += b.length;
    if (size > 1_000_000) throw new Error('too_large');
    chunks.push(b);
  }
  return Buffer.concat(chunks);
}

// Vérifie l'en-tête Stripe-Signature : t=…,v1=… (HMAC-SHA256 de « t.corps » avec le secret whsec_…)
function verify(body, header, secret) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(
    header.split(',').map((kv) => kv.split('=')).filter((p) => p.length === 2).map(([k, v]) => [k.trim(), v.trim()]).filter(([k]) => k === 't')
  );
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > TOLERANCE_S) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${body.toString('utf8')}`).digest('hex');
  const want = Buffer.from(expected, 'hex');
  return header
    .split(',')
    .filter((kv) => kv.trim().startsWith('v1='))
    .some((kv) => {
      const got = Buffer.from(kv.trim().slice(3), 'hex');
      return got.length === want.length && crypto.timingSafeEqual(got, want);
    });
}

async function stripe(path, { method = 'GET', form } = {}) {
  const r = await fetch(STRIPE + path, {
    method,
    headers: {
      Authorization: `Bearer ${(process.env.STRIPE_SECRET_KEY || "").trim()}`,
      ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`stripe ${r.status} ${j.error?.code || ''}`);
  return j;
}

async function setClerkAccess(userId, chantio) {
  const r = await fetch(`${CLERK}/users/${encodeURIComponent(userId)}/metadata`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${(process.env.CLERK_SECRET_KEY || "").trim()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ public_metadata: { chantio } }),
  });
  if (!r.ok) throw new Error(`clerk ${r.status}`);
}

// « Chantio Équipe – mensuel » → equipe ; « Chantio Entreprise – annuel » → pro ; sinon solo
function planOf(sub) {
  const name = (sub.items?.data?.[0]?.price?.product?.name || '').toLowerCase();
  if (name.includes('entreprise')) return 'pro';
  if (name.includes('équipe') || name.includes('equipe')) return 'equipe';
  return 'solo';
}

function summary(sub) {
  const item = sub.items?.data?.[0];
  const periodEnd = sub.current_period_end || item?.current_period_end || null;
  return {
    plan: planOf(sub),
    cycle: item?.price?.recurring?.interval === 'year' ? 'an' : 'mois',
    status: sub.status, // active, trialing, past_due, canceled, unpaid, incomplete…
    periodEnd: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
    cancelAtPeriodEnd: !!sub.cancel_at_period_end,
    customer: typeof sub.customer === 'string' ? sub.customer : sub.customer?.id || null,
    subscription: sub.id,
    livemode: !!sub.livemode,
    updatedAt: new Date().toISOString(),
  };
}

const getSub = (id) => stripe(`/subscriptions/${encodeURIComponent(id)}?expand[]=items.data.price.product`);

async function handle(event) {
  const obj = event.data?.object || {};
  switch (event.type) {
    case 'checkout.session.completed': {
      const userId = obj.client_reference_id;
      if (!userId || obj.mode !== 'subscription' || !obj.subscription) return 'ignored';
      // On note le compte Clerk sur l'abonnement : les événements suivants le retrouveront
      await stripe(`/subscriptions/${encodeURIComponent(obj.subscription)}`, {
        method: 'POST',
        form: { 'metadata[clerk_user_id]': userId },
      });
      await setClerkAccess(userId, summary(await getSub(obj.subscription)));
      return 'activated';
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
    case 'customer.subscription.paused':
    case 'customer.subscription.resumed': {
      const userId = obj.metadata?.clerk_user_id;
      if (!userId) return 'ignored'; // pas encore rattaché : checkout.session.completed s'en charge
      await setClerkAccess(userId, summary(await getSub(obj.id)));
      return 'synced';
    }
    default:
      return 'ignored';
  }
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'method' });
  }
  const missing = ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'CLERK_SECRET_KEY'].filter((k) => !process.env[k]);
  if (missing.length) return res.status(503).json({ error: 'not_configured', missing });

  let body;
  try {
    body = await rawBody(req);
  } catch {
    return res.status(413).json({ error: 'too_large' });
  }
  if (!verify(body, req.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET.trim())) {
    return res.status(400).json({ error: 'bad_signature' });
  }

  let event;
  try {
    event = JSON.parse(body.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'invalid_json' });
  }

  try {
    const result = await handle(event);
    return res.status(200).json({ received: true, result });
  } catch (e) {
    // Réponse 500 : Stripe renverra l'événement plus tard
    console.error('stripe-webhook', event.type, event.id, e.message);
    return res.status(500).json({ error: 'processing_failed' });
  }
};
