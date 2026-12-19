/* Chantio — mode clair / sombre
   Le choix est gardé dans le navigateur (clé « chantio-theme »). Sans choix, on suit le réglage du téléphone ou de l'ordinateur.
   Le thème est posé avant l'affichage par un petit script dans le <head> de chaque page (pas de flash blanc) :
   <script>(function(){var t;try{t=localStorage.getItem("chantio-theme")}catch(e){}if(t!=="dark"&&t!=="light")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t})()</script>
   Tout bouton portant l'attribut data-theme-toggle bascule le thème. Dans l'application (/app), le bouton est ajouté dans la barre du haut. */
(function(){
  var KEY='chantio-theme',root=document.documentElement,mq=matchMedia('(prefers-color-scheme: dark)');
  var ICONS='<svg class="i-moon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/></svg>'+
            '<svg class="i-sun" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>';

  function stored(){try{var t=localStorage.getItem(KEY);return t==='dark'||t==='light'?t:null}catch(e){return null}}
  function current(){return root.dataset.theme==='dark'?'dark':'light'}

  function paint(t){
    root.dataset.theme=t;
    var meta=document.querySelector('meta[name="theme-color"]');
    if(meta){
      if(!meta.dataset.light)meta.dataset.light=meta.content;
      meta.content=t==='dark'?(meta.dataset.dark||'#0b1220'):meta.dataset.light;
    }
    var label=t==='dark'?'Passer en mode clair':'Passer en mode sombre';
    document.querySelectorAll('[data-theme-toggle]').forEach(function(b){b.setAttribute('aria-label',label);b.title=label});
  }

  function apply(t){
    if(t===current())return paint(t);
    var still=matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(document.startViewTransition&&!still)document.startViewTransition(function(){paint(t)});
    else paint(t);
  }

  function toggle(){
    var t=current()==='dark'?'light':'dark';
    try{localStorage.setItem(KEY,t)}catch(e){}
    apply(t);
  }

  document.addEventListener('click',function(e){
    var b=e.target.closest&&e.target.closest('[data-theme-toggle]');
    if(b){e.preventDefault();toggle()}
  });

  // Sans choix enregistré, on suit le système en direct
  var follow=function(){if(!stored())apply(mq.matches?'dark':'light')};
  if(mq.addEventListener)mq.addEventListener('change',follow);else if(mq.addListener)mq.addListener(follow);

  // Un autre onglet a changé le thème
  addEventListener('storage',function(e){if(e.key===KEY)apply(stored()||(mq.matches?'dark':'light'))});

  function makeButton(cls){
    var b=document.createElement('button');
    b.type='button';b.className=cls;b.setAttribute('data-theme-toggle','');b.innerHTML=ICONS;
    return b;
  }

  // Application : bouton dans la barre du haut (elle est dessinée par l'appli, on la surveille)
  function inject(){
    var top=document.querySelector('header.top');
    if(!top||top.querySelector('[data-theme-toggle]'))return;
    top.appendChild(makeButton('theme-btn'));
    paint(current());
  }
  if(document.querySelector('script[data-theme-inject]')||root.hasAttribute('data-theme-inject')){
    new MutationObserver(inject).observe(document.body||root,{childList:true,subtree:true});
    inject();
  }

  document.querySelectorAll('[data-theme-toggle]').forEach(function(b){if(!b.querySelector('svg'))b.innerHTML=ICONS});

  window.chantioTheme={toggle:toggle,set:function(t){try{localStorage.setItem(KEY,t)}catch(e){}apply(t)}};
  paint(stored()||root.dataset.theme||(mq.matches?'dark':'light'));
})();
