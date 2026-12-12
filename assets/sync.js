/* Chantio — sauvegarde en ligne et partage d'équipe (base de données Supabase)
   Les données de l'appli (clients, chantiers, devis, factures, planning…) sont enregistrées :
   - dans la table « chantio_data » (une ligne par compte) pour un compte seul ;
   - dans la table « teams » (une ligne par équipe) quand le compte fait partie d'une équipe :
     tous les membres travaillent alors sur le même Chantio.
   Plusieurs personnes ou appareils peuvent modifier en même temps : à chaque envoi, on vérifie que
   personne n'a changé les données entre-temps ; sinon on FUSIONNE (élément par élément : un client,
   un devis, une ligne de devis…) avant de renvoyer. Les changements des autres apparaissent tout seuls.
   Sécurité : Row Level Security dans la base + jeton de session Clerk. La clé Supabase est publique.
   Ce script doit être chargé AVANT assets/app-7.js (script classique, pas un module). */
(() => {
  const cfg = window.CHANTIO_CONFIG || {};
  const URL_ = (cfg.supabaseUrl || '').replace(/\/$/, '');
  const ANON = cfg.supabaseKey || '';
  if (!URL_ || !ANON) return;

  const KEYS = ['chantio-v1', 'chantio-einv'];
  const META = 'chantio-sync'; // { uid, target, rev }
  const BASE = 'chantio-sync-base'; // dernière version commune avec le serveur (sert à la fusion)
  const ls = window.localStorage;
  const rawGet = Storage.prototype.getItem;
  const rawSet = Storage.prototype.setItem;
  const rawRemove = Storage.prototype.removeItem;

  let clerk = null;
  let uid = null;
  let target = null; // { kind:'perso'|'team', table, key, id }
  let ready = false;
  let dirty = false;
  let applying = false;
  let timer = null;
  let pushing = null;
  let pollTimer = null;

  const J = (v) => JSON.stringify(v);
  const meta = () => { try { return JSON.parse(rawGet.call(ls, META) || 'null') || {}; } catch { return {}; } };
  const setMeta = (m) => { try { rawSet.call(ls, META, J(m)); } catch {} };
  const base = () => { try { return JSON.parse(rawGet.call(ls, BASE) || 'null'); } catch { return null; } };
  const setBase = (d) => { try { rawSet.call(ls, BASE, J(d || {})); } catch {} };
  const tag = () => (target ? `${target.kind}:${target.id}` : null);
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
      if (data && data[k] != null) rawSet.call(ls, k, J(data[k]));
      else rawRemove.call(ls, k);
    }
  };
  const clearLocal = () => { for (const k of [...KEYS, META, BASE]) rawRemove.call(ls, k); };

  /* ---------- Fusion de deux versions (base commune → la nôtre / celle du serveur) ---------- */
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const byId = (a) => Array.isArray(a) && a.length > 0 && a.every((x) => isObj(x) && x.id != null);
  function merge(b, l, r) {
    if (J(l) === J(r)) return l;
    if (J(l) === J(b)) return r; // nous n'avons rien changé ici : on prend la leur
    if (J(r) === J(b)) return l; // ils n'ont rien changé ici : on garde la nôtre
    if (isObj(l) && isObj(r)) {
      const bb = isObj(b) ? b : {};
      const out = {};
      for (const k of new Set([...Object.keys(r), ...Object.keys(l)])) {
        const inL = k in l, inR = k in r;
        if (inL && inR) out[k] = merge(bb[k], l[k], r[k]);
        else if (inL) { if (!(k in bb) || J(l[k]) !== J(bb[k])) out[k] = l[k]; }
        else if (!(k in bb) || J(r[k]) !== J(bb[k])) out[k] = r[k];
      }
      return out;
    }
    if (Array.isArray(l) && Array.isArray(r) && (byId(l) || byId(r)) && l.concat(r).every((x) => isObj(x) && x.id != null)) {
      const B = new Map((Array.isArray(b) ? b : []).filter((x) => isObj(x) && x.id != null).map((x) => [x.id, x]));
      const L = new Map(l.map((x) => [x.id, x]));
      const R = new Map(r.map((x) => [x.id, x]));
      const keep = (id) => {
        const inB = B.has(id), inL = L.has(id), inR = R.has(id);
        if (inL && inR) return merge(B.get(id), L.get(id), R.get(id));
        if (inL) return inB && J(L.get(id)) === J(B.get(id)) ? undefined : L.get(id); // supprimé chez eux
        return inB && J(R.get(id)) === J(B.get(id)) ? undefined : R.get(id); // supprimé chez nous
      };
      const out = [];
      const seen = new Set();
      for (const x of [...r, ...l]) {
        if (seen.has(x.id)) continue;
        seen.add(x.id);
        const v = keep(x.id);
        if (v !== undefined) out.push(v);
      }
      return out;
    }
    return l; // même valeur modifiée des deux côtés : notre version gagne
  }

  /* ---------- Messages ---------- */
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
  const rest = (path) => `${URL_}/rest/v1/${path}`;
  async function rpc(name, args) {
    const r = await fetch(rest(`rpc/${name}`), { method: 'POST', headers: await headers(), body: J(args || {}) });
    const body = await r.text();
    let v = null;
    try { v = body ? JSON.parse(body) : null; } catch {}
    if (!r.ok) throw new Error((v && v.message) || `rpc ${r.status}`);
    return v;
  }
  async function findTarget() {
    const r = await fetch(rest(`team_members?select=team_id,role&user_id=eq.${encodeURIComponent(uid)}`), { headers: await headers() });
    if (!r.ok) throw new Error(`team ${r.status}`);
    const rows = await r.json();
    if (rows[0]) return { kind: 'team', table: 'teams', key: 'id', id: rows[0].team_id, role: rows[0].role };
    return { kind: 'perso', table: 'chantio_data', key: 'user_id', id: uid };
  }
  async function pull() {
    const r = await fetch(rest(`${target.table}?select=data,updated_at&${target.key}=eq.${encodeURIComponent(target.id)}`), { headers: await headers() });
    if (!r.ok) throw new Error(`pull ${r.status}`);
    return (await r.json())[0] || null;
  }
  // Envoi « si personne n'a changé entre-temps » : renvoie la ligne enregistrée, ou null en cas de conflit
  async function save(data, rev, keepalive) {
    const now = new Date().toISOString();
    const body = J({ data, updated_at: now });
    const ka = !!keepalive && body.length < 60000;
    let r;
    if (rev) {
      r = await fetch(rest(`${target.table}?${target.key}=eq.${encodeURIComponent(target.id)}&updated_at=eq.${encodeURIComponent(rev)}`), {
        method: 'PATCH', headers: await headers({ Prefer: 'return=representation' }), body, keepalive: ka,
      });
    } else if (target.kind === 'perso') {
      r = await fetch(rest('chantio_data'), {
        method: 'POST', headers: await headers({ Prefer: 'return=representation' }), body: J({ user_id: uid, data, updated_at: now }), keepalive: ka,
      });
      if (r.status === 409) return null; // la ligne existe déjà (créée depuis un autre appareil)
    } else return null;
    if (!r.ok) throw new Error(`save ${r.status}`);
    return (await r.json())[0] || null;
  }

  // Affiche de nouvelles données sans recharger la page (sinon : rechargement)
  function applyLive(data) {
    applying = true;
    try {
      writeLocal(data);
      if (typeof window.chantioReplace === 'function') window.chantioReplace((data && data['chantio-v1']) || {});
      else location.reload();
    } finally { applying = false; }
  }

  async function push(keepalive) {
    if (!ready || !target) return;
    dirty = false;
    for (let attempt = 0; attempt < 4; attempt++) {
      const m = meta();
      const local = snapshot();
      const row = await save(local, m.rev, keepalive);
      if (row) { setMeta({ uid, target: tag(), rev: row.updated_at }); setBase(local); warned = false; return; }
      // Conflit : quelqu'un a modifié entre-temps → on récupère, on fusionne, on réessaie
      const remote = await pull();
      if (!remote) { setMeta({ uid, target: tag(), rev: null }); continue; }
      const merged = merge(base() || {}, local, remote.data || {});
      setMeta({ uid, target: tag(), rev: remote.updated_at });
      setBase(remote.data || {});
      if (J(merged) !== J(local)) applyLive(merged);
      if (J(merged) === J(remote.data || {})) return; // rien de plus à envoyer
    }
    dirty = true;
    throw new Error('conflits répétés');
  }
  function schedule() {
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(flush, 1200);
  }
  function flush(keepalive) {
    if (!dirty || !ready) return;
    clearTimeout(timer);
    if (pushing) { timer = setTimeout(flush, 800); return; }
    pushing = push(keepalive).catch(() => { dirty = true; warnOnce(); timer = setTimeout(flush, 15000); }).finally(() => { pushing = null; });
  }

  // Chaque enregistrement de l'appli dans le navigateur déclenche un envoi
  Storage.prototype.setItem = function (k, v) {
    rawSet.call(this, k, v);
    if (this === ls && KEYS.includes(k) && !applying) { if (ready) schedule(); else dirty = true; }
  };

  /* ---------- Démarrage pour un compte ---------- */
  function done() {
    ready = true;
    try { sessionStorage.removeItem('chantio-sync-reload'); } catch {}
    startPolling();
  }
  function reloadOnce() {
    try {
      const n = Number(sessionStorage.getItem('chantio-sync-reload') || 0);
      if (n >= 2) { done(); return; } // sécurité anti-boucle
      sessionStorage.setItem('chantio-sync-reload', String(n + 1));
    } catch {}
    location.reload();
  }

  async function syncFor(newUid) {
    ready = false;
    uid = newUid;
    const m = meta();
    let row;
    try {
      target = await findTarget();
      row = await pull();
    } catch {
      if (m.uid === uid && target && m.target === tag()) done(); else warnOnce();
      return;
    }
    const same = m.uid === uid && m.target === tag();
    window.chantioSync.target = target;
    window.dispatchEvent(new Event('chantio-sync'));

    if (row) {
      if (same && m.rev === row.updated_at) { done(); if (dirty) flush(); return; }
      if (same && dirty) { done(); flush(); return; } // modifs locales en attente : fusion à l'envoi
      // Données d'un autre compte ou d'une autre équipe sur cet appareil, ou changements faits ailleurs
      writeLocal(row.data);
      setBase(row.data);
      setMeta({ uid, target: tag(), rev: row.updated_at });
      reloadOnce();
      return;
    }
    if (target.kind === 'team' || (m.uid && !same)) {
      // Rien en ligne pour cette cible, et les données de l'appareil ne lui appartiennent pas
      clearLocal();
      setMeta({ uid, target: tag(), rev: null });
      reloadOnce();
      return;
    }
    // Première fois pour ce compte : on envoie ce qui est dans le navigateur
    setMeta({ uid, target: tag(), rev: null });
    setBase({});
    done();
    const had = hasLocalData();
    try {
      dirty = true;
      await push();
      if (had) toast('Vos données sont maintenant sauvegardées en ligne et disponibles sur tous vos appareils.', 6000);
    } catch { warnOnce(); }
  }

  /* ---------- Récupérer les changements des autres ---------- */
  const busy = () => {
    const a = document.activeElement;
    if (a && a.matches && a.matches('input,textarea,select,[contenteditable]')) return true;
    return !!document.querySelector('.overlay, dialog[open]');
  };
  async function checkRemote() {
    if (!ready || !target || pushing || document.hidden) return;
    try {
      const row = await pull();
      if (!row) return;
      const m = meta();
      if (row.updated_at === m.rev) return;
      if (dirty) { flush(); return; } // la fusion se fera à l'envoi
      if (busy()) return; // on attend que la personne ait fini de taper
      setMeta({ uid, target: tag(), rev: row.updated_at });
      setBase(row.data);
      applyLive(row.data);
    } catch {}
  }
  function startPolling() {
    clearInterval(pollTimer);
    pollTimer = setInterval(checkRemote, target && target.kind === 'team' ? 15000 : 60000);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush(true);
    else checkRemote();
  });
  window.addEventListener('pagehide', () => flush(true));
  window.addEventListener('online', () => { if (dirty) flush(); else checkRemote(); });

  /* ---------- Outils pour la section « Mon équipe » (assets/team.js) ---------- */
  window.chantioSync = {
    target: null,
    rpc,
    headers,
    rest,
    // Avant de changer d'équipe : on envoie ce qui reste, et on renvoie les données actuelles
    async beforeSwitch() {
      if (dirty && ready) { try { await push(); } catch {} }
      return snapshot();
    },
    // Après : on vide l'appareil et on recharge, la synchronisation repart sur la bonne cible
    afterSwitch() {
      clearLocal();
      location.hash = '#compte';
      location.reload();
    },
  };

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
          target = null;
          clearInterval(pollTimer);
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
