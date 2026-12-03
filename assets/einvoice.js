/* Chantio — facturation électronique (réforme française 2026-2027)
   - Panneau de conformité dans « Devis & factures »
   - Fiche « Facture électronique » sur chaque facture : circuit B2B / particulier,
     nouvelles mentions, contrôle, cycle de vie, données structurées (XML CII EN 16931 / Factur-X)
   - Nouvelles mentions imprimées sur la facture
   La transmission elle-même passe par une plateforme agréée (PA) : Chantio prépare les données. */
(()=>{
  const root=document.getElementById('root');if(!root)return;
  const KEY='chantio-einv',APP='chantio-v1';
  const RECEPTION='2026-09-01',EMISSION='2027-09-01';
  const CATS={PS:'Prestations de services',LB:'Livraison de biens',LBPS:'Livraison de biens et prestations de services'};
  const STATUSES=[
    {id:'deposee',label:'Déposée',must:true,help:'Transmise à votre plateforme agréée'},
    {id:'emise',label:'Émise',help:'Envoyée par votre plateforme'},
    {id:'recue',label:'Reçue',help:'Arrivée sur la plateforme du client'},
    {id:'disposition',label:'Mise à disposition',help:'Visible par le client'},
    {id:'approuvee',label:'Approuvée',help:'Acceptée par le client'},
    {id:'encaissee',label:'Encaissée',must:true,help:'Paiement reçu'}
  ];
  const ALT=[
    {id:'rejetee',label:'Rejetée',must:true,help:'Anomalie technique : corrigez puis renvoyez'},
    {id:'refusee',label:'Refusée',must:true,help:'Refusée par le client'},
    {id:'litige',label:'En litige',help:'Le client conteste une partie'}
  ];
  const ALL=[...STATUSES,...ALT];

  /* ---------- données ---------- */
  const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k)||'null')||d}catch{return d}};
  const store=()=>{const s=load(KEY,{});s.settings=s.settings||{};s.clients=s.clients||{};s.docs=s.docs||{};return s};
  const save=s=>{try{localStorage.setItem(KEY,JSON.stringify(s))}catch{}};
  const app=()=>load(APP,{settings:{company:{}},clients:[],chantiers:[],docs:[]});
  const num=v=>{const n=parseFloat(String(v??'').replace(',','.'));return isFinite(n)?n:0};
  const r2=n=>Math.round(n*100)/100;
  const eur=n=>(+n||0).toLocaleString('fr-FR',{style:'currency',currency:'EUR'});
  const fd=d=>d?new Date(d+'T00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'}):'—';
  const today=()=>{const x=new Date();return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`};
  const days=d=>Math.ceil((new Date(d+'T00:00')-new Date(today()+'T00:00'))/864e5);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const digits=v=>String(v||'').replace(/\D/g,'');
  const sirenOf=v=>{const d=digits(v);return d.length>=9?d.slice(0,9):''};
  const validSiren=v=>/^\d{9}$/.test(digits(v));
  function totals(d){
    let ht=0;const by={};
    for(const l of d.lines||[]){const v=num(l.qty)*num(l.pu);ht+=v;const k=String(num(l.tva));by[k]=by[k]||{base:0,tax:0};by[k].base+=v;by[k].tax+=v*num(l.tva)/100}
    const tva=Object.values(by).reduce((a,b)=>a+b.tax,0);return{ht:r2(ht),tva:r2(tva),ttc:r2(ht+tva),by};
  }
  function parseAddr(a){
    const lines=String(a||'').split(/\n|,/).map(x=>x.trim()).filter(Boolean);
    let pc='',city='',rest=[];
    for(const l of lines){const m=l.match(/\b(\d{5})\s+(.+)/);if(m&&!pc){pc=m[1];city=m[2]}else rest.push(l)}
    return{line:rest.join(', ')||lines[0]||'',pc,city};
  }
  function ctx(docId){
    const A=app(),S=store(),d=(A.docs||[]).find(x=>x.id===docId);if(!d)return null;
    const cl=(A.clients||[]).find(c=>c.id===d.clientId)||{},ch=(A.chantiers||[]).find(c=>c.id===d.chantierId)||null;
    const co=(A.settings||{}).company||{},cs=S.clients[cl.id]||{},ds=S.docs[d.id]||{};
    const clientSiren=digits(cs.siren);
    const b2b=validSiren(clientSiren)||(cl.kind&&cl.kind!=='Particulier');
    const circuit=validSiren(clientSiren)?'b2b':(cl.kind==='Particulier'||!cl.kind)?'b2c':'unknown';
    const orig=d.avoirDe?(A.docs||[]).find(x=>x.id===d.avoirDe):null;
    return{A,S,d,orig,cl,ch,co,cs,ds,clientSiren,b2b,circuit,cat:ds.cat||'PS',livraison:ds.livraison??'',t:totals(d)};
  }
  function checks(c){
    const s=c.S.settings,out=[];
    out.push({ok:!!sirenOf(c.co.siret),label:'SIREN de votre entreprise',fix:'Renseignez votre SIRET dans Réglages'});
    if(c.circuit!=='b2c')out.push({ok:validSiren(c.clientSiren),label:'SIREN du client (9 chiffres)',fix:'Saisissez-le ci-dessous'});
    out.push({ok:!!c.cat,label:`Catégorie de l’opération : ${CATS[c.cat]}`});
    out.push({ok:!!digits(s.tvaIntra)||/^FR/i.test(s.tvaIntra||''),label:'Votre numéro de TVA intracommunautaire',fix:'À renseigner dans Facturation électronique',soft:true});
    out.push({ok:(c.d.lines||[]).length>0&&(c.d.lines||[]).every(l=>String(l.label||'').trim()),label:'Chaque ligne a une désignation précise'});
    out.push({ok:!!c.cl.name&&!!String(c.cl.addr||'').trim(),label:'Nom et adresse du client',fix:'Complétez la fiche client'});
    if(c.circuit!=='b2c')out.push({ok:!!(s.pa||'').trim(),label:'Plateforme agréée choisie',fix:'À renseigner dans Facturation électronique',soft:true});
    return out;
  }

  /* ---------- XML CII (profil EN 16931, utilisé dans Factur-X) ---------- */
  const UNIT={u:'C62','m²':'MTK',ml:'MTR','m³':'MTQ',h:'HUR',forfait:'LS',jour:'DAY',kg:'KGM',t:'TNE',l:'LTR'};
  const x=v=>esc(v);
  const dt=d=>`<udt:DateTimeString format="102">${String(d||today()).replace(/-/g,'')}</udt:DateTimeString>`;
  const amt=n=>r2(n).toFixed(2);
  function party(tag,name,siren,addr,vat){
    const a=parseAddr(addr);
    return `<ram:${tag}><ram:Name>${x(name)}</ram:Name>${siren?`<ram:SpecifiedLegalOrganization><ram:ID schemeID="0002">${x(siren)}</ram:ID></ram:SpecifiedLegalOrganization>`:''}<ram:PostalTradeAddress>${a.pc?`<ram:PostcodeCode>${x(a.pc)}</ram:PostcodeCode>`:''}<ram:LineOne>${x(a.line)}</ram:LineOne>${a.city?`<ram:CityName>${x(a.city)}</ram:CityName>`:''}<ram:CountryID>FR</ram:CountryID></ram:PostalTradeAddress>${vat?`<ram:SpecifiedTaxRegistration><ram:ID schemeID="VA">${x(vat)}</ram:ID></ram:SpecifiedTaxRegistration>`:''}</ram:${tag}>`;
  }
  function xml(c){
    const d=c.d.avoir?{...c.d,lines:(c.d.lines||[]).map(l=>({...l,qty:-num(l.qty)}))}:c.d,s=c.S.settings,t=c.d.avoir?totals(d):c.t,due=s.debits?'5':(c.cat==='LB'?'29':'72');
    const lines=(d.lines||[]).map((l,i)=>{const lt=num(l.qty)*num(l.pu);return `
    <ram:IncludedSupplyChainTradeLineItem>
      <ram:AssociatedDocumentLineDocument><ram:LineID>${i+1}</ram:LineID></ram:AssociatedDocumentLineDocument>
      <ram:SpecifiedTradeProduct><ram:Name>${x(l.label)}</ram:Name></ram:SpecifiedTradeProduct>
      <ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>${amt(num(l.pu))}</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement>
      <ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="${UNIT[l.unit]||'C62'}">${num(l.qty)}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery>
      <ram:SpecifiedLineTradeSettlement>
        <ram:ApplicableTradeTax><ram:TypeCode>VAT</ram:TypeCode><ram:CategoryCode>${num(l.tva)>0?'S':'Z'}</ram:CategoryCode><ram:RateApplicablePercent>${num(l.tva)}</ram:RateApplicablePercent></ram:ApplicableTradeTax>
        <ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${amt(lt)}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation>
      </ram:SpecifiedLineTradeSettlement>
    </ram:IncludedSupplyChainTradeLineItem>`}).join('');
    const taxes=Object.entries(t.by).map(([rate,v])=>`
      <ram:ApplicableTradeTax><ram:CalculatedAmount>${amt(v.tax)}</ram:CalculatedAmount><ram:TypeCode>VAT</ram:TypeCode><ram:BasisAmount>${amt(v.base)}</ram:BasisAmount><ram:CategoryCode>${num(rate)>0?'S':'Z'}</ram:CategoryCode><ram:DueDateTypeCode>${due}</ram:DueDateTypeCode><ram:RateApplicablePercent>${num(rate)}</ram:RateApplicablePercent></ram:ApplicableTradeTax>`).join('');
    const ship=c.livraison.trim()?`<ram:ShipToTradeParty><ram:Name>${x(c.cl.name||'Client')}</ram:Name><ram:PostalTradeAddress>${(()=>{const a=parseAddr(c.livraison);return `${a.pc?`<ram:PostcodeCode>${x(a.pc)}</ram:PostcodeCode>`:''}<ram:LineOne>${x(a.line)}</ram:LineOne>${a.city?`<ram:CityName>${x(a.city)}</ram:CityName>`:''}`})()}<ram:CountryID>FR</ram:CountryID></ram:PostalTradeAddress></ram:ShipToTradeParty>`:'';
    const notes=[`Catégorie de l’opération : ${CATS[c.cat]} (${c.cat})`,s.debits?'Option pour le paiement de la taxe d’après les débits':'',c.co.mentions||''].filter(Boolean)
      .map(n=>`<ram:IncludedNote><ram:Content>${x(n)}</ram:Content></ram:IncludedNote>`).join('');
    return `<?xml version="1.0" encoding="UTF-8"?>
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">
  <rsm:ExchangedDocumentContext>
    <ram:GuidelineSpecifiedDocumentContextParameter><ram:ID>urn:cen.eu:en16931:2017</ram:ID></ram:GuidelineSpecifiedDocumentContextParameter>
  </rsm:ExchangedDocumentContext>
  <rsm:ExchangedDocument>
    <ram:ID>${x(d.num)}</ram:ID><ram:TypeCode>${c.d.avoir?'381':'380'}</ram:TypeCode><ram:IssueDateTime>${dt(d.date)}</ram:IssueDateTime>${notes}
  </rsm:ExchangedDocument>
  <rsm:SupplyChainTradeTransaction>${lines}
    <ram:ApplicableHeaderTradeAgreement>
      ${party('SellerTradeParty',c.co.name||'Votre entreprise',sirenOf(c.co.siret),c.co.addr,(s.tvaIntra||'').replace(/\s/g,''))}
      ${party('BuyerTradeParty',c.cl.name||'Client',validSiren(c.clientSiren)?c.clientSiren:'',c.cl.addr,(c.cs.tva||'').replace(/\s/g,''))}
    </ram:ApplicableHeaderTradeAgreement>
    <ram:ApplicableHeaderTradeDelivery>${ship}<ram:ActualDeliverySupplyChainEvent><ram:OccurrenceDateTime>${dt(d.date)}</ram:OccurrenceDateTime></ram:ActualDeliverySupplyChainEvent></ram:ApplicableHeaderTradeDelivery>
    <ram:ApplicableHeaderTradeSettlement>
      <ram:InvoiceCurrencyCode>EUR</ram:InvoiceCurrencyCode>${taxes}
      <ram:SpecifiedTradePaymentTerms>${d.due?`<ram:DueDateDateTime>${dt(d.due)}</ram:DueDateDateTime>`:''}</ram:SpecifiedTradePaymentTerms>
      <ram:SpecifiedTradeSettlementHeaderMonetarySummation><ram:LineTotalAmount>${amt(t.ht)}</ram:LineTotalAmount><ram:TaxBasisTotalAmount>${amt(t.ht)}</ram:TaxBasisTotalAmount><ram:TaxTotalAmount currencyID="EUR">${amt(t.tva)}</ram:TaxTotalAmount><ram:GrandTotalAmount>${amt(t.ttc)}</ram:GrandTotalAmount><ram:DuePayableAmount>${amt(t.ttc)}</ram:DuePayableAmount></ram:SpecifiedTradeSettlementHeaderMonetarySummation>${c.d.avoir&&c.orig?`<ram:InvoiceReferencedDocument><ram:IssuerAssignedID>${x(c.orig.num)}</ram:IssuerAssignedID>${c.orig.date?`<ram:FormattedIssueDateTime><qdt:DateTimeString format="102">${String(c.orig.date).replace(/-/g,'')}</qdt:DateTimeString></ram:FormattedIssueDateTime>`:''}</ram:InvoiceReferencedDocument>`:''}
    </ram:ApplicableHeaderTradeSettlement>
  </rsm:SupplyChainTradeTransaction>
</rsm:CrossIndustryInvoice>`;
  }

  /* ---------- icônes ---------- */
  const ico=(d,sz=18)=>`<svg width="${sz}" height="${sz}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const OK=ico('<path d="m5 12 4.5 4.5L19 7"/>',16),KO=ico('<path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="9"/>',16);

  /* ---------- panneau de la liste ---------- */
  function renderList(el){
    const A=app(),S=store(),s=S.settings,co=(A.settings||{}).company||{};
    const facts=(A.docs||[]).filter(d=>d.type==='facture'&&d.status!=='brouillon');
    let b2b=0,b2c=0,todo=0;
    facts.forEach(d=>{const c=ctx(d.id);if(!c)return;if(c.circuit==='b2c')b2c++;else{b2b++;if(checks(c).some(k=>!k.ok&&!k.soft))todo++}});
    const dR=days(RECEPTION),dE=days(EMISSION),siren=sirenOf(co.siret);
    el.innerHTML=`<section class="box einv-box" aria-labelledby="einv-t">
      <div class="einv-top">
        <div>
          <h2 id="einv-t" class="cap">Facturation électronique</h2>
          <p class="einv-lead">Vos factures aux professionnels passent au format électronique, via une plateforme agréée.</p>
        </div>
        <ol class="einv-cal" aria-label="Calendrier de la réforme">
          <li class="${dR<=0?'done':''}"><b>${fd(RECEPTION)}</b><span>Réception obligatoire${dR<=0?' · en vigueur':` · dans ${dR} j`}</span></li>
          <li class="${dE<=0?'done':'next'}"><b>${fd(EMISSION)}</b><span>Émission obligatoire${dE<=0?' · en vigueur':` · dans ${dE} jours`}</span></li>
        </ol>
      </div>
      <div class="einv-stats">
        <div><b>${b2b}</b><span>facture${b2b>1?'s':''} aux professionnels<small>e-invoicing</small></span></div>
        <div class="${todo?'warn':''}"><b>${todo}</b><span>à compléter avant envoi<small>SIREN client, adresse…</small></span></div>
        <div><b>${b2c}</b><span>facture${b2c>1?'s':''} aux particuliers<small>e-reporting</small></span></div>
      </div>
      <details class="einv-set"${!siren||!s.pa?' open':''}>
        <summary>Mes informations pour la facture électronique</summary>
        <div class="einv-grid">
          <label class="field">SIREN de l’entreprise<input value="${esc(siren)}" disabled placeholder="Renseignez votre SIRET dans Réglages"><small>${siren?'Repris de votre SIRET':'<a href="#reglages">Ajouter mon SIRET</a>'}</small></label>
          <label class="field">N° de TVA intracommunautaire<input data-set="tvaIntra" value="${esc(s.tvaIntra||'')}" placeholder="FR00 123456789" autocomplete="off"></label>
          <label class="field">Plateforme agréée<input data-set="pa" value="${esc(s.pa||'')}" placeholder="Nom de votre plateforme" autocomplete="off"><small>La plateforme immatriculée par l’administration qui envoie et reçoit vos factures.</small></label>
          <label class="einv-check"><input type="checkbox" data-set="debits" ${s.debits?'checked':''}><span><b>Option pour la TVA sur les débits</b><small>Cochez seulement si vous avez choisi cette option auprès des impôts.</small></span></label>
        </div>
        <p class="small">Les factures de vos fournisseurs se reçoivent sur cette même plateforme agréée.</p>
      </details>
    </section>`;
  }

  /* ---------- fiche de la facture ---------- */
  function renderDoc(el,id){
    const c=ctx(id);if(!c){el.innerHTML='';return}
    const ck=checks(c),bad=ck.filter(k=>!k.ok&&!k.soft).length;
    const st=c.d.status==='payée'?'encaissee':(c.ds.statut||'');
    const curIdx=STATUSES.findIndex(s=>s.id===st),alt=ALT.find(a=>a.id===st);
    const b2c=c.circuit==='b2c';
    el.innerHTML=`<section class="box einv-card" aria-labelledby="einv-d-${esc(id)}">
      <div class="einv-head">
        <div><h2 id="einv-d-${esc(id)}" class="cap">Facture électronique</h2>
        <p class="small">${b2c?'Client particulier : pas de facture électronique, mais les montants sont déclarés par <b>e-reporting</b> à partir du '+fd(EMISSION)+'.':'Client professionnel : cette facture doit partir au format électronique via votre plateforme agréée à partir du '+fd(EMISSION)+'.'}</p></div>
        <span class="tag ${b2c?'mute':bad?'wait':'ok'}">${b2c?'E-reporting':bad?`${bad} point${bad>1?'s':''} à compléter`:'Prête à transmettre'}</span>
      </div>
      <div class="einv-cols">
        <div class="einv-form">
          <label class="field">SIREN du client${b2c?' <span class="small">(si c’est une entreprise)</span>':''}<input data-doc-set="siren" inputmode="numeric" maxlength="11" value="${esc(c.cs.siren||'')}" placeholder="9 chiffres" autocomplete="off" aria-invalid="${!b2c&&!validSiren(c.clientSiren)}"></label>
          <label class="field">Catégorie de l’opération<select data-doc-set="cat">${Object.entries(CATS).map(([k,v])=>`<option value="${k}"${k===c.cat?' selected':''}>${v}</option>`).join('')}</select></label>
          <label class="field">Adresse de livraison <span class="small">(si différente de celle du client)</span><input data-doc-set="livraison" value="${esc(c.livraison)}" placeholder="${esc(c.ch?.addr||'Adresse du chantier')}" autocomplete="off">${c.ch?.addr&&!c.livraison?`<button type="button" class="btn ghost sm" data-fill-ship="${esc(c.ch.addr)}">Utiliser l’adresse du chantier</button>`:''}</label>
        </div>
        <ul class="einv-checks" aria-label="Contrôle des mentions">${ck.map(k=>`<li class="${k.ok?'ok':k.soft?'soft':'ko'}">${k.ok?OK:KO}<span>${esc(k.label)}${!k.ok&&k.fix?`<small>${esc(k.fix)}</small>`:''}</span></li>`).join('')}</ul>
      </div>
      ${b2c?`<div class="einv-rep"><b>Données e-reporting</b><span>Date ${fd(c.d.date)} · ${eur(c.t.ht)} HT · TVA ${Object.entries(c.t.by).map(([r,v])=>`${String(r).replace('.',',')} % : ${eur(v.tax)}`).join(' · ')} · ${eur(c.t.ttc)} TTC</span></div>`:`
      <div class="einv-life">
        <div class="einv-life-h"><b>Suivi de la facture</b>
          <label class="einv-st">Statut <select data-doc-set="statut"><option value="">Pas encore envoyée</option>${ALL.map(s=>`<option value="${s.id}"${s.id===st?' selected':''}${s.id==='encaissee'&&c.d.status==='payée'?' disabled':''}>${s.label}${s.must?' *':''}</option>`).join('')}</select></label>
        </div>
        <ol class="einv-steps">${STATUSES.map((s,i)=>`<li class="${alt?'':i<curIdx?'done':i===curIdx?'now':''}" title="${esc(s.help)}"><i></i><span>${s.label}${s.must?' <em>*</em>':''}</span></li>`).join('')}</ol>
        ${alt?`<p class="einv-alt">${KO}<span><b>${alt.label}</b> : ${esc(alt.help)}</span></p>`:''}
        <p class="small">* Statut obligatoire, transmis à l’administration. Mettez le statut à jour selon votre plateforme agréée ; « Encaissée » suit le bouton « Marquer payée ».</p>
      </div>
      <div class="einv-act">
        <button type="button" class="btn" data-xml>${ico('<path d="m8 9-4 3 4 3M16 9l4 3-4 3M14 5l-4 14"/>')}Voir les données structurées</button>
        <button type="button" class="btn" data-copy-xml>${ico('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>')}Copier le XML</button>
        <span class="small">Format CII, profil EN 16931 (base de Factur-X), à déposer sur votre plateforme agréée.</span>
      </div>
      <pre class="einv-xml" hidden></pre>`}
    </section>${c.d.avoir?'':`<div class="pay-doc" data-doc="${esc(id)}"></div>`}`;
  }

  /* ---------- mentions imprimées ---------- */
  function renderMentions(el,id){
    const c=ctx(id);if(!c){el.innerHTML='';return}
    const s=c.S.settings,parts=[];
    if(validSiren(c.clientSiren))parts.push(`SIREN du client : ${c.clientSiren}`);
    parts.push(`Catégorie de l’opération : ${CATS[c.cat]}`);
    if(c.livraison.trim())parts.push(`Adresse de livraison : ${c.livraison.trim()}`);
    if(s.debits)parts.push('Option pour le paiement de la taxe d’après les débits');
    if((s.tvaIntra||'').trim())parts.push(`N° TVA intracommunautaire : ${s.tvaIntra.trim()}`);
    el.innerHTML=`<p class="legal einv-legal">${parts.map(esc).join(' · ')}</p>`;
  }

  /* ---------- montage et mise à jour ---------- */
  const sig=id=>JSON.stringify([localStorage.getItem(APP)?.length,id&&(app().docs||[]).find(d=>d.id===id),localStorage.getItem(KEY)]);
  function refresh(force){
    const L=document.getElementById('einv-list');
    if(L){const g=sig()+localStorage.getItem(APP);if(force||L._g!==g){L._g=g;renderList(L)}}
    document.querySelectorAll('.einv-doc[data-doc]').forEach(el=>{const id=el.dataset.doc,g=sig(id)+id;if(force||el._g!==g){el._g=g;renderDoc(el,id)}});
    document.querySelectorAll('.einv-mentions[data-doc]').forEach(el=>{const id=el.dataset.doc,g=sig(id)+id;if(force||el._g!==g){el._g=g;renderMentions(el,id)}});
  }
  let raf=0;const later=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>refresh())};
  new MutationObserver(ms=>{if(ms.some(m=>!m.target.closest?.('.einv-box,.einv-card,.einv-mentions')))later()}).observe(root,{childList:true,subtree:true,characterData:true});

  /* ---------- saisies ---------- */
  function docId(t){return t.closest('.einv-doc')?.dataset.doc}
  root.addEventListener('change',e=>{
    const t=e.target,S=store();
    if(t.dataset.set){S.settings[t.dataset.set]=t.type==='checkbox'?t.checked:t.value.trim();save(S);refresh(true);return}
    const k=t.dataset.docSet,id=k&&docId(t);if(!id)return;
    const c=ctx(id);
    if(k==='siren'){S.clients[c.cl.id]={...(S.clients[c.cl.id]||{}),siren:digits(t.value)}}
    else{S.docs[id]={...(S.docs[id]||{}),[k]:t.value}}
    save(S);refresh(true);
    document.querySelector(`.einv-doc[data-doc="${CSS.escape(id)}"] [data-doc-set="${k}"]`)?.focus();
  });
  root.addEventListener('click',async e=>{
    const t=e.target;
    const f=t.closest('[data-fill-ship]');
    if(f){const id=docId(f),S=store();S.docs[id]={...(S.docs[id]||{}),livraison:f.dataset.fillShip};save(S);refresh(true);return}
    const v=t.closest('[data-xml]');
    if(v){const card=v.closest('.einv-card'),pre=card.querySelector('.einv-xml'),c=ctx(docId(v));
      if(pre.hidden){pre.textContent=xml(c);pre.hidden=false;v.lastChild.textContent='Masquer les données structurées'}else{pre.hidden=true;v.lastChild.textContent='Voir les données structurées'}return}
    const cp=t.closest('[data-copy-xml]');
    if(cp){const c=ctx(docId(cp));const old=cp.lastChild.textContent;
      try{await navigator.clipboard.writeText(xml(c));cp.lastChild.textContent='XML copié'}
      catch{const pre=cp.closest('.einv-card').querySelector('.einv-xml');pre.textContent=xml(c);pre.hidden=false;cp.lastChild.textContent='Sélectionnez le texte affiché'}
      setTimeout(()=>{cp.lastChild.textContent=old},2000)}
  });

  refresh(true);
  window.__chantioEinvXml=id=>{const c=ctx(id);return c?xml(c):''};   // utile pour vérifier l'export
})();
