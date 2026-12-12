/* Chantio — section « Mon équipe » (page Mon compte)
   - Créer son équipe (formules Équipe et Entreprise) : les données du compte deviennent celles de l'équipe.
   - Inviter : un lien à envoyer (SMS, WhatsApp, e-mail). Chaque lien sert une seule fois, pendant 14 jours.
   - Rejoindre : ouvrir le lien (chantio.xyz/#equipe/CODE), se connecter, puis « Rejoindre l'équipe ».
   - Le patron voit les membres et peut en retirer ; un membre peut quitter l'équipe.
   Les données passent par assets/sync.js ; l'accès des membres est vérifié par /api/team-access. */
(() => {
  const INVITE = 'chantio-invite';
  const PLAN = { solo: 'Solo', equipe: 'Équipe', pro: 'Entreprise' };
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const day = (iso) => (iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '');

  // Lien d'invitation : chantio.xyz/#equipe/CODE → on garde le code et on passe sur Mon compte
  function catchInvite() {
    const m = location.hash.match(/^#equipe\/([a-z0-9]{8,40})/i);
    if (!m) return;
    try { localStorage.setItem(INVITE, m[1]); } catch {}
    history.replaceState(null, '', '#compte');
    dispatchEvent(new HashChangeEvent('hashchange'));
  }
  catchInvite();
  addEventListener('hashchange', catchInvite);
  const pendingCode = () => { try { return localStorage.getItem(INVITE); } catch { return null; } };
  const dropCode = () => { try { localStorage.removeItem(INVITE); } catch {} };

  const style = document.createElement('style');
  style.textContent = `
  #chantio-team{margin-top:16px;padding-top:18px}
  #chantio-team h2{margin:0 0 4px;font-size:20px}
  #chantio-team .tm-lede{margin:0 0 16px;color:var(--ink-2,#334155);font-size:14px;line-height:1.5}
  #chantio-team .tm-row{display:flex;gap:12px;align-items:center;padding:10px 0;border-top:1px solid var(--line,#e5e9f0)}
  #chantio-team .tm-row:first-child{border-top:0}
  #chantio-team .tm-av{flex:0 0 36px;height:36px;border-radius:50%;display:grid;place-items:center;background:var(--blue-wash,#eef3ff);color:var(--blue,#1f4fd1);font-weight:750}
  #chantio-team .tm-who{flex:1;min-width:0}
  #chantio-team .tm-who b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #chantio-team .tm-who small{color:var(--mute,#64748b)}
  #chantio-team .tm-pill{font-size:12px;font-weight:700;padding:3px 8px;border-radius:99px;background:var(--blue-wash,#eef3ff);color:var(--blue,#1f4fd1)}
  #chantio-team .tm-pill.off{background:#fff1f0;color:#b42318}
  #chantio-team .tm-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
  #chantio-team .tm-form{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
  #chantio-team .tm-form input{flex:1 1 220px;min-height:44px;padding:0 12px;border:1px solid var(--line-2,#d5dbe5);border-radius:10px;font:inherit}
  #chantio-team .tm-link{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
  #chantio-team .tm-link input{flex:1 1 260px;min-height:44px;padding:0 12px;border:1px solid var(--line-2,#d5dbe5);border-radius:10px;font:inherit;background:var(--paper-2,#f6f8fb)}
  #chantio-team .tm-note{margin:12px 0 0;padding:10px 12px;border-radius:10px;background:var(--blue-wash,#eef3ff);font-size:14px;line-height:1.45}
  #chantio-team .tm-note.warn{background:#fffaeb;color:#7a2e0e}
  #chantio-team .tm-sub{margin:18px 0 4px;font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:var(--mute,#64748b)}
  #chantio-team .tm-err{color:#b42318;font-size:14px;margin:10px 0 0}`;
  document.head.append(style);

  let clerk = null;
  let state = { loading: true };
  let lastLink = '';
  let busy = false;
  let error = '';

  const S = () => window.chantioSync;
  const me = () => {
    const u = clerk && clerk.user;
    if (!u) return null;
    return {
      id: u.id,
      email: u.primaryEmailAddress?.emailAddress || '',
      name: [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username || '',
      role: u.publicMetadata?.role,
      plan: u.publicMetadata?.chantio?.plan,
      status: u.publicMetadata?.chantio?.status,
    };
  };
  const canCreate = (m) => m && (m.role === 'owner' || m.role === 'admin' || (['equipe', 'pro'].includes(m.plan) && ['active', 'trialing', 'past_due'].includes(m.status)));

  async function get(path) {
    const r = await fetch(S().rest(path), { headers: await S().headers() });
    if (!r.ok) throw new Error(`lecture ${r.status}`);
    return r.json();
  }
  async function teamAccess() {
    try {
      const token = await clerk.session.getToken();
      const r = await fetch('/api/team-access', { headers: { Authorization: `Bearer ${token}` } });
      return r.ok ? r.json() : null;
    } catch { return null; }
  }

  async function load() {
    if (!S() || !clerk?.user) return;
    error = '';
    try {
      const mine = await get(`team_members?select=team_id,role&user_id=eq.${encodeURIComponent(clerk.user.id)}`);
      if (!mine.length) {
        const code = pendingCode();
        let invite = null;
        if (code) invite = await S().rpc('invite_info', { p_code: code });
        state = { team: null, invite, code };
      } else {
        const tid = mine[0].team_id;
        const [team] = await get(`teams?select=id,name,owner_id,created_at&id=eq.${tid}`);
        const members = await get(`team_members?select=user_id,email,name,role,joined_at&team_id=eq.${tid}&order=joined_at.asc`);
        const invites = mine[0].role === 'patron'
          ? await get(`team_invites?select=code,created_at,expires_at&team_id=eq.${tid}&used_by=is.null&expires_at=gt.${new Date().toISOString()}&order=created_at.desc`)
          : [];
        const access = await teamAccess();
        state = { team, role: mine[0].role, members, invites, access };
        if (lastLink && !invites.some((i) => lastLink.endsWith(i.code))) lastLink = ''; // lien utilisé ou annulé
        if (pendingCode()) dropCode(); // déjà dans une équipe : le lien n'a plus d'utilité
      }
    } catch (e) {
      state = { failed: true };
    }
    render();
  }

  /* ---------- Affichage ---------- */
  function memberRow(m, isPatron, seats, idx) {
    const label = m.name || m.email || 'Membre';
    const initials = label.trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
    const over = seats && idx >= seats;
    const self = m.user_id === clerk.user.id;
    return `<div class="tm-row"><div class="tm-av">${esc(initials)}</div>
      <div class="tm-who"><b>${esc(label)}${self ? ' (vous)' : ''}</b><small>${esc(m.email || '')}${m.joined_at ? ` · depuis le ${day(m.joined_at)}` : ''}</small></div>
      ${over ? '<span class="tm-pill off">Sans place</span>' : `<span class="tm-pill">${m.role === 'patron' ? 'Patron' : 'Membre'}</span>`}
      ${isPatron && !self ? `<button type="button" class="btn danger" data-tm-remove="${esc(m.user_id)}" data-tm-name="${esc(label)}">Retirer</button>` : ''}</div>`;
  }

  function html() {
    const m = me();
    if (state.loading) return '<p class="small">Chargement de votre équipe…</p>';
    if (state.failed) return `<h2>Mon équipe</h2><p class="tm-lede">Impossible de charger votre équipe pour l’instant. Vérifiez votre connexion internet.</p><div class="tm-actions"><button type="button" class="btn" data-tm-reload>Réessayer</button></div>`;
    const err = error ? `<p class="tm-err">${esc(error)}</p>` : '';

    // Pas d'équipe
    if (!state.team) {
      if (state.code) {
        const inv = state.invite;
        if (!inv || !inv.valid) {
          return `<h2>Invitation</h2><p class="tm-lede">Ce lien d’invitation n’est plus valable (déjà utilisé ou expiré). Demandez un nouveau lien à votre patron.</p>
            <div class="tm-actions"><button type="button" class="btn" data-tm-ignore>D’accord</button></div>`;
        }
        return `<h2>Rejoindre l’équipe « ${esc(inv.team)} »</h2>
          <p class="tm-lede">${inv.by ? `<b>${esc(inv.by)}</b> vous invite` : 'Vous êtes invité'} à travailler sur le même Chantio : clients, chantiers, devis, factures et planning partagés.</p>
          ${m && hasOwnData() ? '<p class="tm-note warn">Les données actuellement dans votre compte ne seront plus affichées : vous verrez celles de l’équipe. Elles restent sauvegardées et reviennent si vous quittez l’équipe.</p>' : ''}
          <div class="tm-actions"><button type="button" class="btn pri" data-tm-join ${busy ? 'disabled' : ''}>Rejoindre l’équipe</button><button type="button" class="btn" data-tm-ignore>Ignorer</button></div>${err}`;
      }
      if (canCreate(m)) {
        return `<h2>Mon équipe</h2>
          <p class="tm-lede">Travaillez à plusieurs sur le même Chantio : vos collègues voient et modifient les mêmes clients, chantiers, devis, factures et le même planning. ${m.role === 'owner' || m.role === 'admin' ? 'Votre compte administrateur permet <b>des comptes illimités</b>.' : `Votre formule ${esc(PLAN[m.plan] || 'Entreprise')} inclut ${m.plan === 'equipe' ? '<b>5 comptes</b> (vous compris)' : '<b>des comptes illimités</b>'}.`}</p>
          <form class="tm-form" data-tm-create><input name="name" maxlength="80" placeholder="Nom de l’équipe (ex. : votre entreprise)" value="${esc(defaultName())}" aria-label="Nom de l’équipe" required>
          <button type="submit" class="btn pri" ${busy ? 'disabled' : ''}>Créer mon équipe</button></form>
          <p class="small" style="margin-top:8px">Vos données actuelles deviennent celles de l’équipe.</p>${err}`;
      }
      return `<h2>Mon équipe</h2>
        <p class="tm-lede">Travailler à plusieurs sur le même Chantio est inclus dans les formules <b>Équipe</b> (5 comptes) et <b>Entreprise</b> (comptes illimités).</p>
        <div class="tm-actions"><a class="btn pri" href="#abonnement">Voir les formules</a></div>
        <p class="small" style="margin-top:12px">Un collègue vous a invité ? Ouvrez le lien qu’il vous a envoyé.</p>`;
    }

    // Dans une équipe
    const isPatron = state.role === 'patron';
    const a = state.access || {};
    const seats = a.team?.seats || null;
    const used = state.members.length;
    let note = '';
    if (a.ok === false && a.why === 'owner_sub') note = `<p class="tm-note warn">${isPatron ? 'Votre abonnement n’est pas actif : vos membres n’ont plus accès à Chantio.' : 'L’abonnement du patron de l’équipe n’est plus actif : demandez-lui de le réactiver.'}</p>`;
    else if (a.ok === false && a.why === 'full') note = `<p class="tm-note warn">L’équipe est complète (${seats} comptes avec la formule ${esc(PLAN[a.team?.plan] || '')}). Le patron peut passer à la formule Entreprise pour ajouter des comptes.</p>`;
    else if (a.ok === false && a.why === 'plan') note = '<p class="tm-note warn">La formule du patron ne permet pas d’ajouter des membres. Il faut la formule Équipe ou Entreprise.</p>';
    else if (isPatron && seats && used > seats) note = `<p class="tm-note warn">Votre formule inclut ${seats} comptes : ${used - seats} membre(s) n’ont pas accès. Passez à la formule Entreprise ou retirez des membres.</p>`;

    const invites = isPatron && state.invites.length
      ? `<p class="tm-sub">Invitations en attente</p>${state.invites.map((i) => `<div class="tm-row"><div class="tm-who"><b>Lien créé le ${day(i.created_at)}</b><small>Valable jusqu’au ${day(i.expires_at)}</small></div><button type="button" class="btn" data-tm-copy="${esc(i.code)}">Copier</button><button type="button" class="btn danger" data-tm-cancel="${esc(i.code)}">Annuler</button></div>`).join('')}`
      : '';
    const link = isPatron && lastLink
      ? `<div class="tm-note"><b>Lien d’invitation prêt.</b> Envoyez-le à votre collègue : il l’ouvre, se connecte (ou crée son compte), puis clique sur « Rejoindre l’équipe ». Le lien sert une seule fois.
          <div class="tm-link"><input readonly value="${esc(lastLink)}" aria-label="Lien d’invitation"><button type="button" class="btn pri" data-tm-copylink>Copier</button>${navigator.share ? '<button type="button" class="btn" data-tm-share>Envoyer…</button>' : ''}</div>
          <div class="tm-actions"><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(inviteText(lastLink))}">WhatsApp</a><a class="btn" href="sms:?&body=${encodeURIComponent(inviteText(lastLink))}">SMS</a><a class="btn" href="mailto:?subject=${encodeURIComponent('Rejoignez notre équipe sur Chantio')}&body=${encodeURIComponent(inviteText(lastLink))}">E-mail</a></div></div>`
      : '';
    const full = isPatron && seats && used + state.invites.length >= seats;
    const actions = isPatron
      ? `<div class="tm-actions"><button type="button" class="btn pri" data-tm-invite ${busy || full ? 'disabled' : ''}>Inviter un collègue</button>${used === 1 ? `<button type="button" class="btn danger" data-tm-leave>Supprimer l’équipe</button>` : ''}</div>${full ? `<p class="small" style="margin-top:8px">Toutes les places de votre formule sont prises (${seats} comptes). Passez à la formule Entreprise pour en ajouter.</p>` : ''}`
      : '<div class="tm-actions"><button type="button" class="btn danger" data-tm-leave>Quitter l’équipe</button></div>';

    return `<h2>Mon équipe : ${esc(state.team.name)}</h2>
      <p class="tm-lede">Tous les membres travaillent sur le même Chantio. Les modifications des autres apparaissent toutes seules, en quelques secondes.${seats ? ` <b>${used}/${seats}</b> comptes utilisés.` : ''}</p>
      ${note}
      <div>${state.members.map((x, i) => memberRow(x, isPatron, seats, i)).join('')}</div>
      ${invites}${link}${actions}${err}`;
  }

  const defaultName = () => {
    try { return JSON.parse(localStorage.getItem('chantio-v1') || 'null')?.settings?.company?.name || ''; } catch { return ''; }
  };
  const hasOwnData = () => {
    try {
      const d = JSON.parse(localStorage.getItem('chantio-v1') || 'null');
      return !!(d && ['clients', 'chantiers', 'docs'].some((k) => d[k]?.length));
    } catch { return false; }
  };
  const inviteText = (l) => `Bonjour, je vous invite à rejoindre notre équipe sur Chantio, pour partager nos chantiers, devis et factures : ${l}`;
  const linkOf = (code) => `${location.origin}/app#equipe/${code}`;

  function render() {
    const auth = document.getElementById('auth');
    const box = auth && auth.querySelector('.auth-me') ? auth : null;
    let el = document.getElementById('chantio-team');
    if (!box || !clerk?.user || !S()) { el?.remove(); return; }
    if (!el) {
      el = document.createElement('section');
      el.id = 'chantio-team';
      el.className = 'box';
      box.append(el);
    }
    const h = html();
    if (el.dataset.h !== h) { el.innerHTML = h; el.dataset.h = h; }
  }

  /* ---------- Actions ---------- */
  async function run(fn) {
    if (busy) return;
    busy = true;
    error = '';
    render();
    try { await fn(); } catch (e) { error = frenchError(e); }
    busy = false;
    render();
  }
  const frenchError = (e) => {
    const m = String(e && e.message || '');
    if (/déjà dans une équipe/.test(m)) return 'Ce compte fait déjà partie d’une équipe.';
    if (/invalide|utilisée/.test(m)) return 'Ce lien d’invitation n’est plus valable. Demandez un nouveau lien.';
    if (/retirez/.test(m)) return 'Retirez d’abord les autres membres avant de supprimer l’équipe.';
    if (/réservé au patron/.test(m)) return 'Seul le patron de l’équipe peut faire cela.';
    return 'Une erreur est survenue. Réessayez dans un instant.';
  };
  const toast = (t) => {
    const d = document.createElement('div');
    d.className = 'chantio-toast';
    d.textContent = t;
    document.body.append(d);
    setTimeout(() => d.remove(), 4000);
  };
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); toast('Lien copié.'); } catch { toast('Sélectionnez le lien et copiez-le.'); }
  };

  document.addEventListener('submit', (e) => {
    const f = e.target.closest && e.target.closest('[data-tm-create]');
    if (!f) return;
    e.preventDefault();
    const name = f.elements.name.value.trim();
    run(async () => {
      const data = await S().beforeSwitch();
      const m = me();
      await S().rpc('create_team', { p_name: name, p_data: data, p_email: m.email, p_display: m.name });
      S().afterSwitch();
    });
  });

  document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest('#chantio-team [data-tm-reload],#chantio-team [data-tm-ignore],#chantio-team [data-tm-join],#chantio-team [data-tm-invite],#chantio-team [data-tm-copylink],#chantio-team [data-tm-share],#chantio-team [data-tm-copy],#chantio-team [data-tm-cancel],#chantio-team [data-tm-remove],#chantio-team [data-tm-leave]');
    if (!t) return;
    if (t.hasAttribute('data-tm-reload')) { state = { loading: true }; render(); load(); }
    else if (t.hasAttribute('data-tm-ignore')) { dropCode(); load(); }
    else if (t.hasAttribute('data-tm-join')) {
      run(async () => {
        await S().beforeSwitch();
        const m = me();
        await S().rpc('join_team', { p_code: pendingCode(), p_email: m.email, p_display: m.name });
        dropCode();
        S().afterSwitch();
      });
    } else if (t.hasAttribute('data-tm-invite')) {
      run(async () => { const code = await S().rpc('create_invite'); lastLink = linkOf(code); await load(); });
    } else if (t.hasAttribute('data-tm-copylink')) copy(lastLink);
    else if (t.hasAttribute('data-tm-share')) navigator.share({ title: 'Chantio', text: inviteText(lastLink) }).catch(() => {});
    else if (t.hasAttribute('data-tm-copy')) copy(linkOf(t.getAttribute('data-tm-copy')));
    else if (t.hasAttribute('data-tm-cancel')) {
      const code = t.getAttribute('data-tm-cancel');
      run(async () => {
        const r = await fetch(S().rest(`team_invites?code=eq.${encodeURIComponent(code)}`), { method: 'DELETE', headers: await S().headers() });
        if (!r.ok) throw new Error('annulation');
        if (lastLink.endsWith(code)) lastLink = '';
        await load();
      });
    } else if (t.hasAttribute('data-tm-remove')) {
      if (!confirmBox(`Retirer ${t.getAttribute('data-tm-name')} de l’équipe ? Cette personne n’aura plus accès aux données de l’équipe.`)) return;
      const id = t.getAttribute('data-tm-remove');
      run(async () => { await S().rpc('remove_member', { p_user: id }); await load(); });
    } else if (t.hasAttribute('data-tm-leave')) {
      const patron = state.role === 'patron';
      if (!confirmBox(patron
        ? 'Supprimer l’équipe ? Ses données (clients, chantiers, devis, factures) seront supprimées définitivement. Pensez à faire un export depuis Réglages avant.'
        : 'Quitter l’équipe ? Vous ne verrez plus ses données. Vous retrouverez celles de votre compte personnel.')) return;
      run(async () => {
        await S().beforeSwitch();
        await S().rpc('leave_team');
        S().afterSwitch();
      });
    }
  });
  // Confirmation simple (fenêtre du navigateur)
  const confirmBox = (msg) => window.confirm(msg);

  /* ---------- Démarrage ---------- */
  const root = document.getElementById('root');
  if (root) new MutationObserver(() => render()).observe(root, { childList: true, subtree: true });
  addEventListener('chantio-sync', () => { state = { loading: true }; load(); });
  // La section se met à jour quand on ouvre Mon compte, puis toutes les 20 secondes tant qu'elle est affichée
  addEventListener('hashchange', () => { if (/^#compte(\/|$)/.test(location.hash)) load(); });
  setInterval(() => { if (!document.hidden && !busy && document.getElementById('chantio-team')) load(); }, 20000);
  const start = () => {
    if (!window.chantioAuth || !window.chantioSync) return setTimeout(start, 80);
    window.chantioAuth.ready().then((c) => {
      if (!c) return;
      clerk = c;
      let uid = clerk.user?.id || '';
      clerk.addListener(() => { const n = clerk.user?.id || ''; if (n !== uid) { uid = n; state = { loading: true }; lastLink = ''; load(); } });
      load();
    }, () => {});
  };
  start();
})();
