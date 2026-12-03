/* Chantio — paiement en ligne des factures (Stripe Connect)
   - L'artisan relie une fois son compte Stripe (inscription sur une page Stripe).
   - Sur chaque facture : « Créer le lien de paiement » → lien à envoyer au client.
   - Le client paie par carte, Apple Pay / Google Pay ou SEPA sur une page Stripe.
   - L'argent arrive directement sur le compte Stripe de l'artisan.
   La clé secrète Stripe reste sur Vercel (STRIPE_SECRET_KEY) ; ce fichier n'en contient aucune.
   Données gardées dans ce navigateur : localStorage « chantio-pay ». */
(()=>{
  const root=document.getElementById('root');if(!root)return;
  const KEY='chantio-pay',APP='chantio-v1',EINV='chantio-einv';

  const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k)||'null')||d}catch{return d}};
  const st=()=>{const s=load(KEY,{});s.links=s.links||{};return s};
  const save=s=>{try{localStorage.setItem(KEY,JSON.stringify(s))}catch{}};
  const app=()=>load(APP,{clients:[],docs:[]});
  const num=v=>{const n=parseFloat(String(v??'').replace(',','.'));return isFinite(n)?n:0};
  const ttcCents=d=>{let c=0;for(const l of d.lines||[]){c+=num(l.qty)*num(l.pu)*(1+num(l.tva)/100)}return Math.round(c*100)};
  const eur=c=>((+c||0)/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'});
  const fd=iso=>iso?new Date(iso).toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'}):'';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const ico=(d,sz=18)=>`<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I={card:'<rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M2 10h20M6 15h4"/>',link:'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',copy:'<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',ext:'<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',ref:'<path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/>',ok:'<path d="m5 12 4.5 4.5L19 7"/>'};

  /* ---------- appels serveur ---------- */
  async function api(path,opt){
    const r=await fetch(path,opt?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(opt)}:{});
    const j=await r.json().catch(()=>({}));
    if(!r.ok)throw Object.assign(new Error(j.message||j.error||'erreur'),{code:j.error,status:r.status});
    return j;
  }
  let conf=null;   // { enabled, mode }
  const confReady=api('/api/stripe-connect').then(j=>{conf=j}).catch(()=>{conf={enabled:false}}).finally(()=>refresh(true));

  /* ---------- état du compte Stripe de l'artisan ---------- */
  let acctChecking=false;
  async function checkAccount(){
    const s=st();if(!s.account||acctChecking)return;
    acctChecking=true;
    try{const a=await api('/api/stripe-connect?account='+encodeURIComponent(s.account));const n=st();n.ready=a.ready;n.submitted=a.submitted;n.name=a.name;n.checked=Date.now();save(n)}
    catch(e){if(e.status===400){const n=st();n.error='Compte Stripe introuvable. Vérifiez l’identifiant ou reliez un nouveau compte.';save(n)}}
    finally{acctChecking=false;refresh(true)}
  }

  /* ---------- statut d'un lien de paiement ---------- */
  const checking=new Set(),checkedOnce=new Set();
  async function checkLink(docId){
    const s=st(),L=s.links[docId];if(!s.account||!L||L.paid||checking.has(docId))return;
    checking.add(docId);refresh(true);
    try{
      const r=await api(`/api/stripe-invoice?account=${encodeURIComponent(s.account)}&link=${encodeURIComponent(L.id)}`);
      const n=st(),l=n.links[docId];if(l){l.paid=!!r.paid;l.pending=!!r.pending;l.paidAt=r.paidAt||null;l.checked=Date.now();save(n)}
      if(r.paid)markEncaissee(docId);
    }catch{}
    finally{checking.delete(docId);refresh(true)}
  }
  // Statut « Encaissée » de la fiche facture électronique
  function markEncaissee(docId){
    const E=load(EINV,{});E.docs=E.docs||{};
    if(E.docs[docId]?.statut==='encaissee')return;
    E.docs[docId]={...(E.docs[docId]||{}),statut:'encaissee'};
    try{localStorage.setItem(EINV,JSON.stringify(E))}catch{}
  }

  /* ---------- affichage ---------- */
  let flash={};   // messages temporaires par facture
  function card(docId){
    const A=app(),d=(A.docs||[]).find(x=>x.id===docId);
    if(!d||d.type!=='facture'||d.avoir)return '';
    const cl=(A.clients||[]).find(c=>c.id===d.clientId)||{};
    const s=st(),L=s.links[docId],amount=ttcCents(d),msg=flash[docId];
    const head=(tag)=>`<div class="pay-head"><div><h2 class="cap">Paiement en ligne</h2>
      <p class="small">Le client paie la facture par carte, Apple Pay, Google Pay ou prélèvement SEPA. L’argent arrive directement sur votre compte Stripe.</p></div>${tag||''}</div>`;
    const note=msg?`<p class="pay-msg ${msg.bad?'bad':''}" role="status">${esc(msg.text)}</p>`:'';

    if(!conf)return `<section class="box pay-card">${head()}<p class="small">Chargement…</p></section>`;
    if(!conf.enabled)return `<section class="box pay-card">${head('<span class="tag mute">Bientôt</span>')}
      <p class="small">Le paiement en ligne n’est pas encore activé sur ce site.</p></section>`;
    const test=conf.mode==='test'?'<span class="tag wait" title="Aucun vrai paiement : utilisez la carte 4242 4242 4242 4242">Mode test</span>':'';

    if(!s.account)return `<section class="box pay-card">${head(test)}
      <ol class="pay-steps"><li>Reliez votre compte Stripe (une seule fois, environ 5 minutes : identité, SIRET, IBAN).</li><li>Créez le lien de paiement de la facture.</li><li>Envoyez-le à votre client.</li></ol>
      <div class="pay-act"><button type="button" class="btn pri" data-pay="connect">${ico(I.card)}Relier mon compte Stripe</button></div>
      <details class="pay-more"><summary class="small">Déjà relié sur un autre appareil ?</summary>
        <label class="field">Identifiant du compte Stripe<input data-pay-acct placeholder="acct_…" autocomplete="off" spellcheck="false"></label>
        <button type="button" class="btn sm" data-pay="use">Utiliser ce compte</button></details>${note}</section>`;

    if(!s.ready)return `<section class="box pay-card">${head(`${test}<span class="tag wait">Inscription à terminer</span>`)}
      <p class="small">${s.error?esc(s.error):s.submitted?'Stripe vérifie vos informations. Cela prend en général quelques minutes.':'Terminez votre inscription sur Stripe pour pouvoir encaisser.'}</p>
      <div class="pay-act"><button type="button" class="btn pri" data-pay="onboard">${ico(I.ext)}Continuer l’inscription Stripe</button>
      <button type="button" class="btn" data-pay="recheck">${ico(I.ref)}Actualiser</button>
      <button type="button" class="btn ghost sm" data-pay="forget">Changer de compte</button></div>${note}</section>`;

    if(d.status==='payée'&&!L)return `<section class="box pay-card">${head('<span class="tag ok">Payée</span>')}<p class="small">Cette facture est déjà marquée payée.</p></section>`;
    if(amount<50)return `<section class="box pay-card">${head(test)}<p class="small">Ajoutez des lignes à la facture pour créer un lien de paiement (minimum 0,50 €).</p></section>`;

    if(!L)return `<section class="box pay-card">${head(test)}
      <div class="pay-sum"><span>Montant à payer</span><b class="num">${eur(amount)} TTC</b></div>
      <div class="pay-act"><button type="button" class="btn pri" data-pay="create">${ico(I.link)}Créer le lien de paiement</button></div>${note}</section>`;

    const changed=!L.paid&&L.amount!==amount;
    const tag=L.paid?'<span class="tag ok">Payée en ligne</span>':L.pending?'<span class="tag wait">Paiement en cours</span>':'<span class="tag mute">En attente du client</span>';
    const subject=`Facture ${d.num||''} — paiement en ligne`;
    const body=`Bonjour${cl.name?' '+cl.name:''},\n\nVous pouvez régler la facture ${d.num||''} d’un montant de ${eur(L.amount)} TTC en ligne, de façon sécurisée :\n${L.url}\n\nMerci et bonne journée.`;
    const mailto=`mailto:${encodeURIComponent(cl.email||'')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    return `<section class="box pay-card">${head(test+tag)}
      <div class="pay-sum"><span>Montant du lien</span><b class="num">${eur(L.amount)} TTC</b></div>
      ${L.paid?`<p class="pay-paid">${ico(I.ok)}<span>Payée en ligne${L.paidAt?' le '+fd(L.paidAt):''}. ${d.status==='payée'?'':'Cliquez sur « Marquer payée » pour mettre la facture à jour.'}</span></p>`:`
      <label class="field">Lien à envoyer au client<input readonly value="${esc(L.url)}" data-pay-url onclick="this.select()"></label>
      ${changed?`<p class="pay-msg bad">Le montant de la facture a changé (${eur(amount)} TTC). Recréez le lien pour que le client paie le bon montant.</p>`:''}
      <div class="pay-act">
        <button type="button" class="btn pri" data-pay="copy">${ico(I.copy)}Copier le lien</button>
        <a class="btn" href="${esc(mailto)}">${ico(I.mail)}Envoyer par e-mail</a>
        <a class="btn ghost" href="${esc(L.url)}" target="_blank" rel="noopener">${ico(I.ext)}Ouvrir</a>
        <button type="button" class="btn ghost" data-pay="check" ${checking.has(docId)?'disabled':''}>${ico(I.ref)}${checking.has(docId)?'Vérification…':'Vérifier le paiement'}</button>
        ${changed?`<button type="button" class="btn" data-pay="recreate">${ico(I.link)}Recréer le lien</button>`:''}
      </div>
      ${L.pending?'<p class="small">Le client a payé par prélèvement SEPA : l’argent arrive sous quelques jours.</p>':''}`}
      ${note}</section>`;
  }

  function refresh(force){
    document.querySelectorAll('.pay-doc[data-doc]').forEach(el=>{
      const id=el.dataset.doc,html=card(id);
      if(el._h!==html||(html&&!el.firstChild)){el.innerHTML=html;el._h=html}
      const s=st();
      if(conf?.enabled&&s.account&&s.ready&&s.links[id]&&!s.links[id].paid&&!checkedOnce.has(id)){checkedOnce.add(id);checkLink(id)}
      if(conf?.enabled&&s.account&&!s.ready&&!acctChecking&&(!s.checked||Date.now()-s.checked>60000))checkAccount();
    });
  }
  let raf=0;const later=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>refresh())};
  new MutationObserver(ms=>{if(ms.some(m=>!m.target.closest?.('.pay-card')))later()}).observe(root,{childList:true,subtree:true,characterData:true});
  addEventListener('storage',e=>{if(e.key===KEY||e.key===APP)later()});

  /* ---------- actions ---------- */
  const say=(id,text,bad)=>{flash[id]={text,bad};refresh(true);setTimeout(()=>{if(flash[id]?.text===text){delete flash[id];refresh(true)}},6000)};
  const errText=e=>e.code==='disabled'?'Le paiement en ligne n’est pas activé sur ce site.':e.code==='auth'?'La clé Stripe du site est invalide.':(e.message&&e.message!=='erreur'&&e.message!=='stripe'?e.message:'Stripe ne répond pas. Réessayez dans un instant.');

  async function createLink(id){
    const A=app(),d=(A.docs||[]).find(x=>x.id===id);if(!d)return;
    const cl=(A.clients||[]).find(c=>c.id===d.clientId)||{},s=st(),amount=ttcCents(d);
    const r=await api('/api/stripe-invoice',{account:s.account,num:d.num||'',amount,client:cl.name||''});
    const n=st();n.links[id]={id:r.id,url:r.url,amount,created:Date.now()};save(n);
  }

  root.addEventListener('click',async e=>{
    const b=e.target.closest('[data-pay]');if(!b)return;
    const id=b.closest('.pay-doc')?.dataset.doc,act=b.dataset.pay;
    const busy=t=>{b.disabled=true;b.lastChild.textContent=t};
    try{
      if(act==='connect'){busy('Ouverture de Stripe…');const r=await api('/api/stripe-connect',{action:'create'});const s=st();s.account=r.account;s.ready=false;delete s.error;save(s);location.href=r.url;return}
      if(act==='onboard'){busy('Ouverture de Stripe…');const r=await api('/api/stripe-connect',{action:'link',account:st().account});location.href=r.url;return}
      if(act==='use'){const v=(b.closest('.pay-card').querySelector('[data-pay-acct]')?.value||'').trim();if(!/^acct_[A-Za-z0-9]{6,}$/.test(v))return say(id,'L’identifiant commence par « acct_ » (visible dans Stripe → Paramètres → Compte).',true);const s=st();s.account=v;s.ready=false;s.checked=0;delete s.error;save(s);await checkAccount();return}
      if(act==='recheck'){const s=st();s.checked=0;delete s.error;save(s);await checkAccount();return}
      if(act==='forget'){const s=st();delete s.account;delete s.ready;delete s.error;delete s.name;save(s);refresh(true);return}
      if(act==='create'){busy('Création…');await createLink(id);say(id,'Lien créé. Copiez-le ou envoyez-le par e-mail à votre client.');return}
      if(act==='recreate'){busy('Création…');const s=st(),old=s.links[id];await createLink(id);if(old?.id)api('/api/stripe-invoice',{action:'disable',account:s.account,link:old.id}).catch(()=>{});say(id,'Nouveau lien créé. L’ancien lien ne fonctionne plus.');return}
      if(act==='check'){checkedOnce.add(id);await checkLink(id);const L=st().links[id];say(id,L?.paid?'Paiement reçu.':L?.pending?'Paiement en cours (SEPA).':'Pas encore payé.');return}
      if(act==='copy'){const L=st().links[id];try{await navigator.clipboard.writeText(L.url);say(id,'Lien copié.')}catch{b.closest('.pay-card').querySelector('[data-pay-url]')?.select();say(id,'Sélectionnez le lien et copiez-le (Ctrl+C).',true)}return}
    }catch(err){say(id,errText(err),true)}
  });

  /* ---------- retour depuis l'inscription Stripe ---------- */
  const q=new URLSearchParams(location.search);
  if(q.has('stripe')){
    q.delete('stripe');history.replaceState(null,'',location.pathname+(q.toString()?'?'+q:'')+location.hash);
    const s=st();s.checked=0;save(s);confReady.then(checkAccount);
  }
})();
