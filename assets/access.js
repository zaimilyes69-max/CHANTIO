/* Chantio — accès réservé aux abonnés
   Règle : il faut un compte. Chaque nouveau compte a un essai gratuit de TRIAL_DAYS jours ;
   ensuite, il faut un abonnement Stripe actif. L'état de l'abonnement est écrit dans le compte
   Clerk (public_metadata.chantio) par la fonction serveur /api/stripe-webhook.
   Les onglets « Abonnement » et « Mon compte » restent toujours ouverts.
   Si le service de connexion ne se charge pas (réseau, configuration), l'accès reste ouvert :
   on ne bloque jamais un artisan à cause d'une panne. */
(() => {
  const TRIAL_DAYS = 2; // essai gratuit géré par Stripe (carte demandée, 0 € aujourd'hui)
  const PORTAL = 'https://billing.stripe.com/p/login/eVqdRbddQ53p75qbzDeIw00'; // espace client Stripe de Jabir (mode réel) : carte, factures, résiliation
  const ACTIVE = ['active', 'trialing', 'past_due']; // past_due : Stripe réessaie le paiement, on laisse l'accès
  const PLAN = { solo: 'Solo', equipe: 'Équipe', pro: 'Entreprise' };
  const isOpenRoute = () => /^#(abonnement|compte)(\/|$)/.test(location.hash) || location.hash.startsWith('#/');

  let clerk = null;
  let lastReload = 0;
  let team = null; // réponse de /api/team-access : accès donné par l'équipe (abonnement du patron)
  let teamFor = '';

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const day = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

  function access() {
    if (!clerk) return { ok: true, unknown: true };
    const u = clerk.user;
    if (!u) return { ok: false, why: 'signedout' };
    // Administrateurs : accès complet sans abonnement. Le rôle se règle uniquement dans le tableau de bord
    // Clerk (Users → compte → Metadata → Public : {"role": "admin"}) : un client ne peut pas se le donner.
    // « owner » (propriétaire, Jabir) est au-dessus de « admin » : mêmes accès, rang le plus haut
    const role = u.publicMetadata && u.publicMetadata.role;
    if (role === 'owner' || role === 'admin') return { ok: true, admin: true, owner: role === 'owner' };
    const sub = u.publicMetadata && u.publicMetadata.chantio;
    if (sub && ACTIVE.includes(sub.status)) return { ok: true, sub };
    // Membre d'une équipe : l'abonnement du patron couvre son accès (vérifié côté serveur)
    if (team && team.team && team.ok) return { ok: true, team: team.team };
    if (team && team.team) return { ok: false, why: 'team_' + team.why, team: team.team, sub };
    // L'essai gratuit démarre sur Stripe (statut « trialing ») : sans abonnement, pas d'accès
    return { ok: false, why: sub ? 'ended' : 'nosub', sub };
  }

  /* ---------- Écran de blocage ---------- */
  const style = document.createElement('style');
  style.textContent = `
  #chantio-lock{position:fixed;inset:0;z-index:9;display:grid;place-items:center;padding:24px;
    padding-top:max(24px,env(safe-area-inset-top));padding-bottom:max(24px,env(safe-area-inset-bottom));
    background:linear-gradient(160deg,var(--navy-2,#132a55),var(--navy,#0b1730));overflow:auto}
  #chantio-lock[hidden]{display:none}
  .chantio-locked .fab,.chantio-locked .assistant{display:none!important}
  #chantio-lock .lk{max-width:440px;width:100%;background:#fff;border-radius:20px;padding:28px 24px;box-shadow:0 20px 60px #0006;text-align:center}
  #chantio-lock .lk-ic{width:52px;height:52px;margin:0 auto 14px;border-radius:16px;display:grid;place-items:center;background:var(--blue-wash,#eef3ff);color:var(--blue,#1f4fd1)}
  #chantio-lock h2{margin:0 0 8px;font-size:23px;line-height:1.2;color:var(--ink,#0e1726)}
  #chantio-lock p{margin:0 0 20px;color:var(--ink-2,#334155);font-size:15px;line-height:1.5}
  #chantio-lock .lk-btns{display:grid;gap:10px}
  #chantio-lock .lk-btns a{display:flex;align-items:center;justify-content:center;min-height:46px;border-radius:10px;font-weight:700;text-decoration:none;border:1px solid var(--line-2,#d5dbe5);color:var(--ink,#0e1726);background:#fff}
  #chantio-lock .lk-help{margin:16px 0 0;font-size:13px;color:var(--mute,#64748b)}
  #chantio-lock .lk-help a{color:var(--blue,#1f4fd1);font-weight:600}
  .chantio-help{margin:-6px 0 16px;font-size:13px;color:var(--mute,#64748b)}
  .chantio-help a{color:var(--blue,#1f4fd1);font-weight:600}
  #chantio-lock .lk-btns a.pri{background:var(--blue,#1f4fd1);border-color:var(--blue,#1f4fd1);color:#fff}
  .chantio-sub{margin:0 0 16px;padding:12px 14px;border-radius:12px;background:var(--blue-wash,#eef3ff);color:var(--ink,#0e1726);font-size:14px;line-height:1.45}
  .chantio-sub.warn{background:#fffaeb;color:#7a2e0e}
  .chantio-sub b{font-weight:750}
  .chantio-toast{position:fixed;left:50%;bottom:calc(90px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:70;
    max-width:calc(100vw - 32px);background:var(--navy,#0b1730);color:#fff;padding:12px 16px;border-radius:12px;font-size:14px;box-shadow:0 10px 30px #0005}`;
  document.head.append(style);

  const lock = document.createElement('div');
  lock.id = 'chantio-lock';
  lock.hidden = true;
  lock.setAttribute('role', 'dialog');
  lock.setAttribute('aria-modal', 'true');
  lock.setAttribute('aria-labelledby', 'chantio-lock-t');
  document.body.append(lock);

  const ICON = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

  function lockContent(a) {
    if (a.why === 'signedout') {
      return `<h2 id="chantio-lock-t">Créez votre compte Chantio</h2>
        <p>Essayez Chantio gratuitement pendant ${TRIAL_DAYS} jours : 0 € aujourd’hui, résiliable à tout moment. Sans résiliation, l’abonnement choisi démarre à la fin de l’essai.</p>
        <div class="lk-btns"><a class="pri" href="#compte/inscription">Créer mon compte</a><a href="#compte">J’ai déjà un compte</a><a href="#abonnement">Voir les formules</a></div>`;
    }
    if (a.why === 'nosub') {
      return `<h2 id="chantio-lock-t">Commencez votre essai gratuit</h2>
        <p>Choisissez une formule et profitez de ${TRIAL_DAYS} jours gratuits : 0 € aujourd’hui, résiliable à tout moment. Sans résiliation, le premier mois est prélevé à la fin de l’essai.</p>
        <div class="lk-btns"><a class="pri" href="#abonnement">Choisir ma formule</a><a href="#compte">Mon compte</a></div>`;
    }
    if (a.why === 'team_owner_sub') {
      return `<h2 id="chantio-lock-t">L’abonnement de votre équipe est inactif</h2>
        <p>Vous faites partie de l’équipe « ${esc(a.team.name)} ». Son abonnement n’est plus actif : demandez au patron de l’équipe de le réactiver.</p>
        <div class="lk-btns"><a class="pri" href="#compte">Mon équipe</a><a href="#abonnement">Voir les formules</a></div>`;
    }
    if (a.why === 'team_full' || a.why === 'team_plan') {
      return `<h2 id="chantio-lock-t">Pas de place dans l’équipe</h2>
        <p>L’équipe « ${esc(a.team.name)} » n’a plus de place disponible avec sa formule. Le patron peut passer à une formule supérieure ou libérer une place.</p>
        <div class="lk-btns"><a class="pri" href="#compte">Mon équipe</a><a href="#abonnement">Voir les formules</a></div>`;
    }
    return `<h2 id="chantio-lock-t">Votre abonnement est terminé</h2>
      <p>Réactivez votre abonnement pour retrouver vos chantiers, devis et factures.</p>
      <div class="lk-btns"><a class="pri" href="#abonnement">Choisir une formule</a><a href="#compte">Mon compte</a></div>`;
  }

  // L'écran de blocage laisse visibles l'en-tête et la barre d'onglets (en haut, ou en bas sur téléphone)
  function place() {
    const top = document.querySelector('.top');
    const tabs = document.querySelector('.tabs');
    const t = top ? Math.max(0, top.getBoundingClientRect().bottom) : 0;
    let b = 0;
    if (tabs && getComputedStyle(tabs).position === 'fixed') b = Math.max(0, innerHeight - tabs.getBoundingClientRect().top);
    lock.style.top = t + 'px';
    lock.style.bottom = b + 'px';
  }
  addEventListener('resize', () => { if (!lock.hidden) place(); });

  /* ---------- État de l'abonnement sur la page Abonnement ---------- */
  function statusLine(a) {
    if (a.unknown) return '';
    if (a.why === 'signedout') return `<div class="chantio-sub">Connectez-vous ou <a href="#compte/inscription">créez votre compte</a> avant de payer : l’abonnement sera rattaché à votre compte.</div>`;
    if (a.admin) return `<div class="chantio-sub"><b>${a.owner ? 'Propriétaire de Chantio' : 'Compte administrateur'}</b> : accès complet à Chantio, sans abonnement.${a.owner ? ' <a href="#gestion"><b>Ouvrir la page Gestion</b></a>' : ''}</div>`;
    if (a.team && a.ok) return `<div class="chantio-sub">Vous faites partie de l’équipe <b>${esc(a.team.name)}</b> : votre accès est compris dans l’abonnement du patron de l’équipe. <a href="#compte">Voir mon équipe</a></div>`;
    if (a.team) return `<div class="chantio-sub warn">Votre équipe <b>${esc(a.team.name)}</b> n’a pas d’accès actif pour vous. <a href="#compte">Voir mon équipe</a></div>`;
    const s = a.sub;
    if (s && ACTIVE.includes(s.status)) {
      const end = s.periodEnd ? day(s.periodEnd) : '';
      if (s.status === 'past_due') return `<div class="chantio-sub warn"><b>Paiement en attente</b> pour votre formule ${esc(PLAN[s.plan] || s.plan)}. Stripe va réessayer : vérifiez votre moyen de paiement.</div>`;
      const manage = PORTAL ? ` <a href="${PORTAL}" target="_blank" rel="noopener">Gérer ou résilier</a>` : '';
      if (s.status === 'trialing') {
        if (s.cancelAtPeriodEnd) return `<div class="chantio-sub">Essai gratuit <b>${esc(PLAN[s.plan] || s.plan)}</b> résilié : vous gardez l’accès${end ? ` jusqu’au ${end}` : ''}, rien ne sera prélevé.${manage}</div>`;
        return `<div class="chantio-sub">Essai gratuit en cours, formule <b>${esc(PLAN[s.plan] || s.plan)}</b>.${end ? ` Premier prélèvement le <b>${end}</b> si vous ne résiliez pas avant.` : ''}${manage}</div>`;
      }
      return `<div class="chantio-sub">Votre formule : <b>${esc(PLAN[s.plan] || s.plan)}</b> (${s.cycle === 'an' ? 'annuelle' : 'mensuelle'}), active.${end ? ` ${s.cancelAtPeriodEnd ? 'Se termine' : 'Prochain renouvellement'} le ${end}.` : ''}${manage}</div>`;
    }
    if (a.why === 'nosub') return `<div class="chantio-sub"><b>Essai gratuit de ${TRIAL_DAYS} jours</b> : choisissez une formule ci-dessous. 0 € aujourd’hui, résiliable à tout moment.</div>`;
    return `<div class="chantio-sub warn"><b>Abonnement terminé.</b> Choisissez une formule pour retrouver l’accès.</div>`;
  }

  // Adresse de support (redirigée vers les boîtes des fondateurs)
  const SUPPORT = 'contact@chantio.xyz';
  
  const LEGAL = '<a href="/cgv" target="_blank" rel="noopener">CGV</a> · <a href="/confidentialite" target="_blank" rel="noopener">Confidentialité</a> · <a href="/mentions-legales" target="_blank" rel="noopener">Mentions légales</a>';
  const HELP_LOCK = `<p class="lk-help">Une question ? <a href="mailto:${SUPPORT}">${SUPPORT}</a><br>${LEGAL}</p>`;
  const HELP_LINE = `<p class="chantio-help">Une question sur votre abonnement ? Écrivez-nous à <a href="mailto:${SUPPORT}">${SUPPORT}</a>. ${LEGAL}</p>`;

  function apply() {
    const a = access();
    const locked = !a.ok && !isOpenRoute();
    if (locked) {
      const html = `<div class="lk"><div class="lk-ic">${ICON}</div>${lockContent(a)}${HELP_LOCK}</div>`;
      if (lock.dataset.html !== html) {
        lock.innerHTML = html;
        lock.dataset.html = html;
      }
    }
    lock.hidden = !locked;
    if (locked) place();
    document.documentElement.style.overflow = locked ? 'hidden' : '';
    document.documentElement.classList.toggle('chantio-locked', locked); // l'assistant IA est réservé aux comptes actifs

    const head = document.querySelector('.bill-head');
    if (head) {
      const html = statusLine(a) + HELP_LINE;
      let box = document.getElementById('chantio-sub');
      if (!html) box?.remove();
      else {
        if (!box) {
          box = document.createElement('div');
          box.id = 'chantio-sub';
          head.before(box);
        }
        if (box.dataset.html !== html) {
          box.innerHTML = html;
          box.dataset.html = html;
        }
      }
    }
  }

  // Après un paiement, le webhook met à jour le compte : on relit le compte au retour sur la page
  function refresh() {
    if (!clerk?.user || Date.now() - lastReload < 8000) return;
    lastReload = Date.now();
    clerk.user.reload().then(apply, () => {});
    loadTeam(true);
  }

  // Accès par l'équipe : demandé au serveur (abonnement du patron + places de sa formule)
  async function loadTeam(force) {
    const id = clerk?.user?.id || '';
    if (!id) { team = null; teamFor = ''; return apply(); }
    if (!force && teamFor === id) return;
    teamFor = id;
    try {
      const token = await clerk.session.getToken();
      const r = await fetch('/api/team-access', { headers: { Authorization: `Bearer ${token}` } });
      if (r.ok) team = await r.json();
    } catch {}
    apply();
  }
  addEventListener('chantio-sync', () => loadTeam(true));

  // L'assistant IA vérifie le compte côté serveur : on joint le jeton de session Clerk à ses appels
  const origFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    try {
      const url = typeof input === 'string' ? input : input && input.url;
      if (url && new URL(url, location.href).pathname === '/api/assistant' && clerk && clerk.session) {
        const token = await clerk.session.getToken();
        if (token) {
          const headers = new Headers((init && init.headers) || (typeof input !== 'string' && input.headers) || {});
          headers.set('Authorization', `Bearer ${token}`);
          init = { ...(init || {}), headers };
        }
      }
    } catch {}
    return origFetch(input, init);
  };

  // Payer sans être connecté rendrait l'abonnement impossible à rattacher : on demande d'abord un compte
  document.addEventListener(
    'click',
    (e) => {
      const pay = e.target.closest && e.target.closest('a.bill-pay');
      if (!pay || !clerk || clerk.user) return;
      e.preventDefault();
      document.querySelector('.bill-ov [data-close]')?.click();
      location.hash = '#compte/inscription';
      const t = document.createElement('div');
      t.className = 'chantio-toast';
      t.textContent = 'Créez votre compte (ou connectez-vous) avant de choisir votre formule.';
      document.body.append(t);
      setTimeout(() => t.remove(), 5000);
    },
    true
  );

  addEventListener('hashchange', () => {
    apply();
    if (/^#abonnement/.test(location.hash)) refresh();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
  const root = document.getElementById('root');
  if (root) new MutationObserver(() => apply()).observe(root, { childList: true, subtree: true });

  // Le module de connexion (auth.js) charge Clerk et le partage ici
  const start = () => {
    if (!window.chantioAuth) return setTimeout(start, 50);
    window.chantioAuth
      .ready()
      .then((c) => {
        if (!c) return; // pas de clé Clerk configurée : accès ouvert
        clerk = c;
        clerk.addListener(() => { apply(); loadTeam(); });
        apply();
        loadTeam();
      })
      .catch(() => {}); // panne du service de connexion : accès ouvert
  };
  apply();
  start();
})();
