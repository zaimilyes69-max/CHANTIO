/* Chantio — abonnement et moyens de paiement
   Le paiement se fait sur une page sécurisée externe (lien de paiement Stripe) :
   Chantio n'affiche aucun formulaire de carte et ne voit jamais les numéros.
   ▼ À REMPLIR : collez ici vos liens de paiement Stripe (Payment Links) et, si vous acceptez
     le virement, votre IBAN. Un moyen sans lien/IBAN s'affiche comme « bientôt disponible ». */
const PAY={
  // Liens Stripe en MODE RÉEL du compte Stripe de Jabir. Micro-entreprise en franchise de TVA :
  // prix nets, « TVA non applicable, art. 293 B du CGI ».
  // Essai gratuit de 2 jours : activé sur chacun de ces liens dans le Stripe de Jabir (« Inclure un essai gratuit »).
  links:{
    solo:   {mois:'https://buy.stripe.com/6oU6oJ0r49jFblGcDHeIw06', an:'https://buy.stripe.com/4gMbJ3flYeDZ9dyfPTeIw07'},
    equipe: {mois:'https://buy.stripe.com/dRmdRb3Dg8fBcpK9rveIw08', an:'https://buy.stripe.com/3cI28t8XAdzV3TeavzeIw09'},
    pro:    {mois:'https://buy.stripe.com/aFa4gBddQanJgG00UZeIw0a', an:'https://buy.stripe.com/eVq7sN1v8fI361m337eIw0b'}
  },
  trialDays:2,
  // Espace client Stripe : le client y gère sa carte, ses factures et résilie quand il veut
  portal:'', // lien de l'espace client Stripe de Jabir (Paramètres > Billing > Customer portal) à coller ici
  iban:'', bic:'', titulaire:''
};

(()=>{
  const root=document.getElementById('root');if(!root)return;
  const PLANS=[
    {id:'solo',name:'Solo',m:19,who:'Pour l’artisan qui travaille seul',feat:['1 utilisateur','Devis et factures illimités','Relances e-mail préparées']},
    {id:'equipe',name:'Équipe',m:49,who:'Pour une petite équipe',feat:['Jusqu’à 5 comptes (bientôt)','Planning partagé (bientôt)','Tout de l’offre Solo'],best:true},
    {id:'pro',name:'Entreprise',m:99,who:'Pour les entreprises structurées',feat:['Comptes illimités (bientôt)','Export comptable (bientôt)','Tout de l’offre Équipe']}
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
  // Rattache le paiement au compte connecté : e-mail pré-rempli et identifiant Clerk transmis à Stripe
  const withCustomer=u=>{
    if(!u)return u;
    try{
      const usr=window.Clerk&&window.Clerk.user;if(!usr)return u;
      const q=new URL(u);
      const mail=usr.primaryEmailAddress&&usr.primaryEmailAddress.emailAddress;
      if(mail)q.searchParams.set('prefilled_email',mail);
      if(usr.id)q.searchParams.set('client_reference_id',usr.id.replace(/[^\w-]/g,'_'));
      return q.toString();
    }catch{return u}
  };
  const available=id=>id==='virement'?!!PAY.iban:PLANS.some(p=>linkFor(p.id,'mois')||linkFor(p.id,'an'));

  function render(el){
    el.innerHTML=`
      <div class="bill-head">
        <p class="hint"><b>Essai gratuit de ${PAY.trialDays} jours</b> : 0 € aujourd’hui, résiliable à tout moment. TVA non applicable, art. 293 B du CGI.</p>
        <div class="seg" role="group" aria-label="Facturation">
          <button type="button" data-cycle="mois" aria-pressed="${cycle==='mois'}">Mensuel</button>
          <button type="button" data-cycle="an" aria-pressed="${cycle==='an'}">Annuel <span class="save-pill">2 mois offerts</span></button>
        </div>
      </div>
      <div class="bill-plans">${PLANS.map(p=>`
        <article class="bill-plan${p.best?' best':''}">
          ${p.best?'<span class="bill-badge">Le plus choisi</span>':''}
          <h3>${p.name}</h3><p class="small">${p.who}</p>
          <div class="bill-price"><b>${eur(price(p))}</b><span>/ ${cycle==='an'?'an':'mois'}</span></div>
          <p class="small bill-eq">${cycle==='an'?`soit ${eur(Math.round(p.m*10/12*100)/100)} par mois`:`ou ${eur(p.m*10)} par an`}</p>
          <ul>${p.feat.map(f=>`<li>${check}${f}</li>`).join('')}</ul>
          <button type="button" class="btn ${p.best?'pri':''}" data-plan="${p.id}">Essayer ${PAY.trialDays} jours gratuits</button>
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
      const ht=price(p),ttc=ht; // franchise de TVA : pas de TVA ajoutée
      const trialEnd=new Date(Date.now()+PAY.trialDays*864e5).toLocaleDateString('fr-FR',{day:'numeric',month:'long'});
      const link=withCustomer(safe(linkFor(p.id,cycle)));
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
        action=link?`<a class="btn pri bill-pay" href="${esc(link)}" target="_blank" rel="noopener">${ico('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',18)}Commencer l’essai gratuit</a>
          <p class="small bill-secure">0 € aujourd’hui. Votre carte est enregistrée sur la page sécurisée de Stripe (Chantio ne voit jamais vos numéros). Sans résiliation avant le ${trialEnd}, ${eur(ttc)} seront prélevés, puis ${cycle==='an'?'chaque année':'chaque mois'}. En continuant, vous acceptez les <a href="/cgv" target="_blank" rel="noopener">conditions générales de vente</a>.</p>`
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
            <div><span>TVA</span><span class="num">non applicable (art. 293 B du CGI)</span></div>
            <div><span>Total ${cycle==='an'?'par an':'par mois'}</span><span class="num">${eur(ttc)}</span></div>
            <div class="big"><span>À payer aujourd’hui</span><span class="num">0 €</span></div>
            <p class="small">Essai gratuit de ${PAY.trialDays} jours, résiliable à tout moment. Premier prélèvement le ${trialEnd} si vous ne résiliez pas, puis ${cycle==='an'?'chaque année':'chaque mois'}.</p>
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
      const cp=e.target.closest('[data-copy]');
      if(cp){try{await navigator.clipboard.writeText(cp.dataset.copy);cp.textContent='Coordonnées copiées'}catch{cp.textContent='Copie impossible : sélectionnez le texte'}}
    });
    ov.addEventListener('change',e=>{if(e.target.name==='bill-m'){method=e.target.value;draw();ov.querySelector('input:checked')?.focus()}});
  }

  document.addEventListener('click',e=>{
    const box=e.target.closest('#billing');if(!box)return;
    const c=e.target.closest('[data-cycle]');if(c){cycle=c.dataset.cycle;render(box);box.querySelector(`[data-cycle="${cycle}"]`)?.focus();return}
    const b=e.target.closest('[data-plan]');if(b)checkout(b.dataset.plan);
  });
  const mount=()=>{const el=document.getElementById('billing');if(el&&!el.childElementCount)render(el)};
  new MutationObserver(mount).observe(root,{childList:true,subtree:true});mount();
})();
