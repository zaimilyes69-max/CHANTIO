/* Chantio — onglet « Mon compte » : connexion et création de compte
   Les comptes sont gérés par Clerk (service d'authentification) : mots de passe, e-mails de
   vérification et sécurité sont chez Clerk, jamais dans Chantio.
   Configuration : window.CHANTIO_CONFIG = { clerkPublishableKey: "pk_test_…" } dans index.html.
   La clé publiable (pk_…) n'est pas secrète. */
(()=>{
  const root=document.getElementById('root');if(!root)return;
  let KEY=(window.CHANTIO_CONFIG||{}).clerkPublishableKey||'';
  let clerk=null,loading=null,failed=false,keyChecked=!!KEY;
  // Sur Vercel, la clé peut venir des variables d'environnement via /api/config
  const keyReady=KEY?Promise.resolve():fetch('/api/config').then(r=>r.ok?r.json():{}).then(j=>{KEY=j.clerkPublishableKey||''}).catch(()=>{}).finally(()=>{keyChecked=true});

  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const ico=(d,sz=20)=>`<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const HOME=location.origin+location.pathname;
  const isClerkRoute=()=>location.hash.startsWith('#/');
  const MKEY='chantio-auth-mode';
  const mode=()=>{
    if(isClerkRoute()){try{return sessionStorage.getItem(MKEY)||'signup'}catch{return 'signup'}}
    const m=/^#compte\/inscription/.test(location.hash)?'signup':'signin';
    try{sessionStorage.setItem(MKEY,m)}catch{}
    return m;
  };

  function fapi(){
    try{const b=KEY.split('_')[2];return atob(b).replace(/\$$/,'')}catch{return ''}
  }
  function load(){
    if(loading)return loading;
    loading=new Promise((resolve,reject)=>{
      const host=fapi();if(!host)return reject(new Error('clé'));
      const add=(src,attrs)=>new Promise((ok,ko)=>{const s=document.createElement('script');s.src=src;s.async=true;s.crossOrigin='anonymous';if(attrs)Object.assign(s.dataset,attrs);s.onload=ok;s.onerror=()=>ko(new Error('script'));document.head.append(s)});
      // Clerk v6 : le moteur (clerk-js) et l'interface (ui) sont deux scripts séparés
      Promise.all([
        add(`https://${host}/npm/@clerk/ui@1/dist/ui.browser.js`),
        add(`https://${host}/npm/@clerk/clerk-js@6/dist/clerk.browser.js`,{clerkPublishableKey:KEY})
      ]).then(async()=>{
        let localization;
        try{localization=(await import('https://esm.sh/@clerk/localizations@4')).frFR}catch{}
        await window.Clerk.load({localization,ui:{ClerkUI:window.__internal_ClerkUICtor},
          signInUrl:HOME+'#compte',signUpUrl:HOME+'#compte/inscription',
          signInFallbackRedirectUrl:HOME+'#compte',signUpFallbackRedirectUrl:HOME+'#compte',
          appearance:{variables:{colorPrimary:'#1f4fd1',borderRadius:'10px',fontFamily:'Archivo, system-ui, sans-serif'}}});
        clerk=window.Clerk;let uid=clerk.user?.id||'';clerk.addListener(()=>{const n=clerk.user?.id||'';if(n!==uid){uid=n;render()}});resolve(clerk);
      }).catch(reject);
    }).catch(e=>{failed=true;throw e});
    return loading;
  }

  // Partagé avec assets/access.js (accès réservé aux abonnés) : un seul chargement de Clerk pour tout le site
  window.chantioAuth={ready:()=>keyReady.then(()=>KEY?load():null)};

  const shell=(inner)=>`<div class="page-head"><div><h1>Mon compte</h1><p class="lede">Connectez-vous ou créez votre compte Chantio.</p></div></div>${inner}`;

  function benefits(){
    return `<ul class="auth-perks">
      <li>${ico('<path d="M4 15a4 4 0 0 0 4 4h9a5 5 0 1 0-1.9-9.6A6 6 0 0 0 4 12z"/>')}<span><b>Vos données en sécurité</b><small>Retrouvez vos chantiers sur ordinateur et téléphone.</small></span></li>
      <li>${ico('<path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/>')}<span><b>Votre abonnement</b><small>Gérez votre formule depuis votre compte.</small></span></li>
      <li>${ico('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>')}<span><b>Connexion sécurisée</b><small>Mot de passe chiffré, vérification par e-mail.</small></span></li>
    </ul>`;
  }

  function render(){
    const el=document.getElementById('auth');if(!el)return;
    if(!keyChecked){el.innerHTML=shell('<section class="box auth-box"><p class="auth-wait">Chargement…</p></section>');keyReady.then(render);return}
    if(!KEY){
      el.innerHTML=shell(`<section class="box auth-box"><div class="auth-grid">
        <div class="auth-off">${ico('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',28)}
          <h2>La création de compte arrive bientôt</h2>
          <p>Vous pourrez bientôt créer votre compte Chantio pour retrouver vos données sur tous vos appareils. En attendant, tout reste enregistré sur cet appareil.</p>
          <div class="auth-tabs" aria-hidden="true"><span class="on">Se connecter</span><span>Créer un compte</span></div>
        </div>${benefits()}</div></section>`);
      return;
    }
    if(!clerk){
      el.innerHTML=shell(`<section class="box auth-box"><div class="auth-grid"><div class="auth-mount">${failed?`<div class="auth-off"><h2>Connexion indisponible</h2><p>Le service de connexion n’a pas pu se charger. Vérifiez votre connexion internet, puis rechargez la page.</p><button type="button" class="btn" data-auth-retry>Réessayer</button></div>`:'<p class="auth-wait">Chargement de la connexion…</p>'}</div>${benefits()}</div></section>`);
      if(!failed)load().then(render,render);
      return;
    }
    const u=clerk.user;
    if(u){
      const name=[u.firstName,u.lastName].filter(Boolean).join(' ')||u.username||'Mon compte';
      const mail=u.primaryEmailAddress?.emailAddress||'';
      el.innerHTML=shell(`<section class="box auth-box"><div class="auth-me">
        <img src="${esc(u.imageUrl)}" alt="" width="64" height="64">
        <div><h2>${esc(name)}</h2><p class="small">${esc(mail)}</p><p class="small">Compte créé le ${u.createdAt?new Date(u.createdAt).toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'}):'—'}</p></div>
        <div class="auth-actions"><button type="button" class="btn" data-auth-profile>Gérer mon compte</button><a class="btn" href="#abonnement">Mon abonnement</a><button type="button" class="btn danger" data-auth-out>Se déconnecter</button></div>
      </div></section>`);
      return;
    }
    const m=mode();
    el.innerHTML=shell(`<section class="box auth-box"><div class="auth-grid">
      <div><div class="auth-tabs" role="tablist" aria-label="Connexion ou inscription">
        <a role="tab" href="#compte" aria-selected="${m==='signin'}" class="${m==='signin'?'on':''}">Se connecter</a>
        <a role="tab" href="#compte/inscription" aria-selected="${m==='signup'}" class="${m==='signup'?'on':''}">Créer un compte</a></div>
        <div class="auth-mount" id="auth-mount"></div></div>${benefits()}</div></section>`);
    const box=document.getElementById('auth-mount');
    // routing « hash » : toutes les étapes (retour Google, vérifications) restent sur Chantio
    const opts={routing:'hash',signInUrl:HOME+'#compte',signUpUrl:HOME+'#compte/inscription',forceRedirectUrl:HOME+'#compte',fallbackRedirectUrl:HOME+'#compte'};
    if(m==='signup')clerk.mountSignUp(box,opts);else clerk.mountSignIn(box,opts);
  }

  document.addEventListener('click',e=>{
    if(e.target.closest('[data-auth-out]'))clerk?.signOut().then(render);
    if(e.target.closest('[data-auth-profile]'))clerk?.openUserProfile();
    if(e.target.closest('[data-auth-retry]')){failed=false;loading=null;render()}
  });
  let last='';
  // Les étapes internes de Clerk (#/…) ne doivent pas recréer le formulaire
  const sigOf=()=>isClerkRoute()?'#clerk:'+mode():location.hash;
  const check=()=>{const el=document.getElementById('auth');const sig=el?sigOf()+(el.childElementCount?'1':'0'):'';if(el&&(sig!==last||!el.childElementCount)){last=sig;render()}};
  new MutationObserver(check).observe(root,{childList:true,subtree:true});
  addEventListener('hashchange',check);
  check();
})();
