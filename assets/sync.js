/* Chantio — sauvegarde en ligne des données (base de données Supabase)
   Avant : clients, chantiers, devis, factures… restaient seulement dans le navigateur (localStorage).
   Maintenant : chaque compte Clerk a sa ligne dans la table Supabase « chantio_data ».
   - À la connexion : on récupère les données du compte (ou, la première fois, on envoie celles du navigateur).
   - À chaque modification : on envoie les données au serveur (regroupées, toutes les ~1,5 s).
   - En revenant sur l'onglet : on récupère les changements faits sur un autre appareil.
   La sécurité est faite par la base elle-même (Row Level Security) : le jeton de session Clerk dit qui
   est connecté, et un compte ne peut lire ou écrire QUE sa propre ligne. La clé Supabase « anon/publishable »
   n'est pas secrète. Si Supabase n'est pas configuré ou ne répond pas, l'appli continue en local.
   Ce script doit être chargé AVANT assets/app-7.js (script classique, pas un module). */
(() => {
  const cfg = window.CHANTIO_CONFIG || {};
  const URL_ = (cfg.supabaseUrl || '').replace(/\/$/, '');
  const ANON = cfg.supabaseKey || '';
  if (!URL_ || !ANON) return; // base pas encore branchée : rien ne change

  const KEYS = ['chantio-v1', 'chantio-einv']; // données de l'appli + facturation électronique
  const META = 'chantio-sync'; // { uid, rev } : à quel compte appartiennent les données locales, et leur version serveur
  const TABLE = `${URL_}/rest/v1/chantio_data`;
  const ls = window.localStorage;
  const rawGet = Storage.prototype.getItem;
  const rawSet = Storage.prototype.setItem;
  const rawRemove = Storage.prototype.removeItem;

  let clerk = null;
  let uid = null;
  let ready = false; // vrai une fois les données du compte récupérées : avant ça on n'envoie rien
  let dirty = false;
  let timer = null;
  let pushing = null;

  const meta = () => {
    try { return JSON.parse(rawGet.call(ls, META) || 'null') || {}; } catch { return {}; }
  };
  const setMeta = (m) => { try { rawSet.call(ls, META, JSON.stringify(m)); } catch {} };
  const snapshot = () => {
    const d = {};
    for (const k of KEYS) {
      const v = rawGet.call(ls, k);
      if (v != null) { try { d[k] = JSON.parse(v); } catch {} }
    }
    return d;
  };
  const hasLocalData = () => {
    const d = snapshot()['chantio-v1'];
    return !!(d && ['clients', 'chantiers', 'docs', 'planning', 'relances'].some((k) => Array.isArray(d[k]) && d[k].length));
  };
  const writeLocal = (data) => {
    for (const k of KEYS) {
      if (data && data[k] != null) rawSet.call(ls, k, JSON.stringify(data[k]));
      else rawRemove.call(ls, k);
    }
  };
  const clearLocal = () => { for (const k of KEYS) rawRemove.call(ls, k); rawRemove.call(ls, META); };

  /* ---------- Petit message en bas de l'écran ---------- */
  function toast(text, ms = 4500) {
    const t = document.createElement('div');
    t.className = 'chantio-toast';
    t.textContent = text;
    document.body.append(t);
    setTimeout(() => t.remove(), ms);
  }
  let warned = false;
  function warnOnce() {
    if (warned) return;
    warned = true;
    toast("Sauvegarde en ligne impossible pour l'instant. Vos modifications sont gardées sur cet appareil et seront envoyées dès que possible.", 7000);
  }

  /* ---------- Appels à la base ---------- */
  async function headers(extra) {
    const token = clerk && clerk.session ? await clerk.session.getToken() : null;
    if (!token) throw new Error('no-session');
    return { apikey: ANON, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(extra || {}) };
  }
  async function pull() {
    const r = await fetch(`${TABLE}?select=data,updated_at&user_id=eq.${encodeURIComponent(uid)}`, { headers: await headers() });
    if (!r.ok) throw new Error(`pull ${r.status}`);
    const rows = await r.json();
    return rows[0] || null;
  }
  async function push(keepalive) {
    if (!ready || !uid) return;
    dirty = false;
    const body = JSON.stringify({ user_id: uid, data: snapshot(), updated_at: new Date().toISOString() });
    const r = await fetch(`${TABLE}?on_conflict=user_id`, {
      method: 'POST',
      headers: await headers({ Prefer: 'resolution=merge-duplicates,return=representation' }),
      body,
      keepalive: !!keepalive && body.length < 60000,
    });
    if (!r.ok) { dirty = true; throw new Error(`push ${r.status}`); }
    const row = (await r.json())[0];
    if (row) setMeta({ uid, rev: row.updated_at });
    warned = false;
  }
  function schedule() {
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(flush, 1500);
  }
  function flush(keepalive) {
    if (!dirty || !ready) return;
    clearTimeout(timer);
    if (pushing) { timer = setTimeout(flush, 800); return; }
    pushing = push(keepalive).catch(() => { warnOnce(); timer = setTimeout(flush, 15000); }).finally(() => { pushing = null; });
  }

  // Chaque enregistrement de l'appli dans le navigateur déclenche un envoi au serveur
  Storage.prototype.setItem = function (k, v) {
    rawSet.call(this, k, v);
    if (this === ls && KEYS.includes(k)) { if (ready) schedule(); else dirty = true; }
  };

  /* ---------- Synchronisation à la connexion ---------- */
  async function syncFor(newUid) {
    ready = false;
    uid = newUid;
    const m = meta();
    let row;
    try {
      row = await pull();
    } catch {
      // Hors ligne ou base indisponible : on reste en local, sans rien envoyer pour l'instant
      if (m.uid === uid) done(); else warnOnce();
      return;
    }

    if (row) {
      // Le compte a déjà des données en ligne
      if (m.uid === uid && dirty) { done(); flush(); return; } // modifs locales pas encore envoyées : elles gagnent
      if (m.uid === uid && m.rev === row.updated_at) { done(); return; } // déjà à jour
      writeLocal(row.data);
      setMeta({ uid, rev: row.updated_at });
      reloadOnce();
      return;
    }

    // Aucune donnée en ligne pour ce compte
    if (m.uid && m.uid !== uid) {
      // les données de cet appareil sont celles d'un autre compte : on repart de zéro
      clearLocal();
      setMeta({ uid, rev: null });
      reloadOnce();
      return;
    }
    // Première fois : on envoie ce qui est dans le navigateur (transfert des anciennes données)
    done();
    setMeta({ uid, rev: null });
    const had = hasLocalData();
    try {
      dirty = true;
      await push();
      if (had) toast('Vos données sont maintenant sauvegardées en ligne et disponibles sur tous vos appareils.', 6000);
    } catch { warnOnce(); }
  }

  function done() {
    ready = true;
    try { sessionStorage.removeItem('chantio-sync-reload'); } catch {}
  }

  function reloadOnce() {
    try {
      const n = Number(sessionStorage.getItem('chantio-sync-reload') || 0);
      if (n >= 2) { done(); return; } // sécurité anti-boucle
      sessionStorage.setItem('chantio-sync-reload', String(n + 1));
    } catch {}
    location.reload();
  }

  // En revenant sur l'onglet : on récupère ce qui a été fait sur un autre appareil
  async function checkRemote() {
    if (!ready || !uid || dirty || pushing) return;
    try {
      const row = await pull();
      const m = meta();
      if (row && row.updated_at !== m.rev && !dirty) {
        writeLocal(row.data);
        setMeta({ uid, rev: row.updated_at });
        location.reload();
      }
    } catch {}
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush(true);
    else checkRemote();
  });
  window.addEventListener('pagehide', () => flush(true));
  window.addEventListener('online', () => { if (dirty) flush(); });

  /* ---------- Branchement sur le compte Clerk ---------- */
  function start() {
    if (!window.chantioAuth) return setTimeout(start, 50);
    window.chantioAuth.ready().then((c) => {
      if (!c) return;
      clerk = c;
      const onUser = () => {
        const id = clerk.user ? clerk.user.id : null;
        if (id === uid) return;
        if (!id) {
          // Déconnexion : on efface les données de cet appareil (elles restent sauvegardées en ligne)
          const had = uid || meta().uid;
          ready = false;
          uid = null;
          if (had) { clearLocal(); location.reload(); }
          return;
        }
        syncFor(id);
      };
      clerk.addListener(onUser);
      onUser();
    }, () => {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
