// "L'uccisione più feroce": un breve filmato a schermo intero disegnato in tempo reale su canvas.
// Due sagome articolate, rallentatore sul colpo, schizzi di sangue e caduta. Tutto originale, nessun video esterno.

const DUR = 7.2; // secondi di filmato (tempo della scena)
const GROUND = 770;

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2);
const seg = (t, a, b) => ease(clamp((t - a) / (b - a)));
function mix(p, q, t) {
  const o = {};
  for (const k of Object.keys(p)) o[k] = Array.isArray(p[k]) ? p[k].map((v, i) => lerp(v, q[k][i], t)) : lerp(p[k], q[k], t);
  return o;
}

// pose: angoli dalla verticale (0 = arto verso il basso, positivo = in avanti)
const POSE = {
  stand: { lean: 0.05, armF: [0.35, -0.5], armB: [-0.25, -0.4], legF: [0.18, 0.05], legB: [-0.18, 0.08] },
  guard: { lean: 0.12, armF: [0.9, -1.4], armB: [0.6, -1.6], legF: [0.35, 0.15], legB: [-0.35, 0.25] },
  windup: { lean: -0.2, armF: [-2.5, -0.7], armB: [0.8, -0.9], legF: [0.45, 0.1], legB: [-0.45, 0.3] },
  strike: { lean: 0.42, armF: [1.6, 0.05], armB: [-0.9, -0.3], legF: [0.75, 0.25], legB: [-0.7, 0.35] },
  thrust: { lean: 0.35, armF: [1.55, 0.02], armB: [1.35, 0.25], legF: [0.8, 0.2], legB: [-0.75, 0.3] },
  aim: { lean: 0.02, armF: [1.57, 0], armB: [1.45, -1.3], legF: [0.3, 0.05], legB: [-0.3, 0.1] },
  throw: { lean: 0.3, armF: [1.9, 0.1], armB: [-0.6, -0.4], legF: [0.6, 0.2], legB: [-0.6, 0.3] },
  over: { lean: 0.28, armF: [0.6, -0.2], armB: [-0.3, -0.3], legF: [0.3, 0.1], legB: [-0.25, 0.2] },
  scared: { lean: -0.25, armF: [2.3, -0.6], armB: [2.0, -0.8], legF: [0.35, 0.3], legB: [-0.45, 0.2] },
  hit: { lean: -0.75, armF: [2.6, 0.4], armB: [-2.4, 0.5], legF: [0.6, 0.6], legB: [-0.2, 0.2] },
  flat: { lean: 0, armF: [2.9, 0.1], armB: [2.5, 0.4], legF: [0.06, 0.02], legB: [-0.08, 0.05] },
};
function run(p) {
  const s = Math.sin(p);
  return { lean: 0.3, armF: [-s * 1.1, -1.3], armB: [s * 1.1, -1.3], legF: [s * 0.9, 0.2 + Math.max(0, -s) * 1.2], legB: [-s * 0.9, 0.2 + Math.max(0, s) * 1.2] };
}

const L = { thigh: 78, shin: 78, torso: 118, upper: 62, fore: 58, head: 25 };
const end = (x, y, len, a) => [x + len * Math.sin(a), y + len * Math.cos(a)];

// calcola le articolazioni di una sagoma con i piedi in (x, GROUND)
function joints(x, pose) {
  const legs = [pose.legF, pose.legB].map(([h, k]) => L.thigh * Math.cos(h) + L.shin * Math.cos(h + k));
  const hip = [x, GROUND - Math.max(...legs)];
  const neck = [hip[0] + L.torso * Math.sin(pose.lean), hip[1] - L.torso * Math.cos(pose.lean)];
  const head = [neck[0] + (L.head + 6) * Math.sin(pose.lean), neck[1] - (L.head + 6) * Math.cos(pose.lean)];
  const limb = (from, [a, b], l1, l2, up) => {
    const k = up ? -1 : 1; // le braccia partono verso il basso dal collo
    const j = end(from[0], from[1], l1, a);
    const e = end(j[0], j[1], l2, a + b * k);
    return [from, j, e];
  };
  return {
    hip, neck, head,
    armF: limb([neck[0], neck[1] + 8], pose.armF, L.upper, L.fore, true),
    armB: limb([neck[0], neck[1] + 8], pose.armB, L.upper, L.fore, true),
    legF: limb(hip, pose.legF, L.thigh, L.shin),
    legB: limb(hip, pose.legB, L.thigh, L.shin),
  };
}

