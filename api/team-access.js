// Chantio — accès des membres d'une équipe (fonction serveur Vercel)
// GET /api/team-access   (Authorization: Bearer <jeton de session Clerk>)
// → { team: null }                                  le compte n'est dans aucune équipe
// → { team: {id, name, role, members, seats, plan}, ok: true|false, why? }
//
// Un membre a accès à Chantio si le PATRON de son équipe a un abonnement actif à la formule
// Équipe (5 comptes en tout, patron compris) ou Entreprise (illimité), ou s'il est propriétaire/admin de Chantio.
// Les places sont attribuées par ordre d'arrivée dans l'équipe. Tout est vérifié ici, côté serveur :
// - le jeton Clerk est vérifié (signature) ;
// - l'équipe est lue dans Supabase avec CE jeton (les règles de la base ne montrent que sa propre équipe) ;
// - l'abonnement du patron est lu dans Clerk avec CLERK_SECRET_KEY.

const { verifySession, getUser, hasAccess } = require('../lib/clerk-auth');

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://qtpqyvklnwvpnocvfnqa.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_pH4imPOHaOd3nf_nE7PfMQ_KRWH_THf'; // clé publique
const SEATS = { solo: 1, equipe: 5, pro: Infinity };

async function sb(path, token) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`supabase ${r.status}`);
  return r.json();
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'method' });
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const uid = await verifySession(token);
    if (!uid) return res.status(401).json({ error: 'auth' });

    const mine = await sb(`team_members?select=team_id,role&user_id=eq.${encodeURIComponent(uid)}`, token);
    if (!mine.length) return res.status(200).json({ team: null });
    const teamId = mine[0].team_id;
    const [team] = await sb(`teams?select=id,name,owner_id&id=eq.${teamId}`, token);
    const members = await sb(`team_members?select=user_id,role,joined_at&team_id=eq.${teamId}&order=joined_at.asc`, token);
    if (!team) return res.status(200).json({ team: null });

    const owner = await getUser(team.owner_id);
    const role = owner?.public_metadata?.role;
    const sub = owner?.public_metadata?.chantio;
    const staff = role === 'owner' || role === 'admin';
    const plan = staff ? 'pro' : sub?.plan || null;
    const seats = SEATS[plan] || 1;

    const info = {
      id: team.id,
      name: team.name,
      role: mine[0].role,
      members: members.length,
      seats: seats === Infinity ? null : seats,
      plan,
    };

    if (!hasAccess(owner)) return res.status(200).json({ team: info, ok: false, why: 'owner_sub' });
    // Le patron passe toujours en premier ; les autres prennent les places restantes par ordre d'arrivée
    const order = [team.owner_id, ...members.map((m) => m.user_id).filter((id) => id !== team.owner_id)];
    const rank = order.indexOf(uid);
    if (rank >= seats) return res.status(200).json({ team: info, ok: false, why: plan === 'solo' || !plan ? 'plan' : 'full' });
    return res.status(200).json({ team: info, ok: true });
  } catch (e) {
    return res.status(502).json({ error: 'indisponible' });
  }
};
