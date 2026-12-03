/* Chantio — page « Gestion », visible seulement par le propriétaire (rôle Clerk « owner »)
   Adresse : #gestion. Chiffres clés, liste des inscrits avec leur abonnement, nommer ou retirer
   un administrateur. Toutes les vérifications se refont côté serveur (/api/admin). */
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
    self: 'Vous ne pouvez pas changer votre propre rôle.',
    owner: 'Le rôle du propriétaire ne se modifie pas ici.',
  };

  let clerk = null;
  let users = null;
  let error = '';
  let loading = false;
  let query = '';
  let busy = '';

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const day = (iso) => (iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
  const isOwner = () => clerk?.user?.publicMetadata?.role === 'owner';
  const onPage = () => /^#gestion(\/|$)/.test(location.hash);

  const style = document.createElement('style');
  style.textContent = `
  #chantio-admin{position:fixed;left:0;right:0;z-index:9;overflow:auto;background:var(--panel,#eef2f8);
    padding:24px max(3vw,16px) calc(40px + env(safe-area-inset-bottom))}
  #chantio-admin[hidden]{display:none}
  #chantio-admin .ad{max-width:1100px;margin:0 auto}
  #chantio-admin h1{margin:0;font-size:30px;line-height:1.15;color:var(--ink,#0e1726)}
  #chantio-admin .ad-sub{margin:6px 0 20px;color:var(--mute,#64748b);font-size:15px}
  #chantio-admin .ad-head{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;justify-content:space-between;margin-bottom:4px}
  #chantio-admin .ad-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:18px}
  #chantio-admin .ad-stat{background:#fff;border-radius:14px;padding:14px 16px;box-shadow:0 2px 8px #0f172a12}
  #chantio-admin .ad-stat span{display:block;font-size:13px;color:var(--mute,#64748b);font-weight:600}
  #chantio-admin .ad-stat b{display:block;font-size:26px;margin-top:2px;color:var(--ink,#0e1726);font-variant-numeric:tabular-nums}
  #chantio-admin .ad-card{background:#fff;border-radius:16px;box-shadow:0 2px 8px #0f172a12;overflow:hidden}
  #chantio-admin .ad-tools{display:flex;gap:10px;padding:14px;border-bottom:1px solid var(--line,#e2e8f0);flex-wrap:wrap}
  #chantio-admin input{flex:1;min-width:200px;min-height:42px;border:1px solid var(--line-2,#d5dbe5);border-radius:10px;padding:0 12px 0 38px;font:inherit;font-size:16px}
  #chantio-admin button{min-height:40px;border-radius:10px;border:1px solid var(--line-2,#d5dbe5);background:#fff;font:inherit;font-weight:700;padding:0 14px;cursor:pointer;color:var(--ink,#0e1726)}
  #chantio-admin button.pri{background:var(--blue,#1f4fd1);border-color:var(--blue,#1f4fd1);color:#fff}
  #chantio-admin button.danger{color:#b42318;border-color:#fecdca}
  #chantio-admin button:disabled{opacity:.5;cursor:default}
  #chantio-admin .ad-row{display:grid;grid-template-columns:minmax(0,2.2fr) minmax(0,1fr) minmax(0,1.3fr) auto;gap:12px;align-items:center;padding:12px 14px;border-bottom:1px solid var(--line,#e2e8f0)}
  #chantio-admin .ad-row:last-child{border-bottom:0}
  #chantio-admin .ad-who{display:flex;gap:10px;align-items:center;min-width:0}
  #chantio-admin .ad-who img,#chantio-admin .ad-av{width:36px;height:36px;border-radius:50%;flex:none;background:var(--blue-wash,#eef3ff);display:grid;place-items:center;font-weight:700;color:var(--blue,#1f4fd1);object-fit:cover}
  #chantio-admin .ad-who div{min-width:0}
  #chantio-admin .ad-who b,#chantio-admin .ad-who small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #chantio-admin .ad-who small,#chantio-admin .ad-meta{color:var(--mute,#64748b);font-size:13px}
  #chantio-admin .pill{display:inline-block;padding:3px 9px;border-radius:999px;font-size:12px;font-weight:700;background:#f1f5f9;color:#334155;margin:2px 4px 2px 0}
  #chantio-admin .pill.owner{background:#0b1730;color:#fff}
  #chantio-admin .pill.admin{background:#eef3ff;color:#173ea6}
  #chantio-admin .pill.ok{background:#ecfdf3;color:#067647}
  #chantio-admin .pill.trial{background:#eef3ff;color:#173ea6}
  #chantio-admin .pill.warn{background:#fffaeb;color:#b54708}
  #chantio-admin .pill.off{background:#f1f5f9;color:#64748b}
  #chantio-admin .ad-msg{padding:18px;color:var(--ink-2,#334155)}
  #chantio-admin .ad-msg.err{color:#b42318}
  #chantio-admin .ad-help{margin-top:14px;font-size:13px;color:var(--mute,#64748b)}
  @media (width<=760px){
    #chantio-admin .ad-row{grid-template-columns:1fr auto;grid-template-areas:"who act" "status status" "meta meta"}
    #chantio-admin .ad-who{grid-area:who}#chantio-admin .ad-st{grid-area:status}#chantio-admin .ad-meta{grid-area:meta}#chantio-admin .ad-act{grid-area:act}
    #chantio-admin h1{font-size:26px}
  }`;
  document.head.append(style);

  const panel = document.createElement('div');
  panel.id = 'chantio-admin';
  panel.hidden = true;
  document.body.append(panel);

  function place() {
    const top = document.querySelector('.top');
    const tabs = document.querySelector('.tabs');
    panel.style.top = (top ? Math.max(0, top.getBoundingClientRect().bottom) : 0) + 'px';
    panel.style.bottom = (tabs && getComputedStyle(tabs).position === 'fixed' ? Math.max(0, innerHeight - tabs.getBoundingClientRect().top) : 0) + 'px';
  }

  async function api(method, body) {
    const token = await clerk.session.getToken();
    const r = await fetch('/api/admin', {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'upstream');
    return j;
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

  async function setRole(id, role, label) {
    const msg = role === 'admin' ? `Nommer ${label} administrateur ? Il aura accès à tout Chantio sans abonnement.` : `Retirer le rôle d’administrateur à ${label} ?`;
    if (!confirm(msg)) return;
    busy = id;
    render();
    try {
      const { user } = await api('POST', { action: 'set_role', userId: id, role });
      users = users.map((u) => (u.id === id ? user : u));
    } catch (e) {
      alert(ERRORS[e.message] || 'La modification n’a pas pu être enregistrée.');
    }
    busy = '';
    render();
  }

  function row(u, me) {
    const label = u.name || u.email || u.id;
    const st = u.sub && STATUS[u.sub.status];
    const roles = (u.role === 'owner' ? '<span class="pill owner">Propriétaire</span>' : '') + (u.role === 'admin' ? '<span class="pill admin">Admin</span>' : '');
    const subTxt = st
      ? `<span class="pill ${st[1]}">${st[0]}</span><span class="pill">${esc(PLAN[u.sub.plan] || u.sub.plan || '')}${u.sub.cycle ? ` · ${u.sub.cycle === 'an' ? 'annuel' : 'mensuel'}` : ''}</span>`
      : u.role
        ? ''
        : '<span class="pill off">Sans abonnement</span>';
    let act = '';
    if (u.role !== 'owner' && u.id !== me) {
      act = u.role === 'admin'
        ? `<button class="danger" data-role="none" data-id="${esc(u.id)}" data-label="${esc(label)}" ${busy ? 'disabled' : ''}>Retirer admin</button>`
        : `<button data-role="admin" data-id="${esc(u.id)}" data-label="${esc(label)}" ${busy ? 'disabled' : ''}>Nommer admin</button>`;
    }
    const initials = esc((label.match(/\b\w/g) || ['?']).slice(0, 2).join('').toUpperCase());
    return `<div class="ad-row">
      <div class="ad-who">${u.image ? `<img src="${esc(u.image)}" alt="" loading="lazy">` : `<span class="ad-av">${initials}</span>`}<div><b>${esc(u.name || u.email)}</b><small>${esc(u.name ? u.email : '')}</small></div></div>
      <div class="ad-st">${roles}${subTxt}</div>
      <div class="ad-meta">Inscrit le ${day(u.createdAt)}${u.sub?.periodEnd && st ? `<br>${u.sub.status === 'trialing' ? 'Fin d’essai' : u.sub.cancelAtPeriodEnd ? 'Se termine' : 'Renouvellement'} : ${day(u.sub.periodEnd)}` : ''}</div>
      <div class="ad-act">${busy === u.id ? '…' : act}</div>
    </div>`;
  }

  function render() {
    const show = onPage() && isOwner();
    panel.hidden = !show;
    if (!show) return;
    place();
    const me = clerk.user.id;
    const list = (users || []).filter((u) => !query || `${u.name} ${u.email}`.toLowerCase().includes(query.toLowerCase()));
    const count = (f) => (users || []).filter(f).length;
    const stats = users
      ? `<div class="ad-stats">
          <div class="ad-stat"><span>Inscrits</span><b>${users.length}</b></div>
          <div class="ad-stat"><span>Abonnés</span><b>${count((u) => u.sub?.status === 'active')}</b></div>
          <div class="ad-stat"><span>En essai</span><b>${count((u) => u.sub?.status === 'trialing')}</b></div>
          <div class="ad-stat"><span>Paiement en retard</span><b>${count((u) => ['past_due', 'unpaid'].includes(u.sub?.status))}</b></div>
          <div class="ad-stat"><span>Administrateurs</span><b>${count((u) => u.role)}</b></div>
        </div>`
      : '';
    const body = error
      ? `<div class="ad-msg err">${esc(error)}</div>`
      : !users
        ? '<div class="ad-msg">Chargement des comptes…</div>'
        : list.length
          ? list.map((u) => row(u, me)).join('')
          : '<div class="ad-msg">Aucun compte ne correspond.</div>';
    const focused = document.activeElement && document.activeElement.id === 'ad-q';
    panel.innerHTML = `<div class="ad">
      <div class="ad-head"><div><h1>Gestion</h1><p class="ad-sub">Réservé au propriétaire : les comptes inscrits, leur abonnement et les administrateurs.</p></div>
        <button class="pri" data-reload ${loading ? 'disabled' : ''}>${loading ? 'Chargement…' : 'Actualiser'}</button></div>
      ${stats}
      <div class="ad-card"><div class="ad-tools"><input id="ad-q" type="search" placeholder="Rechercher un nom ou un e-mail" value="${esc(query)}" aria-label="Rechercher un compte"></div>${body}</div>
      <p class="ad-help">Un administrateur a accès à tout Chantio sans abonnement. La personne doit d’abord créer son compte sur le site. Les paiements et remboursements se gèrent dans le tableau de bord Stripe.</p>
    </div>`;
    if (focused) {
      const q = document.getElementById('ad-q');
      q.focus();
      q.setSelectionRange(q.value.length, q.value.length);
    }
  }

  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-reload')) load();
    else if (b.dataset.role) setRole(b.dataset.id, b.dataset.role, b.dataset.label);
  });
  panel.addEventListener('input', (e) => {
    if (e.target.id === 'ad-q') {
      query = e.target.value;
      render();
    }
  });

  function route() {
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
