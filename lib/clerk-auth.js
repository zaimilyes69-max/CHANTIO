// Chantio — vérification des comptes côté serveur (utilisé par api/assistant.js)
// Le navigateur envoie le jeton de session Clerk (Authorization: Bearer …). On vérifie sa signature
// avec les clés publiques de Clerk, puis on lit le compte avec CLERK_SECRET_KEY.

const crypto = require('crypto');

// Adresse de l'application Clerk utilisée par le site (même clé publique que index.html)
const ISSUER = process.env.CLERK_ISSUER || 'https://cosmic-pup-9934.clerk.accounts.dev';
const CLERK_API = 'https://api.clerk.com/v1';
const ACTIVE = ['active', 'trialing', 'past_due'];

let jwksCache = { at: 0, keys: [] };

const b64url = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

async function jwks(force) {
  if (!force && jwksCache.keys.length && Date.now() - jwksCache.at < 3600e3) return jwksCache.keys;
  const r = await fetch(`${ISSUER}/.well-known/jwks.json`);
  if (!r.ok) throw new Error('jwks');
  const j = await r.json();
  jwksCache = { at: Date.now(), keys: j.keys || [] };
  return jwksCache.keys;
}

// Renvoie l'identifiant du compte (sub) si le jeton est valide, sinon null
async function verifySession(token) {
  if (!token || token.split('.').length !== 3) return null;
  const [h, p, s] = token.split('.');
  let header, payload;
  try {
    header = JSON.parse(b64url(h).toString('utf8'));
    payload = JSON.parse(b64url(p).toString('utf8'));
  } catch {
    return null;
  }
  if (header.alg !== 'RS256' || !header.kid) return null;
  let jwk = (await jwks()).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await jwks(true)).find((k) => k.kid === header.kid); // clés renouvelées
  if (!jwk) return null;
  const ok = crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), crypto.createPublicKey({ key: jwk, format: 'jwk' }), b64url(s));
  if (!ok) return null;
  const now = Math.floor(Date.now() / 1000);
  if (payload.iss !== ISSUER) return null;
  if (!payload.exp || payload.exp < now - 5) return null;
  if (payload.nbf && payload.nbf > now + 5) return null;
  return typeof payload.sub === 'string' ? payload.sub : null;
}

async function clerk(path, opts = {}) {
  const r = await fetch(CLERK_API + path, {
    ...opts,
    headers: { Authorization: `Bearer ${(process.env.CLERK_SECRET_KEY || "").trim()}`, 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  if (!r.ok) throw new Error(`clerk ${r.status}`);
  return r.json();
}

const getUser = (id) => clerk(`/users/${encodeURIComponent(id)}`);

// Même règle que assets/access.js : abonnement Stripe actif, en essai ou en attente de paiement
function hasAccess(user) {
  if (['owner', 'admin'].includes(user?.public_metadata?.role)) return true; // propriétaire et administrateurs (réglés dans le tableau de bord Clerk)
  const sub = user?.public_metadata?.chantio;
  return !!(sub && ACTIVE.includes(sub.status));
}

// Compteur quotidien gardé dans le compte (private_metadata, invisible pour le navigateur)
async function takeQuota(user, key, perDay) {
  const today = new Date().toISOString().slice(0, 10);
  const prev = user?.private_metadata?.[key];
  const n = prev && prev.day === today ? Number(prev.n) || 0 : 0;
  if (n >= perDay) return false;
  await clerk(`/users/${encodeURIComponent(user.id)}/metadata`, {
    method: 'PATCH',
    body: JSON.stringify({ private_metadata: { [key]: { day: today, n: n + 1 } } }),
  });
  return true;
}

module.exports = { verifySession, getUser, hasAccess, takeQuota };
