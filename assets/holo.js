/* Chantio — fond holographique de l'écran d'accueil
   Une maison filaire en 3D tourne lentement au-dessus d'un projecteur, sur une grille de plan.
   Visible uniquement tant que l'accueil est affiché ; s'efface en fondu dès qu'un chantier est chargé. */
(()=>{
  const root=document.getElementById('root');if(!root)return;
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  let layer=null,cv=null,ctx=null,raf=0,t0=0,W=0,H=0,dpr=1,ro=null;

  /* ---------- modèle 3D en pièces (unités : mètres approximatifs) ---------- */
  const E=[];                                   // arêtes [x1,y1,z1,x2,y2,z2,type,pièce]
  let P=0;                                      // pièce en cours de construction
  const L=(a,b,k=0)=>E.push([...a,...b,k,P]);
  const rectX=(x0,x1,y0,y1,z,k=1)=>{L([x0,y0,z],[x1,y0,z],k);L([x1,y0,z],[x1,y1,z],k);L([x1,y1,z],[x0,y1,z],k);L([x0,y1,z],[x0,y0,z],k)};
  const rectZ=(z0,z1,y0,y1,x,k=1)=>{L([x,y0,z0],[x,y0,z1],k);L([x,y0,z1],[x,y1,z1],k);L([x,y1,z1],[x,y1,z0],k);L([x,y1,z0],[x,y0,z0],k)};
  const X=2.2,Z=1.6,H2=2.1,R=3.4;
  // pièces : [déplacement x,y,z ; rotation max]
  const PIECES=[];
  const piece=(dx,dy,dz,spin)=>{P=PIECES.length;PIECES.push({off:[dx,dy,dz],spin,c:[0,0,0]})};
  // 0 · dalle et cloisons au sol (bouge à peine)
  piece(0,-.35,0,0);
  rectX(-X,X,0,0,Z,0);L([-X,0,-Z],[X,0,-Z]);L([-X,0,-Z],[-X,0,Z]);L([X,0,-Z],[X,0,Z]);
  L([.3,0,-Z],[.3,0,.35],3);L([-X,0,-.15],[.3,0,-.15],3);L([.3,0,.35],[X,0,.35],3);L([-.9,0,-.15],[-.9,0,Z],3);
  // 1 · façade avant, porte, fenêtres
  piece(0,.1,1.7,.25);
  rectX(-X,X,0,H2,Z,0);rectX(-.45,.45,0,1.35,Z);rectX(-1.75,-.95,.9,1.6,Z);rectX(.95,1.75,.9,1.6,Z);
  L([-1.35,.9,Z],[-1.35,1.6,Z],2);L([1.35,.9,Z],[1.35,1.6,Z],2);
  // 2 · façade arrière
  piece(0,.1,-1.7,-.25);
  rectX(-X,X,0,H2,-Z,0);rectX(-1.6,-.4,.9,1.6,-Z);rectX(.4,1.6,.9,1.6,-Z);
  // 3 · pignon gauche
  piece(-1.9,.15,0,-.3);
  rectZ(-Z,Z,0,H2,-X,0);L([-X,H2,-Z],[-X,R,0]);L([-X,H2,Z],[-X,R,0]);rectZ(-.7,.7,.9,1.6,-X);
  // 4 · pignon droit
  piece(1.9,.15,0,.3);
  rectZ(-Z,Z,0,H2,X,0);L([X,H2,-Z],[X,R,0]);L([X,H2,Z],[X,R,0]);rectZ(-.7,.7,.9,1.6,X);
  // 5 · plancher de l'étage
  piece(0,.55,0,.5);
  rectX(-X,X,1.05,1.05,Z,3);L([-X,1.05,-Z],[X,1.05,-Z],3);L([-X,1.05,-Z],[-X,1.05,Z],3);L([X,1.05,-Z],[X,1.05,Z],3);
  // 6 · pan de toit avant + faîtage
  piece(0,1.15,1.05,.2);
  L([-X,H2,Z],[X,H2,Z]);L([-X,R,0],[X,R,0]);L([-X,H2,Z],[-X,R,0]);L([X,H2,Z],[X,R,0]);
  for(let x=-1.65;x<=1.7;x+=.55)L([x,H2,Z],[x,R,0],2);
  // 7 · pan de toit arrière
  piece(0,1.15,-1.05,-.2);
  L([-X,H2,-Z],[X,H2,-Z]);L([-X,R-.02,0],[X,R-.02,0]);L([-X,H2,-Z],[-X,R,0]);L([X,H2,-Z],[X,R,0]);
  for(let x=-1.65;x<=1.7;x+=.55)L([x,H2,-Z],[x,R,0],2);
  // 8 · cheminée
  piece(.9,1.35,-.7,1.2);
  {const x0=1.05,x1=1.5,y0=2.75,y1=3.85,z0=-.85,z1=-.4;
   const p=[[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1]];
   [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]].forEach(([a,b])=>L(p[a],p[b]))}
  // centre de chaque pièce
  PIECES.forEach((pc,i)=>{const es=E.filter(e=>e[7]===i);let sx=0,sy=0,sz=0;es.forEach(e=>{sx+=e[0]+e[3];sy+=e[1]+e[4];sz+=e[2]+e[5]});const n=es.length*2||1;pc.c=[sx/n,sy/n,sz/n]});
  // ordre de départ des pièces (toit d'abord, dalle en dernier) et cycle
  const ORDER=[8,6,7,3,4,1,2,5,0];
  const CYCLE=11,START=3.4;
  const ease=x=>x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;
  const win=(x,a,b)=>Math.min(1,Math.max(0,(x-a)/(b-a)));
  function explode(t,i){                         // 0 = assemblée, 1 = éclatée
    if(t<START)return 0;
    const ph=(t-START)%CYCLE,d=ORDER.indexOf(i)*.13,back=(ORDER.length-1-ORDER.indexOf(i))*.13;
    return ease(win(ph,3.6+d,5.4+d))-ease(win(ph,6.9+back,8.9+back));
  }
  function place(x,y,z,pc,k){                    // position d'un point de la pièce à l'instant
    if(k<=0)return [x,y,z];
    const [cx,cy,cz]=pc.c,r=pc.spin*k,c=Math.cos(r),s=Math.sin(r);
    const dx=x-cx,dz=z-cz;
    return [cx+dx*c-dz*s+pc.off[0]*k, y+pc.off[1]*k+Math.sin(k*Math.PI)*.25, cz+dx*s+dz*c+pc.off[2]*k];
  }

  // grille de sol
  const G=[];for(let i=-6;i<=6;i++){G.push([i*.75,0,-4.5,i*.75,0,4.5]);G.push([-4.5,0,i*.75,4.5,0,i*.75])}

  /* ---------- plan 2D (en bas à gauche) ---------- */
  const PLAN=[[0,0,220,0],[220,0,220,150],[220,150,0,150],[0,150,0,0],[130,0,130,90],[0,70,130,70],[130,90,220,90],[70,70,70,150],[160,90,160,150]];
  const ARCS=[[70,110,22,-Math.PI/2,0],[130,40,20,Math.PI/2,Math.PI],[190,90,18,Math.PI,Math.PI*1.5]];

  function size(){
    const r=layer.getBoundingClientRect();W=r.width;H=r.height;dpr=Math.min(2,devicePixelRatio||1);
    cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);
    if(reduce.matches)draw(performance.now()+6000);
  }

  function project(x,y,z,a,cx,cy,s){
    const ca=Math.cos(a),sa=Math.sin(a);
    let X=x*ca-z*sa,Z=x*sa+z*ca,Y=y-1.4;
    const tilt=.36,ct=Math.cos(tilt),st=Math.sin(tilt);
    const Y2=Y*ct-Z*st,Z2=Y*st+Z*ct;
    const f=18/(18-Z2);
    return [cx+X*s*f,cy-Y2*s*f,f];
  }

  function draw(now){
    const t=(now-t0)/1000;
    ctx.clearRect(0,0,W,H);
    const mobile=W<760;
    // la maison se place dans l'espace libre sous la carte d'accueil
    const card=document.querySelector('.welcome');
    const top=card?Math.max(80,Math.min(H-260,card.getBoundingClientRect().bottom+16)):H*.4;
    const free=H-top;
    const s=Math.max(30,Math.min(free/7.2,W*(mobile?.1:.066)));
    const cx=mobile?W*.5:W*.72, cy=top+free*.7;
    const a=t*.22+.6;
    const build=Math.min(1,t/2.8);                       // les lignes se tracent au démarrage
    const flick=.86+.08*Math.sin(t*7.3)+.06*Math.sin(t*2.1);

    // halo du projecteur
    const g=ctx.createRadialGradient(cx,cy+s*.2,0,cx,cy+s*.2,s*6);
    g.addColorStop(0,'rgba(80,200,255,.20)');g.addColorStop(1,'rgba(80,200,255,0)');
    ctx.fillStyle=g;ctx.fillRect(0,0,W,H);

    // cône de lumière
    const base=project(0,-.15,0,a,cx,cy,s);const hov=.85+.1*Math.sin(t*1.3);
    const cg=ctx.createLinearGradient(0,base[1],0,base[1]-s*4.6);
    cg.addColorStop(0,'rgba(110,220,255,.16)');cg.addColorStop(1,'rgba(110,220,255,0)');
    const cone=new Path2D();
    cone.moveTo(base[0]-s*.5,base[1]);cone.lineTo(base[0]-s*3.2,base[1]-s*4.6);cone.lineTo(base[0]+s*3.2,base[1]-s*4.6);cone.lineTo(base[0]+s*.5,base[1]);cone.closePath();
    ctx.fillStyle=cg;ctx.fill(cone);

    // socle émetteur
    ctx.save();ctx.translate(base[0],base[1]);ctx.scale(1,.28);
    for(let i=3;i>=1;i--){ctx.beginPath();ctx.arc(0,0,s*(.45+i*.32),0,7);ctx.strokeStyle=`rgba(120,225,255,${.12+.1*(3-i)+.08*Math.sin(t*3-i)})`;ctx.lineWidth=1.2;ctx.stroke()}
    ctx.beginPath();ctx.arc(0,0,s*.5,0,7);ctx.fillStyle='rgba(150,235,255,.35)';ctx.fill();
    ctx.restore();

    // grille de sol (s'estompe avec la distance)
    ctx.lineWidth=1;
    G.forEach(([x1,y1,z1,x2,y2,z2])=>{
      const p=project(x1,y1,z1,a,cx,cy,s),q=project(x2,y2,z2,a,cx,cy,s);
      const gr=ctx.createLinearGradient(p[0],p[1],q[0],q[1]);
      gr.addColorStop(0,'rgba(90,200,255,0)');gr.addColorStop(.5,`rgba(90,200,255,${.16*build})`);gr.addColorStop(1,'rgba(90,200,255,0)');
      ctx.strokeStyle=gr;ctx.beginPath();ctx.moveTo(p[0],p[1]);ctx.lineTo(q[0],q[1]);ctx.stroke();
    });

    // maison : chaque pièce se détache puis revient à sa place
    const K=PIECES.map((_,i)=>explode(t,i)),apart=Math.max(...K);
    const glitch=apart>0&&apart<1?.75+.25*Math.random():1;   // scintillement pendant le mouvement
    if(apart>.02){                                        // silhouette fantôme de la maison assemblée
      ctx.setLineDash([2,5]);ctx.lineWidth=1;ctx.strokeStyle=`rgba(120,230,255,${.16*apart})`;
      E.forEach(e=>{if(e[6]!==0)return;const p=project(e[0],e[1]+hov,e[2],a,cx,cy,s),q=project(e[3],e[4]+hov,e[5],a,cx,cy,s);ctx.beginPath();ctx.moveTo(p[0],p[1]);ctx.lineTo(q[0],q[1]);ctx.stroke()});
      ctx.setLineDash([]);
    }
    const n=E.length;
    for(const pass of [0,1]){
      E.forEach((e,i)=>{
        const local=Math.min(1,Math.max(0,build*1.35-(i/n)*.35));
        if(local<=0)return;
        const pc=PIECES[e[7]],k=K[e[7]];
        const A=place(e[0],e[1],e[2],pc,k),B=place(e[3],e[4],e[5],pc,k);
        const p=project(A[0],A[1]+hov,A[2],a,cx,cy,s),q=project(B[0],B[1]+hov,B[2],a,cx,cy,s);
        const ex=p[0]+(q[0]-p[0])*local,ey=p[1]+(q[1]-p[1])*local;
        const ty=e[6],depth=Math.min(1,Math.max(.35,((p[2]+q[2])/2-.85)*3.2));
        const al=(ty===0?1:ty===1?.85:ty===2?.45:.55)*depth*flick*(k>0&&k<1?glitch:1);
        if(pass===0){ctx.strokeStyle=`rgba(80,210,255,${(.10+.08*k)*al})`;ctx.lineWidth=ty===0?6:4}
        else{ctx.strokeStyle=`rgba(${ty===3?'150,240,255':'120,230,255'},${al})`;ctx.lineWidth=ty===0?1.6:1.1}
        ctx.setLineDash(ty===3&&pass===1?[4,4]:[]);
        ctx.beginPath();ctx.moveTo(p[0],p[1]);ctx.lineTo(ex,ey);ctx.stroke();
      });
    }
    // points d'ancrage lumineux aux coins des pièces en mouvement
    if(apart>.02)PIECES.forEach((pc,i)=>{const k=K[i];if(k<=.02)return;
      const c=place(pc.c[0],pc.c[1],pc.c[2],pc,k),h=project(pc.c[0],pc.c[1]+hov,pc.c[2],a,cx,cy,s),m=project(c[0],c[1]+hov,c[2],a,cx,cy,s);
      ctx.setLineDash([1,4]);ctx.strokeStyle=`rgba(160,240,255,${.35*k})`;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(h[0],h[1]);ctx.lineTo(m[0],m[1]);ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle=`rgba(190,245,255,${.8*k})`;ctx.beginPath();ctx.arc(m[0],m[1],2.2,0,7);ctx.fill();
    });
    ctx.setLineDash([]);

    // bande de balayage qui monte
    const sy=base[1]-((t*.35)%1)*s*4.6;
    const sg=ctx.createLinearGradient(0,sy-18,0,sy+18);
    sg.addColorStop(0,'rgba(140,235,255,0)');sg.addColorStop(.5,'rgba(140,235,255,.16)');sg.addColorStop(1,'rgba(140,235,255,0)');
    ctx.save();ctx.clip(cone);ctx.fillStyle=sg;ctx.fillRect(cx-s*3.4,sy-18,s*6.8,36);ctx.restore();

    // particules qui montent dans le faisceau
    for(let i=0;i<26;i++){
      const ph=(t*.12+i*.137)%1,ox=Math.sin(i*12.9898)*.5;
      const px=base[0]+ox*s*2.6*ph+Math.sin(t+i)*3,py=base[1]-ph*s*4.4;
      ctx.fillStyle=`rgba(170,240,255,${.55*(1-ph)})`;ctx.fillRect(px,py,1.6,1.6);
    }

    // plan d'architecte en bas à gauche (masqué sur mobile)
    if(!mobile&&free>250){
      const ox=Math.max(40,W*.06),oy=H-Math.min(210,free*.62),sc=Math.min(1.25,W/1100);
      const pr=Math.min(1,Math.max(0,(t-.6)/2.4));
      ctx.save();ctx.translate(ox,oy);ctx.scale(sc,sc);
      ctx.strokeStyle=`rgba(120,220,255,${.42*flick})`;ctx.lineWidth=1.4/sc;
      PLAN.forEach(([x1,y1,x2,y2],i)=>{const l=Math.min(1,Math.max(0,pr*PLAN.length-i));if(!l)return;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x1+(x2-x1)*l,y1+(y2-y1)*l);ctx.stroke()});
      if(pr>=1){
        ctx.setLineDash([3,3]);ARCS.forEach(([x,y,r,b,e])=>{ctx.beginPath();ctx.arc(x,y,r,b,e);ctx.stroke()});ctx.setLineDash([]);
        ctx.fillStyle='rgba(150,230,255,.55)';ctx.font='600 10px Archivo,system-ui,sans-serif';
        ctx.fillText('Séjour 24 m²',12,110);ctx.fillText('Cuisine',140,125);ctx.fillText('Ch. 1',12,40);ctx.fillText('SDB',170,45);
        ctx.beginPath();ctx.moveTo(0,-14);ctx.lineTo(220,-14);ctx.moveTo(0,-18);ctx.lineTo(0,-10);ctx.moveTo(220,-18);ctx.lineTo(220,-10);ctx.stroke();
        ctx.fillText('8,80 m',92,-20);
      }
      ctx.restore();
    }
  }

  function loop(now){draw(now);raf=requestAnimationFrame(loop)}

  function mount(){
    if(layer)return;
    layer=document.createElement('div');layer.className='holo-bg';layer.setAttribute('aria-hidden','true');
    cv=document.createElement('canvas');layer.append(cv);document.body.prepend(layer);
    document.documentElement.classList.add('has-holo');
    ctx=cv.getContext('2d');t0=performance.now();
    ro=new ResizeObserver(size);ro.observe(layer);size();
    if(reduce.matches)draw(t0+6000);else raf=requestAnimationFrame(loop);
    requestAnimationFrame(()=>layer&&layer.classList.add('on'));
  }
  function unmount(){
    if(!layer)return;
    const l=layer,r=ro;layer=null;ro=null;
    document.documentElement.classList.remove('has-holo');
    l.classList.remove('on');
    setTimeout(()=>{cancelAnimationFrame(raf);r&&r.disconnect();l.remove()},reduce.matches?0:500);
  }
  document.addEventListener('visibilitychange',()=>{
    if(!layer||reduce.matches)return;
    if(document.hidden)cancelAnimationFrame(raf);else raf=requestAnimationFrame(loop);
  });

  const check=()=>root.querySelector('.welcome')?mount():unmount();
  new MutationObserver(check).observe(root,{childList:true,subtree:true});
  check();
})();