function drawFigure(ctx, j, rim) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const path = (pts, w) => { ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(...pts[0]); for (const p of pts.slice(1)) ctx.lineTo(...p); ctx.stroke(); };
  for (const pass of [0, 1]) {
    ctx.strokeStyle = pass ? '#07080b' : rim;
    ctx.fillStyle = ctx.strokeStyle;
    const g = pass ? 0 : 7;
    path(j.legB, 24 + g); path(j.armB, 18 + g);
    path([j.hip, j.neck], 40 + g);
    ctx.beginPath(); ctx.arc(j.head[0], j.head[1], L.head + g / 2, 0, Math.PI * 2); ctx.fill();
    path(j.legF, 24 + g); path(j.armF, 18 + g);
  }
}

function drawWeapon(ctx, weapon, j, t) {
  const [, el, hand] = j.armF;
  const a = Math.atan2(hand[1] - el[1], hand[0] - el[0]);
  ctx.save();
  ctx.translate(hand[0], hand[1]);
  ctx.rotate(a);
  ctx.strokeStyle = '#07080b';
  ctx.fillStyle = '#07080b';
  ctx.lineCap = 'round';
  const glint = (x1, x2) => { ctx.strokeStyle = 'rgba(255,230,210,.55)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x1, -3); ctx.lineTo(x2, -3); ctx.stroke(); };
  if (weapon === 'coltello' || weapon === 'falcetto') {
    ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(70, 0); ctx.stroke();
    if (weapon === 'falcetto') { ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(70, -26, 26, Math.PI / 2, -Math.PI / 3, true); ctx.stroke(); }
    glint(14, 66);
  } else if (weapon === 'ascia') {
    ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(120, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(98, -6); ctx.quadraticCurveTo(128, -50, 150, -38); ctx.lineTo(132, 16); ctx.quadraticCurveTo(118, 4, 98, 8); ctx.fill();
  } else if (weapon === 'lancia') {
    ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(-120, 0); ctx.lineTo(150, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(150, -11); ctx.lineTo(196, 0); ctx.lineTo(150, 11); ctx.fill();
    glint(152, 190);
  } else if (weapon === 'arco') {
    ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(0, 0, 70, -1.2, 1.2); ctx.stroke();
    ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.moveTo(70 * Math.cos(-1.2), 70 * Math.sin(-1.2)); ctx.lineTo(70 * Math.cos(1.2), 70 * Math.sin(1.2)); ctx.stroke();
  } else if (weapon === 'fionda') {
    ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(20, 30 * Math.sin(t * 20), 40, 0); ctx.stroke();
  }
  ctx.restore();
}

// coreografia per arma: a distanza (arco, fionda) o corpo a corpo
function plan(weapon) {
  if (weapon === 'arco' || weapon === 'fionda') return { ranged: true, hit: 2.9, strike: weapon === 'arco' ? 'aim' : 'throw' };
  return { ranged: false, hit: 2.75, strike: weapon === 'lancia' ? 'thrust' : weapon === 'mani' ? 'strike' : 'strike' };
}

export function playBrutalCam(box, { killer, victim, weapon, killerColor, victimColor, title }) {
  return new Promise((resolve) => {
    const runId = (box.dataset.run = String(Number(box.dataset.run || 0) + 1));
    box.innerHTML = `<canvas></canvas><div class="bc-bar top"></div><div class="bc-bar bottom"></div>
      <div class="bc-title">L'uccisione più feroce</div><div class="bc-names"><b style="color:${killerColor}">${killer}</b><span>su</span><b style="color:${victimColor}">${victim}</b></div>`;
    if (title) box.querySelector('.bc-title').textContent = title;
    box.classList.add('show');
    const cv = box.querySelector('canvas');
    const ctx = cv.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; };
    resize();
    const P = plan(weapon);
    const drops = [];
    const pools = [];
    let spawned = false;
    let last = performance.now();
    let t = 0; // tempo della scena
    let done = false;
    const finish = () => { if (done) return; done = true; box.classList.remove('show', 'named'); setTimeout(() => { if (box.dataset.run === runId) box.innerHTML = ''; }, 400); resolve(); };
    box.onclick = finish;

    const frame = (now) => {
      if (done) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      // rallentatore attorno al colpo
      const slow = t > P.hit - 0.05 && t < P.hit + 0.6 ? 0.25 : 1;
      t += dt * slow;
      const W = cv.width / (cv.height / 1000);
      const s = cv.height / 1000;
      const cx = W / 2;

      // posizioni
      const vx = cx + 150;
      const kStart = cx - (P.ranged ? 520 : 650);
      const kStop = P.ranged ? cx - 380 : vx - 150;
      const approach = seg(t, 0.5, 2.1);
      const kx = P.ranged ? lerp(kStart, kStop, seg(t, 0.4, 1.4)) : lerp(kStart, kStop, approach);
      let kp;
      if (P.ranged) kp = t < 1.4 ? run(t * 14) : t < P.hit - 0.4 ? mix(POSE.stand, POSE[P.strike], seg(t, 1.4, 2.1)) : t < P.hit + 1.4 ? POSE[P.strike] : mix(POSE[P.strike], POSE.over, seg(t, P.hit + 1.4, P.hit + 2.2));
      else if (t < 2.1) kp = mix(run(t * 15), POSE.windup, seg(t, 1.8, 2.1));
      else if (t < P.hit) kp = mix(POSE.windup, POSE[P.strike], seg(t, 2.35, P.hit));
      else kp = mix(POSE[P.strike], POSE.over, seg(t, P.hit + 1.2, P.hit + 2.3));
      // la vittima: guardia, paura, colpo, caduta all'indietro
      let vp = t < 1.6 ? mix(POSE.stand, POSE.guard, seg(t, 0.6, 1.4)) : t < P.hit ? mix(POSE.guard, POSE.scared, seg(t, 1.6, P.hit - 0.2)) : mix(POSE.scared, POSE.hit, seg(t, P.hit, P.hit + 0.5));
      const fall = seg(t, P.hit + 0.35, P.hit + 1.5);
      if (fall > 0) vp = mix(vp, POSE.flat, fall);
      const vShift = fall * 40;

      // camera: lenta avanzata, scossa all'impatto
      const zoom = lerp(1, P.ranged ? 1.12 : 1.35, seg(t, 0.3, P.hit)) + seg(t, P.hit + 1, DUR) * 0.1;
      const shake = t > P.hit && t < P.hit + 0.5 ? (1 - (t - P.hit) / 0.5) * 18 : 0;
      const focusX = lerp(lerp(cx, (kx + vx) / 2, seg(t, 0.5, P.hit)), (kx + vx + 220) / 2, seg(t, P.hit + 0.4, P.hit + 2));

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      // cielo rosso cupo
      const sky = ctx.createLinearGradient(0, 0, 0, cv.height);
      sky.addColorStop(0, '#12040a'); sky.addColorStop(0.6, '#4a0d10'); sky.addColorStop(1, '#0b0204');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.setTransform(s * zoom, 0, 0, s * zoom, (cv.width / 2) - focusX * s * zoom + (Math.random() - 0.5) * shake * s, cv.height * 0.58 - 640 * s * zoom + (Math.random() - 0.5) * shake * s);
      // luna e monolite lontano
      ctx.fillStyle = 'rgba(255,190,160,.18)'; ctx.beginPath(); ctx.arc(cx + 420, 260, 90, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1a0608'; ctx.beginPath(); ctx.moveTo(cx - 60, GROUND); ctx.lineTo(cx - 30, 250); ctx.lineTo(cx, 200); ctx.lineTo(cx + 30, 250); ctx.lineTo(cx + 60, GROUND); ctx.fill();
      // alberi
      ctx.fillStyle = '#0e0305';
      for (let i = -6; i < 7; i++) { const x = cx + i * 230 + ((i * 97) % 60); ctx.beginPath(); ctx.moveTo(x - 70, GROUND); ctx.lineTo(x, GROUND - 330 - ((i * 53) % 90)); ctx.lineTo(x + 70, GROUND); ctx.fill(); }
      // terreno
      ctx.fillStyle = '#050102'; ctx.fillRect(cx - 3000, GROUND, 6000, 600);
      for (const p of pools) { p.r = Math.min(p.max, p.r + dt * slow * 45); ctx.fillStyle = 'rgba(120,6,10,.95)'; ctx.beginPath(); ctx.ellipse(p.x, GROUND + 3, p.r, p.r * 0.18, 0, 0, Math.PI * 2); ctx.fill(); }

      const kj = joints(kx, kp);
      // vittima rivolta verso sinistra: disegnata a specchio
      ctx.save();
      ctx.translate(vx + vShift, 0);
      ctx.scale(-1, 1);
      ctx.translate(0, GROUND - fall * 20); ctx.rotate(-fall * Math.PI / 2); ctx.translate(0, -GROUND);
      const vj = joints(0, vp);
      drawFigure(ctx, vj, victimColor);
      ctx.restore();
      drawFigure(ctx, kj, killerColor);
      if (weapon !== 'mani') drawWeapon(ctx, weapon, kj, t);

      // proiettile (freccia o pietra)
      const target = [vx - 10, GROUND - 230];
      if (P.ranged && t > P.hit - 0.45 && t < P.hit) {
        const k = (t - (P.hit - 0.45)) / 0.45;
        const from = kj.armF[2];
        const x = lerp(from[0], target[0], k); const y = lerp(from[1], target[1], k) - Math.sin(k * Math.PI) * 20;
        ctx.strokeStyle = 'rgba(255,220,200,.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(lerp(from[0], target[0], Math.max(0, k - 0.25)), y); ctx.lineTo(x, y); ctx.stroke();
        ctx.fillStyle = '#07080b'; ctx.strokeStyle = '#07080b';
        if (weapon === 'arco') { ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x - 60, y); ctx.lineTo(x, y); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x + 14, y); ctx.lineTo(x, y - 7); ctx.lineTo(x, y + 7); ctx.fill(); } else { ctx.beginPath(); ctx.arc(x, y, 9, 0, Math.PI * 2); ctx.fill(); }
      }
      if (P.ranged && weapon === 'arco' && t >= P.hit) {
        // la freccia resta conficcata
        const r = fall * Math.PI / 2; const hx = vx + vShift + 220 * Math.sin(r); const hy = GROUND - fall * 20 - 220 * Math.cos(r);
        ctx.strokeStyle = '#07080b'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(hx - 55 * Math.cos(r), hy - 55 * Math.sin(r)); ctx.lineTo(hx, hy); ctx.stroke();
      }

      // impatto: lampo, scia del colpo, sangue
      if (t >= P.hit && !spawned) {
        spawned = true;
        for (let i = 0; i < 140; i++) {
          const a = -Math.PI / 2 + (Math.random() - 0.25) * 1.9;
          const v = 180 + Math.random() * 620;
          drops.push({ x: target[0], y: target[1] + (Math.random() - 0.5) * 40, vx: Math.cos(a) * v * 0.9 + 120, vy: Math.sin(a) * v, r: 2 + Math.random() * 6 });
        }
        pools.push({ x: vx + 120, r: 4, max: 150 });
      }
      if (t > P.hit && t < P.hit + 0.6 && !P.ranged) {
        const k = (t - P.hit) / 0.6;
        ctx.strokeStyle = `rgba(255,235,220,${0.8 * (1 - k)})`; ctx.lineWidth = 14 * (1 - k) + 2;
        ctx.beginPath(); ctx.arc(vx - 60, GROUND - 220, 150, -1.9, 0.6); ctx.stroke();
      }
      for (const d of drops) {
        if (d.stuck) { ctx.fillStyle = 'rgba(130,8,12,.9)'; ctx.beginPath(); ctx.ellipse(d.x, GROUND + 2, d.r * 1.8, d.r * 0.4, 0, 0, Math.PI * 2); ctx.fill(); continue; }
        d.vy += 1500 * dt * slow; d.x += d.vx * dt * slow; d.y += d.vy * dt * slow;
        if (d.y >= GROUND) { d.y = GROUND; d.stuck = true; }
        ctx.fillStyle = '#b0101a'; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
      }

      // sovrimpressioni a schermo
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const flash = t > P.hit && t < P.hit + 0.25 ? 1 - (t - P.hit) / 0.25 : 0;
      if (flash) { ctx.fillStyle = `rgba(255,240,235,${flash * 0.85})`; ctx.fillRect(0, 0, cv.width, cv.height); }
      if (t > P.hit) { ctx.fillStyle = `rgba(160,0,10,${0.18 * seg(t, P.hit, P.hit + 0.4)})`; ctx.fillRect(0, 0, cv.width, cv.height); }
      const vig = ctx.createRadialGradient(cv.width / 2, cv.height / 2, cv.height * 0.3, cv.width / 2, cv.height / 2, cv.height * 0.95);
      vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,.85)');
      ctx.fillStyle = vig; ctx.fillRect(0, 0, cv.width, cv.height);
      const fade = Math.max(1 - seg(t, 0, 0.5), seg(t, DUR - 0.6, DUR));
      if (fade > 0) { ctx.fillStyle = `rgba(0,0,0,${fade})`; ctx.fillRect(0, 0, cv.width, cv.height); }
      box.classList.toggle('named', t > P.hit + 1.2);
      if (t >= DUR) { finish(); return; }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}
