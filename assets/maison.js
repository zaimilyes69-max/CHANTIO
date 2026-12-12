/* Chantio — maison en vue éclatée (page d'accueil, section « Pièce par pièce »)
   Une maison filaire en 3D (même modèle que l'écran d'accueil de l'appli, assets/holo.js) pilotée par le défilement :
   elle se dessine, se décompose pièce par pièce avec le nom de chaque élément, puis se réassemble.
   Le texte à côté change en 3 étapes. Sans animation (réglage du téléphone) : maison éclatée fixe. */
(() => {
  const sec = document.getElementById('maison');
  if (!sec) return;
  const cv = sec.querySelector('canvas');
  const ctx = cv.getContext('2d');
  const caps = sec.querySelectorAll('.mx-cap');
  const dots = sec.querySelectorAll('.mx-dots i');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- modèle 3D en pièces ---------- */
  const E = [];
  let P = 0;
  const L = (a, b, k = 0) => E.push([...a, ...b, k, P]);
  const rectX = (x0, x1, y0, y1, z, k = 1) => { L([x0, y0, z], [x1, y0, z], k); L([x1, y0, z], [x1, y1, z], k); L([x1, y1, z], [x0, y1, z], k); L([x0, y1, z], [x0, y0, z], k); };
  const rectZ = (z0, z1, y0, y1, x, k = 1) => { L([x, y0, z0], [x, y0, z1], k); L([x, y0, z1], [x, y1, z1], k); L([x, y1, z1], [x, y1, z0], k); L([x, y1, z0], [x, y0, z0], k); };
  const X = 2.2, Z = 1.6, H2 = 2.1, R = 3.4;
  const PIECES = [];
  const piece = (name, dx, dy, dz, spin) => { P = PIECES.length; PIECES.push({ name, off: [dx, dy, dz], spin, c: [0, 0, 0] }); };
  piece('Dalle', 0, -.6, 0, 0);
  rectX(-X, X, 0, 0, Z, 0); L([-X, 0, -Z], [X, 0, -Z]); L([-X, 0, -Z], [-X, 0, Z]); L([X, 0, -Z], [X, 0, Z]);
  L([.3, 0, -Z], [.3, 0, .35], 3); L([-X, 0, -.15], [.3, 0, -.15], 3); L([.3, 0, .35], [X, 0, .35], 3); L([-.9, 0, -.15], [-.9, 0, Z], 3);
  piece('Façade', 0, .15, 2.6, .25);
  rectX(-X, X, 0, H2, Z, 0); rectX(-.45, .45, 0, 1.35, Z); rectX(-1.75, -.95, .9, 1.6, Z); rectX(.95, 1.75, .9, 1.6, Z);
  L([-1.35, .9, Z], [-1.35, 1.6, Z], 2); L([1.35, .9, Z], [1.35, 1.6, Z], 2);
  piece('Mur arrière', 0, .15, -2.6, -.25);
  rectX(-X, X, 0, H2, -Z, 0); rectX(-1.6, -.4, .9, 1.6, -Z); rectX(.4, 1.6, .9, 1.6, -Z);
  piece('Pignon', -2.9, .2, 0, -.3);
  rectZ(-Z, Z, 0, H2, -X, 0); L([-X, H2, -Z], [-X, R, 0]); L([-X, H2, Z], [-X, R, 0]); rectZ(-.7, .7, .9, 1.6, -X);
  piece('Pignon', 2.9, .2, 0, .3);
  rectZ(-Z, Z, 0, H2, X, 0); L([X, H2, -Z], [X, R, 0]); L([X, H2, Z], [X, R, 0]); rectZ(-.7, .7, .9, 1.6, X);
  piece('Plancher', 0, .9, 0, .5);
  rectX(-X, X, 1.05, 1.05, Z, 3); L([-X, 1.05, -Z], [X, 1.05, -Z], 3); L([-X, 1.05, -Z], [-X, 1.05, Z], 3); L([X, 1.05, -Z], [X, 1.05, Z], 3);
  piece('Toiture', 0, 1.8, 1.5, .2);
  L([-X, H2, Z], [X, H2, Z]); L([-X, R, 0], [X, R, 0]); L([-X, H2, Z], [-X, R, 0]); L([X, H2, Z], [X, R, 0]);
  for (let x = -1.65; x <= 1.7; x += .55) L([x, H2, Z], [x, R, 0], 2);
  piece('Toiture', 0, 1.8, -1.5, -.2);
  L([-X, H2, -Z], [X, H2, -Z]); L([-X, R - .02, 0], [X, R - .02, 0]); L([-X, H2, -Z], [-X, R, 0]); L([X, H2, -Z], [X, R, 0]);
  for (let x = -1.65; x <= 1.7; x += .55) L([x, H2, -Z], [x, R, 0], 2);
  piece('Cheminée', 1.3, 2.4, -.9, 1.2);
  { const x0 = 1.05, x1 = 1.5, y0 = 2.75, y1 = 3.85, z0 = -.85, z1 = -.4;
    const p = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
    [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(([a, b]) => L(p[a], p[b])); }
  PIECES.forEach((pc, i) => { const es = E.filter((e) => e[7] === i); let sx = 0, sy = 0, sz = 0; es.forEach((e) => { sx += e[0] + e[3]; sy += e[1] + e[4]; sz += e[2] + e[5]; }); const n = es.length * 2 || 1; pc.c = [sx / n, sy / n, sz / n]; });
  const LABELED = [0, 1, 3, 5, 6, 8]; // une étiquette par type de pièce
  const ORDER = [8, 6, 7, 3, 4, 1, 2, 5, 0]; // la cheminée part en premier, la dalle en dernier

  const ease = (x) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const win = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));
  const apartAt = (p, i) => {
    const o = ORDER.indexOf(i), d = o * .022, back = (ORDER.length - 1 - o) * .02;
    return ease(win(p, .2 + d, .44 + d)) - ease(win(p, .7 + back, .9 + back));
  };
  const place = (x, y, z, pc, k) => {
    if (k <= 0) return [x, y, z];
    const [cx, , cz] = pc.c, r = pc.spin * k, c = Math.cos(r), s = Math.sin(r), dx = x - cx, dz = z - cz;
    return [cx + dx * c - dz * s + pc.off[0] * k, y + pc.off[1] * k, cz + dx * s + dz * c + pc.off[2] * k];
  };
  const G = []; for (let i = -6; i <= 6; i++) { G.push([i * .75, 0, -4.5, i * .75, 0, 4.5]); G.push([-4.5, 0, i * .75, 4.5, 0, i * .75]); }

  /* ---------- dessin ---------- */
  let W = 0, H = 0, dpr = 1;
  function size() {
    const r = cv.getBoundingClientRect(); W = r.width; H = r.height; dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function project(x, y, z, a, cx, cy, s) {
    const ca = Math.cos(a), sa = Math.sin(a);
    const X2 = x * ca - z * sa, Z2 = x * sa + z * ca, Y = y - 1.6, tilt = .38, ct = Math.cos(tilt), st = Math.sin(tilt);
    const Y3 = Y * ct - Z2 * st, Z3 = Y * st + Z2 * ct, f = 20 / (20 - Z3);
    return [cx + X2 * s * f, cy - Y3 * s * f, f];
  }

  function draw(p, t) {
    ctx.clearRect(0, 0, W, H);
    const K = PIECES.map((_, i) => apartAt(p, i)), apart = Math.max(...K);
    const zoom = 1 - .3 * ease(apart); // on recule un peu quand la maison est éclatée
    const s = Math.min(W / 10.5, H / 9) * zoom, cx = W / 2, cy = H * (.56 + .04 * apart);
    const a = .55 + p * 2.6 + t * .04;
    const build = win(p, 0, .16);

    // halo
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * 6);
    g.addColorStop(0, 'rgba(70,130,255,.22)'); g.addColorStop(1, 'rgba(70,130,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    // grille de sol
    ctx.lineWidth = 1;
    G.forEach(([x1, y1, z1, x2, y2, z2]) => {
      const A = project(x1, y1, z1, a, cx, cy, s), B = project(x2, y2, z2, a, cx, cy, s);
      const gr = ctx.createLinearGradient(A[0], A[1], B[0], B[1]);
      gr.addColorStop(0, 'rgba(120,170,255,0)'); gr.addColorStop(.5, `rgba(120,170,255,${.18 * build})`); gr.addColorStop(1, 'rgba(120,170,255,0)');
      ctx.strokeStyle = gr; ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
    });

    // silhouette fantôme de la maison assemblée
    if (apart > .02) {
      ctx.setLineDash([2, 6]); ctx.strokeStyle = `rgba(141,184,255,${.22 * apart})`;
      E.forEach((e) => { if (e[6] !== 0) return; const A = project(e[0], e[1], e[2], a, cx, cy, s), B = project(e[3], e[4], e[5], a, cx, cy, s); ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke(); });
      ctx.setLineDash([]);
    }

    // maison (halo puis trait net)
    const n = E.length;
    for (const pass of [0, 1]) {
      E.forEach((e, i) => {
        const local = Math.min(1, Math.max(0, build * 1.35 - (i / n) * .35));
        if (local <= 0) return;
        const pc = PIECES[e[7]], k = K[e[7]];
        const A = place(e[0], e[1], e[2], pc, k), B = place(e[3], e[4], e[5], pc, k);
        const p1 = project(A[0], A[1], A[2], a, cx, cy, s), q = project(B[0], B[1], B[2], a, cx, cy, s);
        const ex = p1[0] + (q[0] - p1[0]) * local, ey = p1[1] + (q[1] - p1[1]) * local;
        const ty = e[6], depth = Math.min(1, Math.max(.4, ((p1[2] + q[2]) / 2 - .85) * 3.2));
        const al = (ty === 0 ? 1 : ty === 1 ? .85 : ty === 2 ? .5 : .6) * depth;
        if (pass === 0) { ctx.strokeStyle = `rgba(70,130,255,${(.14 + .1 * k) * al})`; ctx.lineWidth = ty === 0 ? 7 : 4; }
        else { ctx.strokeStyle = ty === 3 ? `rgba(170,205,255,${al})` : `rgba(${Math.round(150 + 60 * k)},${Math.round(195 + 30 * k)},255,${al})`; ctx.lineWidth = ty === 0 ? 1.8 : 1.2; }
        ctx.setLineDash(ty === 3 && pass === 1 ? [4, 4] : []);
        ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(ex, ey); ctx.stroke();
      });
    }
    ctx.setLineDash([]);

    // étiquettes façon plan d'architecte
    const fs = Math.max(11, Math.min(14, W / 50));
    ctx.font = `650 ${fs}px Archivo,system-ui,sans-serif`; ctx.textBaseline = 'middle';
    LABELED.forEach((i) => {
      const k = K[i]; if (k < .55) return;
      const al = win(k, .55, .9), pc = PIECES[i], c = place(pc.c[0], pc.c[1], pc.c[2], pc, k);
      const m = project(c[0], c[1], c[2], a, cx, cy, s);
      const right = m[0] >= cx, lx = m[0] + (right ? 1 : -1) * s * 1.1, ly = m[1] - s * .55;
      ctx.strokeStyle = `rgba(141,184,255,${.7 * al})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(m[0], m[1]); ctx.lineTo(lx, ly); ctx.lineTo(lx + (right ? 1 : -1) * 10, ly); ctx.stroke();
      ctx.fillStyle = `rgba(200,225,255,${al})`; ctx.beginPath(); ctx.arc(m[0], m[1], 3, 0, 7); ctx.fill();
      const tw = ctx.measureText(pc.name).width, bx = Math.max(4, Math.min(W - tw - 20, right ? lx + 14 : lx - 14 - tw - 16));
      ctx.fillStyle = `rgba(11,23,48,${.85 * al})`; ctx.strokeStyle = `rgba(141,184,255,${.5 * al})`;
      ctx.beginPath(); ctx.roundRect(bx, ly - fs * .95, tw + 16, fs * 1.9, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = `rgba(230,240,255,${al})`; ctx.fillText(pc.name, bx + 8, ly + .5);
    });

    // cotation en bas (8,80 m), comme sur un plan
    if (build > .9) {
      const A = project(-X, 0, Z + .9, a, cx, cy, s), B = project(X, 0, Z + .9, a, cx, cy, s), al = win(build, .9, 1) * (1 - apart * .6);
      ctx.strokeStyle = `rgba(141,184,255,${.6 * al})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke();
      ctx.fillStyle = `rgba(200,225,255,${.8 * al})`; ctx.textAlign = 'center';
      ctx.fillText('8,80 m', (A[0] + B[0]) / 2, (A[1] + B[1]) / 2 + 14); ctx.textAlign = 'start';
    }
  }

  /* ---------- défilement ---------- */
  let prog = 0, shown = 0, visible = false, raf = 0, t0 = performance.now();
  function progress() {
    const r = sec.getBoundingClientRect(), total = r.height - innerHeight;
    return total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : .5;
  }
  function captions(p) {
    const step = p < .3 ? 0 : p < .68 ? 1 : 2;
    caps.forEach((c, i) => c.classList.toggle('on', i === step));
    dots.forEach((d, i) => d.classList.toggle('on', i === step));
  }
  function frame(now) {
    prog = progress();
    shown += (prog - shown) * .12; // mouvement amorti, plus fluide que le défilement brut
    draw(shown, (now - t0) / 1000);
    captions(prog);
    raf = visible ? requestAnimationFrame(frame) : 0;
  }
  new ResizeObserver(() => { size(); if (reduce) draw(.5, 0); }).observe(cv);
  size();
  if (reduce) { sec.classList.add('static'); draw(.5, 0); caps.forEach((c) => c.classList.add('on')); return; }
  new IntersectionObserver((es) => {
    visible = es[0].isIntersecting;
    if (visible && !raf) raf = requestAnimationFrame(frame);
  }).observe(sec);
})();
