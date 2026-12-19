/* Chantio — appli installable : enregistre le service worker (/sw.js).
   Chargé sur toutes les pages. Le manifest est /manifest.webmanifest, les icônes dans /icons/ et /apple-touch-icon.png. */
(function(){
  if(!('serviceWorker' in navigator))return;
  if(location.hostname==='localhost'&&!/[?&]sw=1/.test(location.search))return; // pas de cache pendant le développement local
  addEventListener('load',function(){
    navigator.serviceWorker.register('/sw.js').catch(function(){});
  });
  // Appli ouverte depuis l'écran d'accueil : classe utile pour le style
  var standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  if(standalone)document.documentElement.classList.add('standalone');
})();
