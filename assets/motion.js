/* Chantio — orchestration du motion design (aucune dépendance) */
(()=>{
  const root=document.getElementById('root');if(!root)return;
  const SEL='.figures>.box,.page-head,.back,.banner,.chips,.box,.welcome>div,.welcome li,.day,input[type=search],.rows>*,.paper tbody tr,.sugg button';

  // Numérote les blocs dans l'ordre de lecture pour la cascade (plafonné pour rester rapide)
  function index(scope){
    let i=0;
    scope.querySelectorAll(SEL).forEach(el=>{
      const local=el.parentElement&&(el.parentElement.matches('.rows,.welcome ol,.sugg')||el.matches('tbody tr'))
        ?[...el.parentElement.children].indexOf(el)+ (el.closest('.box')?2:0)
        :i++;
      el.style.setProperty('--i',Math.min(local,10));
    });
  }

  function enter(view){
    index(view);
    view.classList.add('is-entering');
    clearTimeout(view._mt);
    view._mt=setTimeout(()=>view.classList.remove('is-entering'),1100);
  }

  new MutationObserver(muts=>{
    for(const m of muts)for(const n of m.addedNodes){
      if(n.nodeType!==1)continue;
      const v=n.classList.contains('view')?n:n.parentElement?.classList.contains('view')?n.parentElement:n.querySelector('.view');
      if(v)enter(v);
      else if(n.matches('.sugg')||n.querySelector?.('.sugg'))index(n.closest('.assistant')||n);
    }
  }).observe(root,{childList:true,subtree:true});

  const first=root.querySelector('.view');if(first)enter(first);
})();
