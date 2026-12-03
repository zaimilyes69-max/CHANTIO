/* Chantio — abonnement et moyens de paiement
   Le paiement se fait sur une page sécurisée externe (lien de paiement Stripe) :
   Chantio n'affiche aucun formulaire de carte et ne voit jamais les numéros.
   ▼ À REMPLIR : collez ici vos liens de paiement Stripe (Payment Links) et, si vous acceptez
     le virement, votre IBAN. Un moyen sans lien/IBAN s'affiche comme « bientôt disponible ». */
const PAY={
  links:{
    solo:   {mois:'', an:''},
    equipe: {mois:'', an:''},
    pro:    {mois:'', an:''}
  },
  iban:'', bic:'', titulaire:''
};

(()=>{
  const root=document.getElementById('root');if(!root)return;
  /* Stripe Checkout : si STRIPE_SECRET_KEY est réglée sur Vercel, le paiement passe par
     /api/stripe-subscribe (pas besoin de liens de paiement). Sinon, les liens ci-dessus servent. */
  const ABO='chantio-abo';
  let stripeOn=false,stripeMode=null;
  const getAbo=()=>{try{return JSON.parse(localStorage.getItem(ABO)||'null')}catch{return null}};
  const setAbo=v=>{try{v?localStorage.setItem(ABO,JSON.stringify(v)):localStorage.removeItem(ABO)}catch{}};
  const post=async(body)=>{const r=await fetch('/api/stripe-subscribe',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.message||j.error||'erreur');return j};
  const rerender=()=>{const b=document.getElementById('billing');b&&render(b)};
  fetch('/api/stripe-connect').then(r=>r.ok?r.json():{}).then(j=>{stripeOn=!!j.enabled;stripeMode=j.mode||null}).catch(()=>{}).finally(rerender);
  // Retour de la page de paiement Stripe
  {const q=new URLSearchParams(location.search),sid=q.get('session_id');
   if(q.get('abo')==='ok'&&sid){
     q.delete('abo');q.delete('session_id');history.replaceState(null,'',location.pathname+(q.toString()?'?'+q:'')+location.hash);
     fetch('/api/stripe-subscribe?session_id='+encodeURIComponent(sid)).then(r=>r.ok?r.json():null).then(j=>{
       if(j&&j.active)setAbo({plan:j.plan,cycle:j.cycle,customer:j.customer,since:new Date().toISOString(),mode:stripeMode});
     }).catch(()=>{}).finally(rerender);
   }}
  const PLANS=[
    {id:'solo',name:'Solo',m:19,who:'Pour l’artisan qui travaille seul',feat:['1 utilisateur','Devis et factures illimités','Relances e-mail préparées','Assistant IA chantier']},
    {id:'equipe',name:'Équipe',m:49,who:'Pour une petite équipe',feat:['Jusqu’à 5 comptes','Planning partagé','Tout de l’offre Solo'],best:true},
    {id:'pro',name:'Entreprise',m:99,who:'Pour les entreprises structurées',feat:['Comptes illimités','Export comptable','Tout de l’offre Équipe']}
  ];
  const METHODS=[
    {id:'carte',name:'Carte bancaire',sub:'CB, Visa, Mastercard',icon:'<rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M2 10h20M6 15h4"/>'},
    {id:'wallet',name:'Apple Pay ou Google Pay',sub:'En un geste depuis le téléphone',icon:'<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>'},
    {id:'sepa',name:'Prélèvement SEPA',sub:'Débit automatique sur votre compte',icon:'<path d="M3 10 12 4l9 6M5 10v8M19 10v8M9 10v8M15 10v8M3 20h18"/>'},
    {id:'virement',name:'Virement bancaire',sub:'Formule annuelle uniquement',icon:'<path d="M4 7h13l-3-3M20 17H7l3 3"/>'}
  ];
  let cycle='mois';
  const eur=n=>n.toLocaleString('fr-FR',{style:'currency',currency:'EUR',minimumFractionDigits:n%1?2:0,maximumFractionDigits:2});
  const price=p=>cycle==='an'?p.m*10:p.m;                    // annuel : 2 mois offerts
  const ico=(d,sz=20)=>`<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const check=ico('<path d="m5 12 4.5 4.5L19 7"/>',16);
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const linkFor=(p,c)=>(PAY.links[p]||{})[c]||'';
  const safe=u=>/^https:\/\//.test(u)?u:'';
  const available=id=>id==='virement'?!!PAY.iban:stripeOn||PLANS.some(p=>linkFor(p.id,'mois')||linkFor(p.id,'an'));

  function render(el){
    const abo=getAbo(),cur=abo&&PLANS.find(p=>p.id===abo.plan);
    el.innerHTML=`
      ${cur?`<div class="bill-active" role="status">${check}<div><b>Abonnement ${cur.name} actif</b><span class="small">${abo.cycle==='an'?'Annuel':'Mensuel'} · depuis le ${new Date(abo.since).toLocaleDateString('fr-FR')}${abo.mode==='test'?' · mode test':''}</span></div>
        ${abo.customer&&stripeOn?'<button type="button" class="btn sm" data-portal>Gérer mon abonnement</button>':''}</div>`:''}
      <div class="bill-head">
        <p class="hint">Prix hors taxes, TVA 20 % en sus.</p>
        <div class="seg" role="group" aria-label="Facturation">
          <button type="button" data-cycle="mois" aria-pressed="${cycle==='mois'}">Mensuel</button>
          <button type="button" data-cycle="an" aria-pressed="${cycle==='an'}">Annuel <span class="save-pill">2 mois offerts</span></button>
        </div>
      </div>
      <div class="bill-plans">${PLANS.map(p=>`
        <article class="bill-plan${p.best?' best':''}">
          ${p.best?'<span class="bill-badge">Le plus choisi</span>':''}
          <h3>${p.name}</h3><p class="small">${p.who}</p>
          <div class="bill-price"><b>${eur(price(p))}</b><span>HT / ${cycle==='an'?'an':'mois'}</span></div>
          <p class="small bill-eq">${cycle==='an'?`soit ${eur(Math.round(p.m*10/12*100)/100)} HT par mois`:`ou ${eur(p.m*10)} HT par an`}</p>
          <ul>${p.feat.map(f=>`<li>${check}${f}</li>`).join('')}</ul>
          <button type="button" class="btn ${p.best?'pri':''}" data-plan="${p.id}">Choisir ${p.name}</button>
        </article>`).join('')}
      </div>
      <div class="bill-methods">
        <span class="small">Moyens de paiement acceptés</span>
        <div>${METHODS.map(m=>`<span class="bill-chip${available(m.id)?'':' off'}" title="${available(m.id)?'':'Bientôt disponible'}">${ico(m.icon,16)}${m.name}</span>`).join('')}</div>
      </div>`;
  }

  function checkout(planId){
    const p=PLANS.find(x=>x.id===planId);if(!p)return;
    let method=METHODS.find(m=>available(m.id)&&(m.id!=='virement'||cycle==='an'))?.id||'carte';
    const ov=document.createElement('div');ov.className='overlay bill-ov';
    const ret=document.activeElement;
    const draw=()=>{
      const ht=price(p),tva=Math.round(ht*20)/100,ttc=ht+tva;
      const link=safe(linkFor(p.id,cycle));
      const ref=`CHANTIO-${p.id.toUpperCase()}-${new Date().toISOString().slice(0,10).replace(/-/g,'')}`;
      let action;
      if(method==='virement'){
        action=PAY.iban?`<div class="bill-iban">
            <div><span class="small">Titulaire</span><b>${esc(PAY.titulaire)}</b></div>
            <div><span class="small">IBAN</span><b>${esc(PAY.iban)}</b></div>
            ${PAY.bic?`<div><span class="small">BIC</span><b>${esc(PAY.bic)}</b></div>`:''}
            <div><span class="small">Référence à indiquer</span><b>${ref}</b></div>
            <button type="button" class="btn sm" data-copy="${esc(`Titulaire : ${PAY.titulaire}\nIBAN : ${PAY.iban}${PAY.bic?`\nBIC : ${PAY.bic}`:''}\nMontant : ${eur(ttc)}\nRéférence : ${ref}`)}">Copier les coordonnées</button>
          </div><p class="small">L’abonnement est activé à réception du virement.</p>`
          :`<p class="bill-off">Le virement n’est pas encore disponible. Choisissez un autre moyen de paiement.</p>`;
      }else{
        action=stripeOn?`<button type="button" class="btn pri bill-pay" data-sub>${ico('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',18)}<span>Payer ${eur(ttc)} TTC</span></button>
          <p class="small bill-secure">Vous allez être redirigé vers une page de paiement sécurisée (Stripe). Chantio ne voit jamais vos numéros de carte.${stripeMode==='test'?' <b>Mode test</b> : carte 4242 4242 4242 4242, date future, n’importe quel code.':''}</p><p class="bill-off" data-sub-err hidden></p>`
          :link?`<a class="btn pri bill-pay" href="${esc(link)}" target="_blank" rel="noopener">${ico('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',18)}Payer ${eur(ttc)} TTC</a>
          <p class="small bill-secure">Vous allez être redirigé vers une page de paiement sécurisée (Stripe). Chantio ne voit jamais vos numéros de carte.</p>`
          :`<p class="bill-off">Le paiement en ligne n’est pas encore ouvert pour cette formule. Revenez bientôt.</p>`;
      }
      ov.innerHTML=`<div class="dialog bill-dialog" role="dialog" aria-modal="true" aria-labelledby="bill-t">
        <header><h2 id="bill-t">Abonnement ${p.name}</h2><button type="button" class="btn ghost icon" data-close aria-label="Fermer">${ico('<path d="M6 6l12 12M18 6 6 18"/>')}</button></header>
        <div class="dialog-body">
          <div class="seg" role="group" aria-label="Facturation">
            <button type="button" data-cycle="mois" aria-pressed="${cycle==='mois'}">Mensuel</button>
            <button type="button" data-cycle="an" aria-pressed="${cycle==='an'}">Annuel <span class="save-pill">2 mois offerts</span></button>
          </div>
          <div class="bill-sum">
            <div><span>Formule ${p.name} · ${cycle==='an'?'12 mois':'1 mois'}</span><span class="num">${eur(ht)}</span></div>
            <div><span>TVA 20 %</span><span class="num">${eur(tva)}</span></div>
            <div class="big"><span>Total TTC</span><span class="num">${eur(ttc)}</span></div>
            <p class="small">${cycle==='an'?'Renouvelé chaque année':'Renouvelé chaque mois'}</p>
          </div>
          <fieldset class="bill-pick"><legend>Moyen de paiement</legend>
            ${METHODS.map(m=>{const dis=m.id==='virement'&&cycle!=='an';return `<label class="bill-opt${dis?' dis':''}">
              <input type="radio" name="bill-m" value="${m.id}" ${m.id===method?'checked':''} ${dis?'disabled':''}>
              <span class="bill-ic">${ico(m.icon)}</span><span><b>${m.name}</b><span class="small">${m.sub}</span></span></label>`}).join('')}
          </fieldset>
          <div class="bill-act">${action}</div>
        </div></div>`;
    };
    draw();document.body.append(ov);
    setTimeout(()=>ov.querySelector('input:checked')?.focus(),30);
    const close=()=>{ov.remove();document.removeEventListener('keydown',key);ret?.focus?.()};
    const key=e=>{if(e.key==='Escape')close()};
    document.addEventListener('keydown',key);
    ov.addEventListener('click',async e=>{
      if(e.target===ov||e.target.closest('[data-close]'))return close();
      const c=e.target.closest('[data-cycle]');
      if(c){cycle=c.dataset.cycle;if(method==='virement'&&cycle!=='an')method='carte';draw();const b=document.getElementById('billing');b&&render(b);return}
      const sb=e.target.closest('[data-sub]');
      if(sb){sb.disabled=true;sb.querySelector('span').textContent='Ouverture de Stripe…';
        try{const j=await post({plan:p.id,cycle});location.href=j.url}
        catch(err){sb.disabled=false;sb.querySelector('span').textContent='Réessayer';const m=ov.querySelector('[data-sub-err]');if(m){m.hidden=false;m.textContent='Le paiement n’a pas pu démarrer. Réessayez dans un instant.'}}
        return}
      const cp=e.target.closest('[data-copy]');
      if(cp){try{await navigator.clipboard.writeText(cp.dataset.copy);cp.textContent='Coordonnées copiées'}catch{cp.textContent='Copie impossible : sélectionnez le texte'}}
    });
    ov.addEventListener('change',e=>{if(e.target.name==='bill-m'){method=e.target.value;draw();ov.querySelector('input:checked')?.focus()}});
  }

  document.addEventListener('click',e=>{
    const box=e.target.closest('#billing');if(!box)return;
    const c=e.target.closest('[data-cycle]');if(c){cycle=c.dataset.cycle;render(box);box.querySelector(`[data-cycle="${cycle}"]`)?.focus();return}
    const pt=e.target.closest('[data-portal]');
    if(pt){const a=getAbo();pt.disabled=true;pt.textContent='Ouverture…';post({action:'portal',customer:a.customer}).then(j=>{location.href=j.url}).catch(()=>{pt.disabled=false;pt.textContent='Espace client indisponible pour le moment'});return}
    const b=e.target.closest('[data-plan]');if(b)checkout(b.dataset.plan);
  });
  const mount=()=>{const el=document.getElementById('billing');if(el&&!el.childElementCount)render(el)};
  new MutationObserver(mount).observe(root,{childList:true,subtree:true});mount();
})();
