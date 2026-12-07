// Chantio — page Gestion du propriétaire (fonction serveur Vercel)
// GET  /api/admin                                   → liste des comptes et de leur abonnement
// POST /api/admin { action:'set_role', userId, role } → role : 'owner', 'admin' ou 'none'
//   (un propriétaire ne peut pas être modifié depuis le site : pour retirer ce rôle, passer par le tableau de bord Clerk)
// POST /api/admin { action:'ban' | 'unban', userId }  → bloquer / débloquer la connexion du compte
// POST /api/admin { action:'delete', userId }         → supprimer définitivement le compte
//
// Réservé au compte dont le rôle Clerk est « owner ». Le jeton de session Clerk est vérifié ici,
// côté serveur : rien ne peut être contourné depuis le navigateur. Nécessite CLERK_SECRET_KEY.

const { verifySession, getUser } = require('../lib/clerk-auth');

const CLERK = 'https://api.clerk.com/v1';
const ROLES = ['owner', 'admin', 'none'];
const ACTIONS = ['set_role', 'ban', 'unban', 'delete'];
const PROVIDERS = { oauth_google: 'Google', oauth_apple: 'Apple', oauth_microsoft: 'Microsoft' };

async function clerk(path, opts = {}) {
  const r = await fetch(CLERK + path, {
    ...opts,
    headers: { Authorization: `Bearer ${(process.env.CLERK_SECRET_KEY || "").trim()}`, 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  if (!r.ok) throw Object.assign(new Error(`clerk ${r.status}`), { status: r.status });
  return r.json();
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 10_000) break;
  }
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return {};
  }
}

function summary(u) {
  const email = (u.email_addresses || []).find((e) => e.id === u.primary_email_address_id)?.email_address || u.email_addresses?.[0]?.email_address || '';
  const sub = u.public_metadata?.chantio || null;
  return {
    id: u.id,
    name: [u.first_name, u.last_name].filter(Boolean).join(' ') || '',
    email,
    image: u.image_url || '',
    createdAt: u.created_at ? new Date(u.created_at).toISOString() : null,
    lastSignInAt: u.last_sign_in_at ? new Date(u.last_sign_in_at).toISOString() : null,
    lastActiveAt: u.last_active_at ? new Date(u.last_active_at).toISOString() : null,
    banned: !!u.banned,
    via: [...new Set((u.external_accounts || []).map((a) => PROVIDERS[a.provider] || PROVIDERS[`oauth_${a.provider}`] || null).filter(Boolean))],
    password: !!u.password_enabled,
    role: ['owner', 'admin'].includes(u.public_metadata?.role) ? u.public_metadata.role : null,
    sub: sub
      ? { plan: sub.plan, cycle: sub.cycle, status: sub.status, periodEnd: sub.periodEnd, cancelAtPeriodEnd: !!sub.cancelAtPeriodEnd, customer: sub.customer || null, livemode: !!sub.livemode }
      : null,
  };
}

async function listUsers() {
  const all = [];
  for (let offset = 0; offset < 2000; offset += 100) {
    const page = await clerk(`/users?limit=100&offset=${offset}&order_by=-created_at`);
    const items = Array.isArray(page) ? page : page.data || [];
    all.push(...items);
    if (items.length < 100) break;
  }
  return all.map(summary);
}

// Le site peut aussi être servi ailleurs que sur Vercel (ex. chantio.xyz) : on autorise ces origines.
const ORIGINS = ['https://chantio.xyz', 'https://www.chantio.xyz'];

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const origin = req.headers.origin;
  if (origin && ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
    res.setHeader('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!process.env.CLERK_SECRET_KEY) return res.status(503).json({ error: 'not_configured' });

  let me;
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const id = await verifySession(token);
    if (!id) return res.status(401).json({ error: 'login' });
    me = await getUser(id);
  } catch (e) {
    console.error('admin auth', e.message);
    return res.status(503).json({ error: 'unavailable', reason: String(e.message || '').slice(0, 40) });
  }
  if (me?.public_metadata?.role !== 'owner') return res.status(403).json({ error: 'forbidden' });

  try {
    if (req.method === 'GET') return res.status(200).json({ me: me.id, users: await listUsers() });

    if (req.method === 'POST') {
      const b = await readBody(req);
      if (!ACTIONS.includes(b.action)) return res.status(400).json({ error: 'action' });
      if (typeof b.userId !== 'string' || !/^user_[\w]+$/.test(b.userId)) return res.status(400).json({ error: 'invalid' });
      if (b.action === 'set_role' && !ROLES.includes(b.role)) return res.status(400).json({ error: 'invalid' });
      if (b.userId === me.id) return res.status(400).json({ error: 'self' }); // le propriétaire ne peut pas se viser lui-même par erreur
      const id = encodeURIComponent(b.userId);
      const target = await clerk(`/users/${id}`);
      if (target.public_metadata?.role === 'owner') return res.status(400).json({ error: 'owner' });

      if (b.action === 'delete') {
        await clerk(`/users/${id}`, { method: 'DELETE' });
        return res.status(200).json({ deleted: b.userId });
      }
      if (b.action === 'ban' || b.action === 'unban') {
        const updated = await clerk(`/users/${id}/${b.action}`, { method: 'POST' });
        return res.status(200).json({ user: summary(updated) });
      }
      // null supprime la clé « role » ; le reste des métadonnées (abonnement) est conservé
      const updated = await clerk(`/users/${id}/metadata`, {
        method: 'PATCH',
        body: JSON.stringify({ public_metadata: { role: b.role === 'none' ? null : b.role } }),
      });
      return res.status(200).json({ user: summary(updated) });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method' });
  } catch (e) {
    console.error('admin', e.message);
    return res.status(e.status === 404 ? 404 : 502).json({ error: 'upstream' });
  }
};
