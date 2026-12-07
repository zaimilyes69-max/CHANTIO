/* Chantio — page « Gestion », visible seulement par le propriétaire (rôle Clerk « owner »)
   Adresse : #gestion, avec un onglet « Gestion » ajouté dans la barre de navigation.
   Chiffres clés, liste des inscrits (filtres, tri, recherche, export CSV), fiche détaillée de
   chaque compte : nommer ou retirer un administrateur, bloquer / débloquer, supprimer.
   Toutes les vérifications se refont côté serveur (/api/admin). */
(() => {
  const PLAN = { solo: 'Solo', equipe: 'Équipe', pro: 'Entreprise' };
  const STATUS = {
    active: ['Abonné', 'ok'],
    trialing: ['En essai', 'trial'],
    past_due: ['Paiement en retard', 'warn'],
    canceled: ['Résilié', 'off'],
    unpaid: ['Impayé', 'warn'],
    paused: ['En pause', 'off'],
    incomplete: ['Paiement inachevé', 'warn'],
    incomplete_expired: ['Paiement expiré', 'off'],
  };
  const ERRORS = {
    not_configured: 'La clé CLERK_SECRET_KEY n’est pas encore réglée dans Vercel : la liste des comptes ne peut pas s’afficher.',
    login: 'Session expirée : reconnectez-vous.',
    forbidden: 'Cette page est réservée au propriétaire.',
    self: 'Vous ne pouvez pas faire cette action sur votre propre compte.',
    owner: 'Le compte du propriétaire ne se modifie pas ici.',
  };
  const FILTERS = [
    ['all', 'Tous', () => true],
    ['active', 'Abonnés', (u) => u.sub?.status === 'active'],
    ['trialing', 'En essai', (u) => u.sub?.status === 'trialing'],
    ['late', 'Paiement en retard', (u) => ['past_due', 'unpaid', 'incomplete'].includes(u.sub?.status)],
    ['none', 'Sans abonnement', (u) => !u.role && !['active', 'trialing', 'past_due', 'unpaid'].includes(u.sub?.status)],
    ['admins', 'Administrateurs', (u) => !!u.role],
    ['banned', 'Bloqués', (u) => u.banned],
  ];
  const SORTS = {
    recent: ['Inscription récente', (a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')],
    active: ['Dernière activité', (a, b) => (b.lastActiveAt || b.lastSignInAt || '').localeCompare(a.lastActiveAt || a.lastSignInAt || '')],
    name: ['Nom', (a, b) => (a.name || a.email).localeCompare(b.name || b.email, 'fr')],
  };

  let clerk = null;
  let users = null;
  let error = '';
  let loading = false;
  let query = '';
  let filter = 'all';
  let sort = 'recent';
  let openId = '';
  let busy = '';
  let ask = null; // { text, confirm, danger, typed, run }
  let toast = '';
  let toastTimer = 0;

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const day = (iso) => (iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
  const when = (iso) => {
    if (!iso) return 'jamais';
    const d = (Date.now() - new Date(iso)) / 864e5;
    if (d < 1 / 24) return 'à l’instant';
    if (d < 1) return `il y a ${Math.round(d * 24)} h`;
    if (d < 30) return `il y a ${Math.round(d)} j`;
    return `le ${day(iso)}`;
  };
  // Les fonctions serveur tournent sur Vercel : si le site est servi ailleurs (ex. chantio.xyz via GitHub Pages), on les appelle là-bas.
  const API = /(\.vercel\.app|chantio\.xyz|localhost|127\.0\.0\.1)$/.test(location.hostname) ? '' : 'https://chantio-ivory.vercel.app';
  const isOwner = () => clerk?.user?.publicMetadata?.role === 'owner';
  const onPage = () => /^#gestion(\/|$)/.test(location.hash);
  const label = (u) => u.name || u.email || u.id;

  const style = document.createElement('style');
  style.textContent = `
  #chantio-admin{position:fixed;left:0;right:0;z-index:9;overflow:auto;background:var(--panel,#eef2f8);
    padding:24px max(3vw,16px) calc(40px + env(safe-area-inset-bottom))}
  #chantio-admin[hidden]{display:none}
  #chantio-admin,#chantio-admin *{box-sizing:border-box}
  #chantio-admin .ad{max-width:1100px;margin:0 auto}
  #chantio-admin h1{margin:0;font-size:30px;line-height:1.15;color:var(--ink,#0e1726)}
  #chantio-admin h2{margin:0;font-size:20px;color:var(--ink,#0e1726)}
  #chantio-admin .ad-sub{margin:6px 0 20px;color:var(--mute,#64748b);font-size:15px}
  #chantio-admin .ad-head{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;justify-content:space-between;margin-bottom:4px}
  #chantio-admin .ad-head .btns{display:flex;gap:8px;flex-wrap:wrap}
  #chantio-admin .ad-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-bottom:18px}
  #chantio-admin .ad-stat{background:#fff;border-radius:14px;padding:14px 16px;box-shadow:0 2px 8px #0f172a12}
  #chantio-admin .ad-stat span{display:block;font-size:13px;color:var(--mute,#64748b);font-weight:600}
  #chantio-admin .ad-stat b{display:block;font-size:26px;margin-top:2px;color:var(--ink,#0e1726);font-variant-numeric:tabular-nums}
  #chantio-admin .ad-card{background:#fff;border-radius:16px;box-shadow:0 2px 8px #0f172a12;overflow:hidden}
  #chantio-admin .ad-tools{display:flex;gap:10px;padding:14px 14px 10px;flex-wrap:wrap;align-items:center}
  #chantio-admin .ad-search{flex:1;min-width:200px;position:relative}
  #chantio-admin .ad-search svg{position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--mute,#64748b)}
  #chantio-admin input,#chantio-admin select{min-height:42px;border:1px solid var(--line-2,#d5dbe5);border-radius:10px;font:inherit;font-size:16px;background:#fff;color:var(--ink,#0e1726)}
  #chantio-admin input{width:100%;padding:0 12px 0 38px}
  #chantio-admin select{padding:0 10px;width:auto;flex:none;max-width:100%}
  #chantio-admin .ad-chips{display:flex;gap:6px;padding:0 14px 12px;overflow-x:auto;scrollbar-width:none;border-bottom:1px solid var(--line,#e2e8f0)}
  #chantio-admin .ad-chips button{flex:none;min-height:34px;border-radius:999px;font-size:14px;font-weight:600;padding:0 12px}
  #chantio-admin .ad-chips button[aria-pressed=true]{background:var(--ink,#0e1726);border-color:var(--ink,#0e1726);color:#fff}
  #chantio-admin .ad-chips small{opacity:.7;margin-left:4px;font-variant-numeric:tabular-nums}
  #chantio-admin button{min-height:40px;border-radius:10px;border:1px solid var(--line-2,#d5dbe5);background:#fff;font:inherit;font-weight:700;padding:0 14px;cursor:pointer;color:var(--ink,#0e1726)}
  #chantio-admin button.pri{background:var(--blue,#1f4fd1);border-color:var(--blue,#1f4fd1);color:#fff}
  #chantio-admin button.danger{color:#b42318;border-color:#fecdca}
  #chantio-admin button.danger.fill{background:#d92d20;border-color:#d92d20;color:#fff}
  #chantio-admin button:disabled{opacity:.5;cursor:default}
  #chantio-admin .ad-row{display:grid;grid-template-columns:minmax(0,2.2fr) minmax(0,1.3fr) minmax(0,1.2fr) 20px;gap:12px;align-items:center;padding:12px 14px;border:0;border-bottom:1px solid var(--line,#e2e8f0);
    width:100%;text-align:left;background:#fff;border-radius:0;min-height:64px;font-weight:400;cursor:pointer}
  #chantio-admin .ad-row:hover{background:#f8fafc}
  #chantio-admin .ad-row:last-child{border-bottom:0}
  #chantio-admin .ad-row .chev{color:#94a3b8}
  #chantio-admin .ad-who{display:flex;gap:10px;align-items:center;min-width:0}
  #chantio-admin .ad-who img,#chantio-admin .ad-av{width:38px;height:38px;border-radius:50%;flex:none;background:var(--blue-wash,#eef3ff);display:grid;place-items:center;font-weight:700;color:var(--blue,#1f4fd1);object-fit:cover}
  #chantio-admin .ad-who div{min-width:0}
  #chantio-admin .ad-who b,#chantio-admin .ad-who small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #chantio-admin .ad-who small,#chantio-admin .ad-meta{color:var(--mute,#64748b);font-size:13px}
  #chantio-admin .pill{display:inline-block;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:700;background:#f1f5f9;color:#334155;margin:2px 4px 2px 0}
  #chantio-admin .pill.owner{background:#0b1730;color:#fff}
  #chantio-admin .pill.admin,#chantio-admin .pill.trial{background:#eef3ff;color:#173ea6}
  #chantio-admin .pill.ok{background:#ecfdf3;color:#067647}
  #chantio-admin .pill.warn{background:#fffaeb;color:#b54708}
  #chantio-admin .pill.off{background:#f1f5f9;color:#64748b}
  #chantio-admin .pill.ban{background:#fef3f2;color:#b42318}
  #chantio-admin .ad-msg{padding:18px;color:var(--ink-2,#334155)}
  #chantio-admin .ad-msg.err{color:#b42318}
  #chantio-admin .ad-help{margin-top:14px;font-size:13px;color:var(--mute,#64748b)}
  #chantio-admin .ad-back{display:inline-flex;align-items:center;gap:6px;border:0;background:none;padding:0;min-height:40px;color:var(--blue,#1f4fd1);margin-bottom:8px}
  #chantio-admin .ad-detail{padding:20px}
  #chantio-admin .ad-detail .ad-who img,#chantio-admin .ad-detail .ad-av{width:56px;height:56px;font-size:20px}
  #chantio-admin .ad-detail .ad-who b{font-size:20px;white-space:normal}
  #chantio-admin dl{display:grid;grid-template-columns:minmax(140px,max-content) 1fr;gap:10px 18px;margin:20px 0;font-size:15px}
  #chantio-admin dt{color:var(--mute,#64748b);font-weight:600}
  #chantio-admin dd{margin:0;color:var(--ink,#0e1726);word-break:break-word}
  #chantio-admin dd code{font-size:13px;background:#f1f5f9;border-radius:6px;padding:2px 6px}
  #chantio-admin dd a{color:var(--blue,#1f4fd1);font-weight:600}
  #chantio-admin .ad-actions{display:flex;flex-wrap:wrap;gap:8px;padding-top:16px;border-top:1px solid var(--line,#e2e8f0)}
  #chantio-admin .ad-note{font-size:13px;color:var(--mute,#64748b);margin:10px 0 0}
  #chantio-admin .ad-modal{position:fixed;inset:0;background:#0b173080;display:grid;place-items:center;padding:16px;z-index:50}
  #chantio-admin .ad-modal>div{background:#fff;border-radius:16px;max-width:440px;width:100%;padding:20px;box-shadow:0 20px 60px #0b173055}
  #chantio-admin .ad-modal p{margin:8px 0 16px;color:var(--ink-2,#334155);line-height:1.45}
  #chantio-admin .ad-modal input{padding:0 12px;margin-bottom:14px}
  #chantio-admin .ad-modal .btns{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
  #chantio-admin .ad-toast{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(90px + env(safe-area-inset-bottom));background:#0b1730;color:#fff;padding:10px 16px;border-radius:12px;font-weight:600;z-index:60;box-shadow:0 8px 24px #0b173055}
  .tabs a.cg-tab{--i:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z'/%3E%3Cpath d='M9 12l2 2 4-4'/%3E%3C/svg%3E")}
  body.cg-on .tabs a[aria-current=page]:not(.cg-tab){background:transparent!important;color:#ffffffbf!important;box-shadow:none!important;font-weight:600!important}
  @media (width<=760px){
    body.cg-owner .tabs{grid-template-columns:repeat(9,minmax(0,1fr))!important}
    .tabs a.cg-tab::after{content:"Gestion"}
    body.cg-on .tabs a[aria-current=page]:not(.cg-tab){color:#ffffffa6!important}
    body.cg-on .tabs a[aria-current=page]:not(.cg-tab)::before{background:currentColor!important;transform:none!important}
    #chantio-admin .ad-row{grid-template-columns:1fr 20px;grid-template-areas:"who chev" "status chev" "meta chev"}
    #chantio-admin .ad-who{grid-area:who}#chantio-admin .ad-st{grid-area:status}#chantio-admin .ad-meta{grid-area:meta}#chantio-admin .ad-row .chev{grid-area:chev}
    #chantio-admin h1{font-size:26px}
    #chantio-admin dl{grid-template-columns:1fr;gap:2px}
    #chantio-admin dd{margin-bottom:10px}
    #chantio-admin .ad-actions button{flex:1 1 100%}
  }`;
  document.head.append(style);

  const panel = document.createElement('div');
  panel.id = 'chantio-admin';
  panel.hidden = true;
  document.body.append(panel);

  const ICON_SEARCH = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';

  function place() {
    const top = document.querySelector('.top');
    const tabs = document.querySelector('.tabs');
    panel.style.top = (top ? Math.max(0, top.getBoundingClientRect().bottom) : 0) + 'px';
    panel.style.bottom = (tabs && getComputedStyle(tabs).position === 'fixed' ? Math.max(0, innerHeight - tabs.getBoundingClientRect().top) : 0) + 'px';
  }

  // Onglet « Gestion » dans la barre de navigation (propriétaire uniquement)
  function syncTab() {
    const owner = isOwner();
    document.body.classList.toggle('cg-owner', owner);
    document.body.classList.toggle('cg-on', owner && onPage());
    document.querySelectorAll('nav.tabs').forEach((nav) => {
      let a = nav.querySelector('a.cg-tab');
      if (!owner) return a?.remove();
      if (!a) {
        a = document.createElement('a');
        a.className = 'cg-tab';
        a.href = '#gestion';
        a.textContent = 'Gestion';
      }
      if (a !== nav.lastElementChild) nav.append(a);
      if (onPage()) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }
  new MutationObserver(() => { if (clerk) syncTab(); }).observe(document.getElementById('root') || document.body, { childList: true, subtree: true });

  async function api(method, body) {
    const token = await clerk.session.getToken();
    const r = await fetch(`${API}/api/admin`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'upstream');
    return j;
  }

  function flash(msg) {
    toast = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast = ''; render(); }, 2800);
    render();
  }

  async function load() {
    if (loading) return;
    loading = true;
    error = '';
    render();
    try {
      users = (await api('GET')).users;
    } catch (e) {
      error = ERRORS[e.message] || 'Impossible de charger les comptes pour le moment.';
    }
    loading = false;
    render();
  }

  async function act(u, body, done) {
    busy = u.id;
    ask = null;
    render();
    try {
      const r = await api('POST', { userId: u.id, ...body });
      if (r.deleted) {
        users = users.filter((x) => x.id !== u.id);
        openId = '';
      } else if (r.user) {
        users = users.map((x) => (x.id === u.id ? r.user : x));
      }
      flash(done);
    } catch (e) {
      flash(ERRORS[e.message] || 'La modification n’a pas pu être enregistrée.');
    }
    busy = '';
    render();
  }

  const ACTS = {
    admin: (u) => ({ text: `Nommer ${label(u)} administrateur ? Il aura accès à tout Chantio sans abonnement.`, confirm: 'Nommer admin', run: () => act(u, { action: 'set_role', role: 'admin' }, 'Administrateur ajouté') }),
    owner: (u) => ({
      text: `Nommer ${label(u)} propriétaire ? Il aura les mêmes droits que vous : accès à cette page Gestion, nommer des administrateurs et des propriétaires, bloquer ou supprimer des comptes. Un propriétaire ne peut plus être modifié depuis le site (seulement depuis le tableau de bord Clerk). Tapez PROPRIETAIRE pour confirmer.`,
      confirm: 'Nommer propriétaire', danger: true, typed: 'PROPRIETAIRE', run: () => act(u, { action: 'set_role', role: 'owner' }, 'Propriétaire ajouté'),
    }),
    unadmin: (u) => ({ text: `Retirer le rôle d’administrateur à ${label(u)} ? Il aura besoin d’un abonnement pour utiliser Chantio.`, confirm: 'Retirer admin', danger: true, run: () => act(u, { action: 'set_role', role: 'none' }, 'Rôle d’administrateur retiré') }),
    ban: (u) => ({ text: `Bloquer ${label(u)} ? Il est déconnecté tout de suite et ne peut plus se connecter tant que vous ne le débloquez pas. Son abonnement Stripe, s’il en a un, continue : résiliez-le dans Stripe si besoin.`, confirm: 'Bloquer', danger: true, run: () => act(u, { action: 'ban' }, 'Compte bloqué') }),
    unban: (u) => ({ text: `Débloquer ${label(u)} ? Il pourra de nouveau se connecter.`, confirm: 'Débloquer', run: () => act(u, { action: 'unban' }, 'Compte débloqué') }),
    del: (u) => ({
      text: `Supprimer définitivement le compte de ${label(u)} ? Impossible à annuler.${['active', 'trialing', 'past_due'].includes(u.sub?.status) ? ' Attention : son abonnement Stripe n’est pas résilié automatiquement, faites-le dans Stripe.' : ''} Tapez SUPPRIMER pour confirmer.`,
      confirm: 'Supprimer le compte', danger: true, typed: 'SUPPRIMER', run: () => act(u, { action: 'delete' }, 'Compte supprimé'),
    }),
  };

  function exportCsv() {
    const cols = ['Nom', 'E-mail', 'Rôle', 'Statut', 'Formule', 'Périodicité', 'Fin de période', 'Inscrit le', 'Dernière connexion', 'Bloqué', 'Identifiant'];
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [cols.map(q).join(';')].concat(shown().map((u) => [
      u.name, u.email, u.role === 'owner' ? 'Propriétaire' : u.role === 'admin' ? 'Admin' : '',
      u.sub ? STATUS[u.sub.status]?.[0] || u.sub.status : 'Sans abonnement', u.sub ? PLAN[u.sub.plan] || u.sub.plan : '',
      u.sub?.cycle === 'an' ? 'Annuel' : u.sub?.cycle ? 'Mensuel' : '', u.sub?.periodEnd ? day(u.sub.periodEnd) : '',
      day(u.createdAt), u.lastSignInAt ? day(u.lastSignInAt) : '', u.banned ? 'Oui' : '', u.id,
    ].map(q).join(';')));
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `chantio-comptes-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function shown() {
    const f = FILTERS.find((x) => x[0] === filter)?.[2] || (() => true);
    const ql = query.trim().toLowerCase();
    return (users || []).filter((u) => f(u) && (!ql || `${u.name} ${u.email}`.toLowerCase().includes(ql))).sort(SORTS[sort][1]);
  }

  function avatar(u) {
    const initials = esc((label(u).match(/\b\w/g) || ['?']).slice(0, 2).join('').toUpperCase());
    return u.image ? `<img src="${esc(u.image)}" alt="" loading="lazy">` : `<span class="ad-av">${initials}</span>`;
  }

  function pills(u) {
    const st = u.sub && STATUS[u.sub.status];
    return (u.role === 'owner' ? '<span class="pill owner">Propriétaire</span>' : '') +
      (u.role === 'admin' ? '<span class="pill admin">Admin</span>' : '') +
      (u.banned ? '<span class="pill ban">Bloqué</span>' : '') +
      (st ? `<span class="pill ${st[1]}">${st[0]}</span><span class="pill">${esc(PLAN[u.sub.plan] || u.sub.plan || '')}${u.sub.cycle ? ` · ${u.sub.cycle === 'an' ? 'annuel' : 'mensuel'}` : ''}</span>` : u.role ? '' : '<span class="pill off">Sans abonnement</span>');
  }

  function row(u) {
    return `<button class="ad-row" data-open="${esc(u.id)}" aria-label="Ouvrir la fiche de ${esc(label(u))}">
      <div class="ad-who">${avatar(u)}<div><b>${esc(u.name || u.email)}</b><small>${esc(u.name ? u.email : '')}</small></div></div>
      <div class="ad-st">${pills(u)}</div>
      <div class="ad-meta">Inscrit le ${day(u.createdAt)}<br>Actif ${when(u.lastActiveAt || u.lastSignInAt)}</div>
      <span class="chev" aria-hidden="true">›</span>
    </button>`;
  }

  function detail(u, me) {
    const st = u.sub && STATUS[u.sub.status];
    const stripe = u.sub?.customer ? `https://dashboard.stripe.com/${u.sub.livemode ? '' : 'test/'}customers/${encodeURIComponent(u.sub.customer)}` : '';
    const locked = u.role === 'owner' || u.id === me;
    const b = busy === u.id ? 'disabled' : '';
    const actions = locked
      ? `<p class="ad-note">${u.id === me ? 'C’est votre compte de propriétaire' : 'C’est un compte propriétaire'} : il ne se modifie pas depuis cette page.</p>`
      : `<div class="ad-actions">
          ${u.role === 'admin' ? `<button class="danger" data-act="unadmin" ${b}>Retirer admin</button>` : `<button data-act="admin" ${b}>Nommer admin</button>`}
          <button data-act="owner" ${b}>Nommer propriétaire</button>
          ${u.banned ? `<button data-act="unban" ${b}>Débloquer</button>` : `<button class="danger" data-act="ban" ${b}>Bloquer</button>`}
          <button class="danger fill" data-act="del" ${b}>Supprimer le compte</button>
        </div>`;
    return `<button class="ad-back" data-back>‹ Tous les comptes</button>
      <div class="ad-card ad-detail">
        <div class="ad-who">${avatar(u)}<div><b>${esc(u.name || u.email)}</b><small>${esc(u.name ? u.email : '')}</small></div></div>
        <div style="margin-top:10px">${pills(u)}</div>
        <dl>
          <dt>E-mail</dt><dd>${u.email ? `<a href="mailto:${esc(u.email)}">${esc(u.email)}</a>` : '—'}</dd>
          <dt>Connexion avec</dt><dd>${esc([...(u.via || []), u.password ? 'E-mail et mot de passe' : ''].filter(Boolean).join(', ') || 'E-mail')}</dd>
          <dt>Inscrit le</dt><dd>${day(u.createdAt)}</dd>
          <dt>Dernière connexion</dt><dd>${u.lastSignInAt ? day(u.lastSignInAt) : 'jamais'}</dd>
          <dt>Dernière activité</dt><dd>${when(u.lastActiveAt)}</dd>
          <dt>Abonnement</dt><dd>${st ? `${st[0]} · ${esc(PLAN[u.sub.plan] || u.sub.plan || '')}${u.sub.cycle ? ` · ${u.sub.cycle === 'an' ? 'annuel' : 'mensuel'}` : ''}` : u.role ? 'Accès complet (rôle)' : 'Aucun'}</dd>
          ${st && u.sub.periodEnd ? `<dt>${u.sub.status === 'trialing' ? 'Fin de l’essai' : u.sub.cancelAtPeriodEnd ? 'Se termine le' : 'Renouvellement'}</dt><dd>${day(u.sub.periodEnd)}</dd>` : ''}
          ${stripe ? `<dt>Client Stripe</dt><dd><a href="${esc(stripe)}" target="_blank" rel="noopener">Ouvrir dans Stripe ↗</a></dd>` : ''}
          <dt>Identifiant</dt><dd><code>${esc(u.id)}</code></dd>
        </dl>
        ${actions}
        ${locked ? '' : '<p class="ad-note">Remboursements, changements de formule et résiliations se font dans Stripe.</p>'}
      </div>`;
  }

  function list(me) {
    const counts = Object.fromEntries(FILTERS.map(([k, , f]) => [k, (users || []).filter(f).length]));
    const n = (f) => (users || []).filter(f).length;
    const month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0);
    const stats = users
      ? `<div class="ad-stats">
          <div class="ad-stat"><span>Inscrits</span><b>${users.length}</b></div>
          <div class="ad-stat"><span>Nouveaux ce mois-ci</span><b>${n((u) => u.createdAt && new Date(u.createdAt) >= month)}</b></div>
          <div class="ad-stat"><span>Abonnés</span><b>${counts.active}</b></div>
          <div class="ad-stat"><span>En essai</span><b>${counts.trialing}</b></div>
          <div class="ad-stat"><span>Paiement en retard</span><b>${counts.late}</b></div>
          <div class="ad-stat"><span>Administrateurs</span><b>${counts.admins}</b></div>
        </div>`
      : '';
    const rows = shown();
    const body = error
      ? `<div class="ad-msg err">${esc(error)}</div>`
      : !users
        ? '<div class="ad-msg">Chargement des comptes…</div>'
        : rows.length
          ? rows.map((u) => row(u, me)).join('')
          : '<div class="ad-msg">Aucun compte ne correspond.</div>';
    return `<div class="ad-head"><div><h1>Gestion</h1><p class="ad-sub">Réservé au propriétaire : tous les comptes créés sur Chantio, leur abonnement et leurs droits.</p></div>
        <div class="btns"><button data-csv ${users?.length ? '' : 'disabled'}>Exporter (CSV)</button><button class="pri" data-reload ${loading ? 'disabled' : ''}>${loading ? 'Chargement…' : 'Actualiser'}</button></div></div>
      ${stats}
      <div class="ad-card">
        <div class="ad-tools">
          <div class="ad-search">${ICON_SEARCH}<input id="ad-q" type="search" placeholder="Rechercher un nom ou un e-mail" value="${esc(query)}" aria-label="Rechercher un compte"></div>
          <select id="ad-sort" aria-label="Trier">${Object.entries(SORTS).map(([k, [t]]) => `<option value="${k}" ${k === sort ? 'selected' : ''}>${t}</option>`).join('')}</select>
        </div>
        <div class="ad-chips" role="group" aria-label="Filtrer">${FILTERS.filter(([k]) => k === 'all' || counts[k] || k === filter).map(([k, t]) => `<button data-filter="${k}" aria-pressed="${k === filter}">${t}<small>${counts[k]}</small></button>`).join('')}</div>
        ${body}
      </div>
      <p class="ad-help">Touchez un compte pour voir sa fiche et le gérer. Un administrateur a accès à tout Chantio sans abonnement. Les paiements et remboursements se gèrent dans le tableau de bord Stripe.</p>`;
  }

  function modal() {
    if (!ask) return '';
    return `<div class="ad-modal" data-modal><div role="dialog" aria-modal="true" aria-labelledby="ad-ask">
      <h2 id="ad-ask">${esc(ask.confirm)}</h2><p>${esc(ask.text)}</p>
      ${ask.typed ? `<input id="ad-typed" autocomplete="off" placeholder="${esc(ask.typed)}" aria-label="Tapez ${esc(ask.typed)}">` : ''}
      <div class="btns"><button data-cancel>Annuler</button><button class="${ask.danger ? 'danger fill' : 'pri'}" data-ok ${ask.typed ? 'disabled' : ''}>${esc(ask.confirm)}</button></div>
    </div></div>`;
  }

  function render() {
    syncTab();
    const show = onPage() && isOwner();
    panel.hidden = !show;
    if (!show) return;
    place();
    const me = clerk.user.id;
    const u = openId && users?.find((x) => x.id === openId);
    if (openId && users && !u) openId = '';
    const focusId = document.activeElement?.id;
    const typed = document.getElementById('ad-typed')?.value || '';
    const scroll = panel.scrollTop;
    panel.innerHTML = `<div class="ad">${u ? detail(u, me) : list(me)}</div>${modal()}${toast ? `<div class="ad-toast" role="status">${esc(toast)}</div>` : ''}`;
    panel.scrollTop = scroll;
    if (ask?.typed) {
      const t = document.getElementById('ad-typed');
      t.value = typed;
      panel.querySelector('[data-ok]').disabled = typed.trim().toUpperCase() !== ask.typed;
    }
    if (focusId === 'ad-q' || focusId === 'ad-typed' || (ask && focusId !== 'ad-typed')) {
      const el = document.getElementById(ask?.typed ? 'ad-typed' : focusId === 'ad-q' ? 'ad-q' : '') || panel.querySelector('[data-ok]');
      if (el) {
        el.focus();
        if (el.setSelectionRange && el.value !== undefined) el.setSelectionRange(el.value.length, el.value.length);
      }
    }
  }

  panel.addEventListener('click', (e) => {
    if (e.target.matches('[data-modal]')) { ask = null; return render(); }
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-reload')) load();
    else if (b.hasAttribute('data-csv')) exportCsv();
    else if (b.dataset.filter) { filter = b.dataset.filter; render(); }
    else if (b.dataset.open) { openId = b.dataset.open; panel.scrollTop = 0; render(); }
    else if (b.hasAttribute('data-back')) { openId = ''; render(); }
    else if (b.hasAttribute('data-cancel')) { ask = null; render(); }
    else if (b.hasAttribute('data-ok')) { ask?.run(); }
    else if (b.dataset.act) {
      const u = users?.find((x) => x.id === openId);
      if (u && ACTS[b.dataset.act]) { ask = ACTS[b.dataset.act](u); render(); }
    }
  });
  panel.addEventListener('input', (e) => {
    if (e.target.id === 'ad-q') { query = e.target.value; render(); }
    else if (e.target.id === 'ad-typed' && ask?.typed) {
      panel.querySelector('[data-ok]').disabled = e.target.value.trim().toUpperCase() !== ask.typed;
    }
  });
  panel.addEventListener('change', (e) => {
    if (e.target.id === 'ad-sort') { sort = e.target.value; render(); }
  });
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || panel.hidden) return;
    if (ask) { ask = null; render(); }
    else if (openId) { openId = ''; render(); }
  });

  function route() {
    if (!onPage()) { openId = ''; ask = null; }
    if (onPage() && isOwner() && !users && !loading && !error) load();
    render();
  }
  addEventListener('hashchange', route);
  addEventListener('resize', () => { if (!panel.hidden) place(); });

  const start = () => {
    if (!window.chantioAuth) return setTimeout(start, 50);
    window.chantioAuth.ready().then((c) => {
      if (!c) return;
      clerk = c;
      clerk.addListener(route);
      route();
    }).catch(() => {});
  };
  start();
})();
