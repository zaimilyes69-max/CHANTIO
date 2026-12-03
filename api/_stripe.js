// Chantio — outils communs pour parler à Stripe (pas une route : le "_" la cache de Vercel).
// La clé secrète STRIPE_SECRET_KEY reste sur Vercel, jamais dans le navigateur.

const API = 'https://api.stripe.com/v1/';

const key = () => process.env.STRIPE_SECRET_KEY || '';
const enabled = () => /^(sk|rk)_(test|live)_/.test(key());
const mode = () => (/_live_/.test(key()) ? 'live' : 'test');

// { a: { b: 1 }, c: [x, y] }  →  a[b]=1&c[0]=x&c[1]=y  (format attendu par Stripe)
function form(obj, prefix, out = []) {
  for (const [k, v] of Object.entries(obj || {})) {
    if (v === undefined || v === null || v === '') continue;
    const name = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') form(v, name, out);
    else out.push(`${encodeURIComponent(name)}=${encodeURIComponent(String(v))}`);
  }
  return out.join('&');
}

async function stripe(method, path, params, account) {
  const headers = { Authorization: `Bearer ${key()}`, 'Stripe-Version': '2024-06-20' };
  if (account) headers['Stripe-Account'] = account; // agit sur le compte de l'artisan
  let url = API + path, body;
  if (method === 'GET') { const q = form(params); if (q) url += '?' + q; }
  else { headers['Content-Type'] = 'application/x-www-form-urlencoded'; body = form(params); }
  const r = await fetch(url, { method, headers, body });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(data?.error?.message || 'stripe');
    e.status = r.status === 401 ? 502 : r.status >= 500 ? 502 : 400;
    e.code = r.status === 401 ? 'auth' : data?.error?.code || 'stripe';
    throw e;
  }
  return data;
}

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

function siteUrl(req) {
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  return `${proto}://${req.headers.host}`;
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return {}; } }
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 50000) break; }
  try { return JSON.parse(raw || '{}'); } catch { return {}; }
}

const isAccount = v => /^acct_[A-Za-z0-9]{6,}$/.test(String(v || ''));

// Enveloppe commune : désactivé si pas de clé, origine vérifiée sur POST, erreurs propres.
function handler(fn) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!enabled()) return res.status(503).json({ error: 'disabled' });
    if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'method' });
    if (req.method === 'POST' && !sameOrigin(req)) return res.status(403).json({ error: 'forbidden' });
    try {
      const body = req.method === 'POST' ? await readBody(req) : {};
      const out = await fn(req, body);
      return res.status(200).json(out);
    } catch (e) {
      return res.status(e.status || 500).json({ error: e.code || 'error', message: e.expose ? e.message : (e.status === 400 ? e.message : undefined) });
    }
  };
}

const bad = (code, message) => Object.assign(new Error(message || code), { status: 400, code, expose: true });

module.exports = { stripe, enabled, mode, siteUrl, isAccount, handler, bad, form };
