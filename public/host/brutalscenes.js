// Scene su misura per il filmato dell'uccisione più feroce (vedi brutalcam.js, che fornisce scena,
// personaggi, sangue, suono ed effetti). Le pose che le animazioni del manichino non hanno
// (mano sul collo, pugni dall'alto, coltellate, lancia impugnata, corda dell'arco) sono costruite
// qui con una cinematica inversa semplice (CCD) e rotazioni delle ossa sopra l'animazione.
import * as THREE from 'three';

const V3 = THREE.Vector3;
const lerp = (a, b, k) => a + (b - a) * k;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const seg = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (k) => k * k * (3 - 2 * k);
const rnd = (a, b) => a + Math.random() * (b - a);
const X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Z = new V3(0, 0, 1);

// ---------- strumenti per le pose ----------
export const bone = (ch, n) => ch.root.getObjectByName(n);
export const wpos = (o) => o.getWorldPosition(new V3());

// ruota un osso attorno a un asse del mondo, sopra la posa dell'animazione
export function rotWorld(b, axis, ang) {
  if (!ang) return;
  const bq = b.getWorldQuaternion(new THREE.Quaternion());
  const pq = b.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  const q = new THREE.Quaternion().setFromAxisAngle(axis, ang);
  b.quaternion.copy(pq.multiply(q.multiply(bq)));
  b.updateMatrixWorld(true);
}

// verso giusto della rotazione: +1 se ruotando di poco "probe" si sposta lungo dir
export function signFor(b, axis, probe, dir) {
  const q0 = b.quaternion.clone();
  const p0 = wpos(probe);
  rotWorld(b, axis, 0.3);
  const p1 = wpos(probe);
  b.quaternion.copy(q0); b.updateMatrixWorld(true);
  return p1.sub(p0).dot(dir) >= 0 ? 1 : -1;
}

// cinematica inversa CCD: piega la catena (dalla radice all'ultimo osso) finché l'effettore tocca target
export function ik(chain, eff, target, w = 1, iters = 10) {
  if (w <= 0) return;
  const goal = w >= 1 ? target : wpos(eff).lerp(target, w);
  const q = new THREE.Quaternion();
  for (let it = 0; it < iters; it++) {
    for (let i = chain.length - 1; i >= 0; i--) {
      const b = chain[i];
      const bp = wpos(b);
      const v1 = wpos(eff).sub(bp).normalize();
      const v2 = goal.clone().sub(bp).normalize();
      if (v1.dot(v2) > 0.99999) continue;
      q.setFromUnitVectors(v1, v2);
      const bq = b.getWorldQuaternion(new THREE.Quaternion());
      const pq = b.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      b.quaternion.copy(pq.multiply(q.clone().multiply(bq)));
      b.updateMatrixWorld(true);
    }
  }
}

export const arm = (ch, side) => ({ chain: [bone(ch, `DEF-upper_arm${side}`), bone(ch, `DEF-forearm${side}`)], eff: bone(ch, `DEF-hand${side}`) });
export const leg = (ch, side) => ({ chain: [bone(ch, `DEF-thigh${side}`), bone(ch, `DEF-shin${side}`)], eff: bone(ch, `DEF-foot${side}`) });
export const reach = (limb, target, w) => ik(limb.chain, limb.eff, target, w);

// cilindro sottile teso tra due punti (corda dell'arco)
export function stretch(mesh, a, b) {
  const d = b.clone().sub(a);
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.scale.set(1, Math.max(0.001, d.length()), 1);
  mesh.quaternion.setFromUnitVectors(Y, d.normalize());
}

// inquadratura finale comune: dall'alto sul corpo nella pozza
function topShot(A, t, t0, END, c, other, out) {
  const k = ease(seg(t, t0, END));
  out.cam.set(c.x - 1.2 + k * 0.6, 1.5 + k * 1.0, c.z + 3.6 - k * 0.9);
  out.look.set(other ? lerp(c.x, other.x, 0.4) : c.x, 0.4, c.z);
  return 38;
}

// ======================================================================
// MANI: a terra, ginocchio sul petto, mano sul collo, tre pugni a un secondo l'uno dall'altro,
// poi ripresa col drone dal viso fino a sei metri.
// ======================================================================
export function mani(A) {
  const { K, V, at, blood, snd, fx, scene } = A;
  V.root.position.set(0, 0, 0);
  V.root.rotation.y = -Math.PI / 2; // la testa del corpo steso finisce verso +X
  V.play('Death01', { loop: false, from: 2.32, speed: 0, fade: 0 });
  K.root.rotation.y = Math.PI / 2; // l'assassino guarda verso la testa della vittima
  K.play('Fixing_Kneeling', { loop: false, from: 1.0, speed: 0, fade: 0 });
  K.mixer.update(0); V.mixer.update(0); scene.updateMatrixWorld(true);
  // ginocchio destro piantato sul petto
  const chest = wpos(bone(V, 'DEF-spine003'));
  const knee = wpos(bone(K, 'DEF-shinR'));
  K.root.position.add(new V3(chest.x - 0.08 - knee.x, 0.15 - knee.y, chest.z + 0.1 - knee.z));
  scene.updateMatrixWorld(true);
  const vNeck = bone(V, 'DEF-neck'), vHead = bone(V, 'DEF-head');
  const liftSign = signFor(vNeck, Z, vHead, Y);
  const kSpine = [bone(K, 'DEF-spine001'), bone(K, 'DEF-spine002'), bone(K, 'DEF-spine003')];
  const leanSign = signFor(kSpine[0], Z, kSpine[2], X);
  const LA = arm(K, 'L'), RA = arm(K, 'R'), LL = leg(K, 'L');
  LA.chain.unshift(bone(K, 'DEF-shoulderL')); // anche la clavicola, per arrivare fino al collo
  const vLA = arm(V, 'L'), vRA = arm(V, 'R');
  const LEAN = 0.42; // quanto l'assassino si china sulla vittima (radianti per vertebra)
  const T = [0.9, 1.9, 2.9]; // i tre pugni, a un secondo l'uno dall'altro
  const levels = [1, 0.62, 0.32, 0]; // quanto la vittima riesce ancora ad alzare la testa
  const END = 8.2;
  let twist = 0;
  const headLift = (t) => {
    let i = T.filter((x) => t >= x).length;
    if (i === 0) return 1 + Math.sin(t * 9) * 0.03; // trema
    const ti = T[i - 1];
    if (t < ti + 0.06) return lerp(levels[i - 1], -0.12, seg(t, ti, ti + 0.06)); // il colpo sbatte la testa a terra
    if (i === 3) return -0.12 + 0.05 * Math.exp(-(t - ti) * 3) * Math.sin((t - ti) * 30); // ultimo sussulto
    return lerp(-0.12, levels[i], ease(seg(t, ti + 0.12, ti + 0.6)));
  };
  // la mano destra: caricata in alto, giù sul viso, di nuovo su
  const fist = (t, face, wind) => {
    for (const ti of T) {
      if (t >= ti - 0.13 && t < ti) return wind.clone().lerp(face, seg(t, ti - 0.13, ti) ** 2);
      if (t >= ti && t < ti + 0.09) return face;
      if (t >= ti + 0.09 && t < ti + 0.65) return face.clone().lerp(wind, ease(seg(t, ti + 0.09, ti + 0.65)));
    }
    return wind.clone().add(new V3(0, Math.sin(t * 7) * 0.01, 0));
  };
  T.forEach((ti, i) => at(ti, () => {
    const h = wpos(vHead);
    blood.burst(h.clone().add(new V3(0, 0.05, 0)), new V3(rnd(-0.6, 0.6), 1, rnd(-0.8, 0.8)), { n: 90 + i * 60, speed: 2.4 + i * 0.5, spread: 0.6, size: 0.006, mistN: 40 + i * 30 });
    snd?.impact(0.8 + i * 0.2); snd?.squirt(0.03);
    fx.shake = 0.55 + i * 0.25; fx.flash = 0.4 + i * 0.3; fx.aberr = 0.5 + i * 0.25;
    twist = (i % 2 ? -1 : 1) * 0.45;
    if (i === 1) blood.pool(h.x, h.z, 1.1);
    if (i === 2) { fx.lens(7); snd?.gurgle(); }
  }));
  for (let t = 0.1; t < T[2] + 1; t += 0.62) at(t, () => snd?.heart());
  at(4.3, () => A.box.classList.add('named'));
  let lastT = 0;
  return {
    END,
    focus: new V3(1, 0.5, 0),
    speedAt: () => 1,
    post(t) {
      const dt = t - lastT; lastT = t;
      twist *= Math.exp(-dt * 6);
      // vittima: testa che si alza e ricade a ogni pugno, mani aggrappate al braccio che la tiene
      rotWorld(vNeck, Z, liftSign * 0.55 * headLift(t));
      rotWorld(vHead, X, twist);
      const alive = t < T[2] + 0.1;
      reach(vLA, wpos(LA.eff).add(new V3(-0.05, 0.02, 0.02)), alive ? 0.85 : Math.max(0, 0.85 - (t - T[2]) * 3));
      reach(vRA, wpos(vHead).add(new V3(-0.15, 0.25, 0.22)), alive ? 0.5 + Math.sin(t * 5) * 0.1 : 0);
      // assassino: busto chino, piede sinistro a terra, mano sinistra sul collo, destra che colpisce
      kSpine.forEach((b) => rotWorld(b, Z, leanSign * LEAN));
      rotWorld(bone(K, 'DEF-neck'), Z, -leanSign * LEAN * 1.6); // la testa resta alta, sguardo sulla vittima
      ik([bone(K, 'DEF-shinR')], bone(K, 'DEF-footR'), new V3(wpos(bone(K, 'DEF-footR')).x - 0.05, 0.05, 0.08)); // il piede dietro poggia a terra
      reach(LL, new V3(wpos(LL.eff).x + 0.05, 0.08, -0.42), 1);
      const neck = wpos(vNeck);
      reach(LA, neck.clone().add(new V3(0.03, 0.08, -0.04)), 1);
      const face = wpos(vHead).add(new V3(0.02, 0.1, 0));
      const sh = wpos(bone(K, 'DEF-upper_armR'));
      const wind = sh.clone().add(new V3(-0.18, 0.32, 0.22));
      reach(RA, fist(t, face, wind), 1);
    },
    shotAt(t, out) {
      const head = wpos(vHead);
      if (t < 1.45) { out.cam.set(0.45 + t * 0.08, 0.75, 2.7 - t * 0.2); out.look.set(0.95, 0.42, 0); return 40; } // di lato: la posa intera
      if (t < 2.45) { // dal basso, oltre la testa della vittima: il pugno cala verso di noi
        out.cam.set(head.x + 1.35, 0.32, 0.65); out.look.set(head.x - 0.1, 0.55, 0); return 42;
      }
      if (t < 3.35) { out.cam.set(head.x + 0.15, 0.5, 1.15); out.look.copy(head).add(new V3(-0.05, 0.12, 0)); return 34; } // il viso, da vicino
      // drone: parte dal viso, di lato (il busto dell'assassino lo coprirebbe da sopra), e sale fino a sei metri
      const k = ease(seg(t, 3.35, END - 0.2));
      out.cam.set(head.x + 0.12 - k * 0.6, lerp(head.y + 0.25, 6, k), head.z + lerp(0.5, 1.6, k));
      out.look.copy(head).add(new V3(-0.4 * k, 0, 0));
      return lerp(42, 52, k);
    },
  };
}

// ======================================================================
// COLTELLO: arriva alle spalle accucciato, tappa la bocca, coltellate al fianco, gola tagliata.
// ======================================================================
export function coltello(A) {
  const { K, V, at, blood, snd, fx, wpn } = A;
  const vx = 0.6;
  V.root.position.set(vx, 0, 0); V.root.rotation.y = Math.PI / 2; // ci dà le spalle
  K.root.position.set(-4.5, 0, 0); K.root.rotation.y = Math.PI / 2;
  V.play('Idle_Loop', { from: 0.6 });
  K.play('Crouch_Fwd_Loop', { speed: 1.1 });
  const kx1 = vx - 0.33;
  const S = [2.15, 2.45, 2.7, 2.9]; // coltellate al fianco
  const H0 = 3.4; // la gola
  const END = 8.4;
  const LA = arm(K, 'L'), RA = arm(K, 'R'), vRA = arm(V, 'R');
  const vNeck = bone(V, 'DEF-neck'), vHead = bone(V, 'DEF-head'), vLow = bone(V, 'DEF-spine001');
  let stabbed = 0;
  at(1.7, () => K.play('Idle_Loop', { fade: 0.2 }));
  at(1.82, () => { snd?.whoosh(0.2); snd?.impact(0.35); });
  S.forEach((s, i) => at(s, () => {
    stabbed = i + 1;
    const p = wpos(vLow).add(new V3(-0.08, 0.04, 0.12));
    blood.burst(p, new V3(-0.6, 0.3, 1), { n: 60 + i * 20, speed: 2.6, spread: 0.35, size: 0.006, mistN: 25 });
    V.play('Hit_Chest', { loop: false, fade: 0.04, speed: 1.3 });
    snd?.impact(0.55); snd?.squirt(0.02);
    fx.shake = 0.4; fx.flash = 0.25; fx.aberr = 0.35;
    for (const m of wpn.userData.blades) { m.color.lerp(new THREE.Color(0x5a0505), 0.3); m.roughness = 0.15; }
  }));
  at(H0 - 0.12, () => { snd?.slow(); snd?.whoosh(0.4); });
  at(H0, () => {
    const p = wpos(vNeck).add(new V3(0.08, 0, 0));
    blood.burst(p, new V3(1, 0.15, 0.2), { n: 300, speed: 4.2, spread: 0.3, size: 0.007, mistN: 140 });
    blood.burst(p, new V3(1, -0.4, -0.3), { n: 80, speed: 2, spread: 0.4, size: 0.006, mistN: 30 });
    fx.shake = 1; fx.flash = 1; fx.aberr = 1; fx.lens(10);
    snd?.impact(0.9); snd?.squirt(0.05); snd?.gurgle();
    V.play('Hit_Head', { loop: false, fade: 0.05, speed: 0.7 });
  });
  for (let i = 0; i < 6; i++) at(H0 + 0.25 + i * 0.32, () => {
    const p = wpos(vNeck);
    const f = new V3(Math.cos(V.root.rotation.y - Math.PI / 2) * -1, 0, Math.sin(V.root.rotation.y - Math.PI / 2));
    blood.burst(p, new V3(0, 0.4, 0).add(new V3(Math.sin(V.root.rotation.y), 0, Math.cos(V.root.rotation.y))), { n: 50 - i * 6, speed: 2.6 - i * 0.25, spread: 0.18, size: 0.006, mistN: 10 });
    void f; snd?.squirt();
  });
  at(4.5, () => V.play('Fixing_Kneeling', { loop: false, from: 0.25, speed: 1.3, fade: 0.25 }));
  at(5.25, () => V.play('Death01', { loop: false, from: 0.8, speed: 1.05, fade: 0.3 }));
  at(5.72, () => { snd?.thud(); fx.shake = Math.max(fx.shake, 0.35); });
  at(5.8, () => { const p = wpos(vNeck); blood.pool(p.x, p.z, 1.8); });
  at(6.0, () => A.box.classList.add('named'));
  for (let t = 0.2, gap = 0.8; t < H0; t += gap, gap = Math.max(0.38, gap * 0.88)) at(t, () => snd?.heart());
  let stepPhase = 0, lastT = 0;
  return {
    END,
    focus: new V3(vx, 1, 0),
    speedAt(t) {
      if (t > H0 - 0.12 && t < H0 + 0.35) return 0.14;
      if (t >= H0 + 0.35 && t < H0 + 0.8) return lerp(0.14, 1, seg(t, H0 + 0.35, H0 + 0.8));
      return 1;
    },
    pre(t) {
      const dt = t - lastT; lastT = t;
      const k = seg(t, 0, 1.7);
      K.root.position.x = lerp(-4.5, kx1, k);
      if (k > 0 && k < 1) { stepPhase += dt / 0.5; if (stepPhase >= 1) { stepPhase -= 1; snd?.step(); } }
      if (t > 3.9) K.root.position.x = lerp(kx1, kx1 - 0.6, ease(seg(t, 3.9, 4.5)));
      // la vittima barcolla in avanti, si gira verso l'assassino e cade
      if (t > 3.9) {
        V.root.position.x = lerp(vx, vx + 0.45, ease(seg(t, 3.9, 4.5)));
        V.root.rotation.y = lerp(Math.PI / 2, -Math.PI / 2, ease(seg(t, 3.95, 4.6)));
      }
    },
    post(t) {
      const grab = t < 3.9 ? seg(t, 1.72, 1.85) : 1 - seg(t, 3.9, 4.1);
      // mano sinistra sulla bocca
      reach(LA, wpos(vHead).add(new V3(0.1, -0.07, 0)), grab);
      // mano destra: coltellate al fianco, poi il taglio della gola da sinistra a destra
      const neck = wpos(vNeck);
      const low = wpos(vLow).add(new V3(-0.1, 0.03, 0.12));
      const wind = wpos(bone(K, 'DEF-hips')).add(new V3(-0.12, 0.12, 0.3));
      let target = wind, w = t < 3.9 ? seg(t, 1.9, 2.05) : 1 - seg(t, 3.9, 4.2);
      for (const s of S) {
        if (t >= s - 0.09 && t < s) target = wind.clone().lerp(low, seg(t, s - 0.09, s) ** 2);
        else if (t >= s && t < s + 0.05) target = low;
        else if (t >= s + 0.05 && t < s + 0.18) target = low.clone().lerp(wind, seg(t, s + 0.05, s + 0.18));
      }
      const pre = neck.clone().add(new V3(0.13, -0.04, -0.16));
      const post = neck.clone().add(new V3(0.13, -0.04, 0.22));
      if (t >= 3.05 && t < 3.3) target = wind.clone().lerp(pre, ease(seg(t, 3.05, 3.3)));
      else if (t >= 3.3 && t < 3.52) target = pre.clone().lerp(post, ease(seg(t, 3.3, 3.52)));
      else if (t >= 3.52 && t < 3.9) target = post;
      reach(RA, target, w);
      // la vittima: prima afferra il braccio sulla bocca, poi si tiene la gola
      if (t < 3.4) reach(vRA, wpos(LA.eff).add(new V3(0, -0.05, 0.03)), seg(t, 1.95, 2.2) * 0.75);
      else reach(vRA, neck.clone().add(new V3(Math.sin(V.root.rotation.y) * 0.1, -0.02, Math.cos(V.root.rotation.y) * 0.1)), t < 5.4 ? 1 : 1 - seg(t, 5.4, 5.8));
    },
    shotAt(t, out) {
      const kx = K.root.position.x;
      if (t < 0.95) { out.cam.set(kx + 0.95, 0.22, 0.8); out.look.set(kx, 0.3, 0); return 40; } // piedi che strisciano
      if (t < 1.75) { out.cam.set(vx + 1.25, 1.5, 0.45); out.look.set(vx, 1.42, 0); return 32; } // la vittima non sa
      if (t < 2.1) { out.cam.set(0.45, 1.35, 1.7); out.look.set(0.4, 1.3, 0); return 34; }
      if (t < 3.25) {
        if (stabbed % 2 === 0) { out.cam.set(0.1, 1.0, 0.9); out.look.copy(wpos(vLow)); return 28; } // il fianco
        out.cam.set(vx + 0.62, 1.52, 0.36); out.look.copy(wpos(vHead)); return 26; // occhi sbarrati, bocca tappata
      }
      if (t < 3.88) { out.cam.set(vx + 0.95, 1.42, 0.1); out.look.copy(wpos(vNeck)); return 30; } // la gola
      if (t < 5.75) { out.cam.set(0.75, 0.45, 2.4); out.look.set(0.85, 0.8, 0); return 36; }
      return topShot(A, t, 5.75, END, wpos(bone(V, 'DEF-spine003')), K.root.position, out);
    },
  };
}

// ======================================================================
// LANCIA: carica a testa bassa, impalamento, la punta esce dalla schiena, la lancia resta nel corpo.
// ======================================================================
export function lancia(A) {
  const { K, V, at, blood, snd, fx, wpn, scene } = A;
  const vx = 0.6;
  V.root.position.set(vx, 0, 0); V.root.rotation.y = -Math.PI / 2;
  K.root.position.set(-7, 0, 0); K.root.rotation.y = Math.PI / 2;
  V.play('Sword_Idle', { from: 0.3 });
  K.play('Idle_Loop');
  // la lancia è tenuta bassa, all'altezza dei fianchi, puntata avanti
  wpn.parent?.remove(wpn);
  const holder = new THREE.Object3D();
  holder.position.set(-0.1, 1.08, 0.2); holder.rotation.x = Math.PI / 2 - 0.06; // punta un po' in su: entra nel petto
  K.root.add(holder); holder.add(wpn);
  wpn.position.set(0, 0, 0); wpn.quaternion.identity(); wpn.scale.set(1, 1, 1);
  const TIP = 1.56;
  const H0 = 2.0;
  const END = 7.4;
  const kAt = vx + 0.02 - (0.2 + TIP); // posizione dell'assassino quando la punta tocca il petto
  const LA = arm(K, 'L'), RA = arm(K, 'R');
  let released = false;
  at(0.25, () => K.play('Sprint_Loop', { speed: 1.15, fade: 0.15 }));
  at(H0, () => {
    const p = wpos(bone(V, 'DEF-spine003'));
    blood.burst(p.clone().add(new V3(-0.12, 0, 0)), new V3(-1, 0.3, 0), { n: 90, speed: 2.4, spread: 0.4, size: 0.006, mistN: 40 });
    V.play('Hit_Chest', { loop: false, fade: 0.03, speed: 0.5 });
    snd?.impact(1.1); snd?.squirt(0.03);
    fx.shake = 1; fx.flash = 0.8; fx.aberr = 1;
  });
  at(H0 - 0.1, () => snd?.slow());
  at(H0 + 0.13, () => { // la punta sfonda la schiena
    const p = wpos(bone(V, 'DEF-spine003')).add(new V3(0.15, 0, 0));
    blood.burst(p, new V3(1, 0.2, 0), { n: 320, speed: 4.5, spread: 0.35, size: 0.007, mistN: 160 });
    snd?.impact(0.7); fx.shake = 0.8; fx.lens(6);
    for (const m of wpn.userData.blades) { m.color.set(0x6a0606); m.roughness = 0.12; }
  });
  at(H0 + 0.3, () => K.play('Jog_Fwd_Loop', { speed: 0.8, fade: 0.2 }));
  at(H0 + 1.0, () => { // lascia la lancia piantata nel corpo
    released = true;
    bone(V, 'DEF-spine003').attach(wpn);
    K.play('Idle_Loop', { fade: 0.3 });
    V.play('Fixing_Kneeling', { loop: false, from: 0.35, speed: 1.2, fade: 0.2 });
  });
  for (let i = 0; i < 9; i++) at(H0 + 0.35 + i * 0.3, () => { // gocciola dalla punta e dalla ferita
    const tip = wpn.localToWorld(new V3(0, TIP, 0));
    blood.burst(tip, new V3(0, -1, 0), { n: 12, speed: 0.6, spread: 0.2, size: 0.006, mistN: 0 });
    const ch = wpos(bone(V, 'DEF-spine003'));
    blood.burst(ch, new V3(-1, 0.6, 0), { n: 30 - i * 2, speed: 1.8, spread: 0.25, size: 0.006, mistN: 6 });
    snd?.squirt();
  });
  at(H0 + 1.9, () => V.play('Death01', { loop: false, from: 0.8, speed: 1.05, fade: 0.3 }));
  at(H0 + 2.38, () => { snd?.thud(); fx.shake = Math.max(fx.shake, 0.4); });
  at(H0 + 2.45, () => { const p = wpos(bone(V, 'DEF-spine003')); blood.pool(p.x, p.z, 2.0); snd?.gurgle(); });
  at(H0 + 2.7, () => A.box.classList.add('named'));
  for (let t = 0.2, gap = 0.7; t < H0 - 0.1; t += gap, gap = Math.max(0.4, gap * 0.88)) at(t, () => snd?.heart());
  let stepPhase = 0, lastT = 0;
  void scene;
  return {
    END,
    focus: new V3(vx + 0.4, 1, 0),
    speedAt(t) {
      if (t > H0 - 0.1 && t < H0 + 0.5) return 0.13;
      if (t >= H0 + 0.5 && t < H0 + 0.95) return lerp(0.13, 1, seg(t, H0 + 0.5, H0 + 0.95));
      return 1;
    },
    pre(t) {
      const dt = t - lastT; lastT = t;
      let kx;
      if (t < H0) { const k = seg(t, 0.3, H0); kx = lerp(-7, kAt, k * (0.8 + 0.2 * k)); if (k > 0) { stepPhase += dt / 0.3; if (stepPhase >= 1) { stepPhase -= 1; snd?.step(); } } }
      else if (t < H0 + 0.25) kx = lerp(kAt, kAt + 0.55, ease(seg(t, H0, H0 + 0.25)));
      else if (t < H0 + 1.0) kx = lerp(kAt + 0.55, kAt + 1.4, ease(seg(t, H0 + 0.25, H0 + 1.0)));
      else kx = lerp(kAt + 1.4, kAt + 0.8, ease(seg(t, H0 + 1.1, H0 + 1.8)));
      K.root.position.x = kx;
      // spinta: la vittima arretra infilzata
      if (t > H0 + 0.25) V.root.position.x = vx + lerp(0, 0.85, ease(seg(t, H0 + 0.25, H0 + 1.0)));
    },
    post(t) {
      const w = released ? 1 - seg(t, H0 + 1.0, H0 + 1.15) : seg(t, 0, 0.3);
      if (w > 0 && wpn.parent === holder) {
        holder.updateMatrixWorld(true);
        reach(RA, wpn.localToWorld(new V3(0, -0.3, 0)), w);
        reach(LA, wpn.localToWorld(new V3(0, 0.38, 0)), w);
      }
    },
    shotAt(t, out) {
      const kx = K.root.position.x;
      if (t < 1.25) { out.cam.set(kx + 2.9, 0.85, 0.5); out.look.set(kx + 0.5, 1.05, 0); return 40; } // la punta viene verso di noi
      if (t < H0 - 0.1) { out.cam.set(-0.75, 1.42, 1.0); out.look.copy(wpos(bone(V, 'DEF-head'))).add(new V3(0, -0.12, 0)); return 32; } // il terrore
      if (t < H0 + 0.12) { out.cam.set(0.2, 1.1, 1.75); out.look.set(0.45, 1.05, 0); return 32; }
      if (t < H0 + 0.6) { const c = wpos(bone(V, 'DEF-spine003')); out.cam.set(c.x + 1.3, 1.25, -0.75); out.look.copy(c); return 30; } // la punta esce dalla schiena
      if (t < H0 + 2.5) { out.cam.set(1.0, 0.8, 3.0); out.look.set(1.2, 0.85, 0); return 36; }
      return topShot(A, t, H0 + 2.5, END, wpos(bone(V, 'DEF-spine003')), K.root.position, out);
    },
  };
}

// ======================================================================
// DIRUPO: una spinta sull'orlo, la caduta al rallentatore ripresa dall'alto vicino al petto,
// poi la telecamera si ferma e il corpo sparisce nel buio del burrone.
// ======================================================================
export const CLIFF_X = 1.4;
export function dirupo(A) {
  const { K, V, at, snd, fx, scene } = A;
  const E = CLIFF_X;
  const vx = E - 0.38;
  // la vittima sta dentro un perno, così può ribaltarsi all'indietro nel vuoto
  const pivot = new THREE.Group();
  scene.add(pivot);
  pivot.position.set(vx, 0, 0);
  pivot.add(V.root);
  V.root.position.set(0, 0, 0); V.root.rotation.y = -Math.PI / 2;
  K.root.position.set(-6, 0, 0); K.root.rotation.y = Math.PI / 2;
  V.play('Idle_Loop', { from: 1.0 });
  K.play('Idle_Loop');
  const H0 = 1.9; // la spinta
  const edge = H0 + 0.42; // il corpo passa l'orlo
  const slowEnd = edge + 0.5; // fine del rallentatore (tempo-scena)
  const END = slowEnd + 3.0; // tre secondi di caduta a velocità normale
  const kAt = vx - 0.58;
  at(0.3, () => K.play('Sprint_Loop', { speed: 1.1, fade: 0.15 }));
  at(H0 - 0.2, () => K.play('Push_Loop', { fade: 0.12, from: 0.1 }));
  at(0.8, () => V.play('Sword_Idle', { fade: 0.3 }));
  at(H0, () => { V.play('Hit_Chest', { loop: false, fade: 0.04, speed: 0.6 }); snd?.impact(0.7); fx.shake = 0.7; fx.flash = 0.3; });
  at(edge - 0.08, () => { V.play('Swim_Idle_Loop', { fade: 0.25, speed: 1.6 }); snd?.slow(); });
  at(edge + 0.1, () => snd?.fall?.(5));
  at(H0 + 0.6, () => K.play('Idle_Loop', { fade: 0.4 }));
  at(slowEnd + 0.4, () => A.box.classList.add('named'));
  for (let t = 0.2, gap = 0.7; t < H0; t += gap, gap = Math.max(0.42, gap * 0.9)) at(t, () => snd?.heart());
  let stepPhase = 0, lastT = 0, frozen = null;
  const fallY = (t) => { const s = Math.max(0, t - edge - 0.08); return -0.5 * 9.8 * s * s; };
  return {
    END,
    focus: new V3(E, 0.5, 0),
    speedAt(t) {
      if (t > edge - 0.05 && t < slowEnd) return 0.16;
      return 1;
    },
    pre(t) {
      const dt = t - lastT; lastT = t;
      if (t < H0) { const k = seg(t, 0.3, H0 - 0.05); K.root.position.x = lerp(-6, kAt, k); if (k > 0 && k < 1) { stepPhase += dt / 0.33; if (stepPhase >= 1) { stepPhase -= 1; snd?.step(); } } }
      else K.root.position.x = lerp(kAt, kAt + 0.25, ease(seg(t, H0, H0 + 0.4)));
      // arretra barcollando, passa l'orlo, si ribalta e precipita
      const back = ease(seg(t, H0, edge));
      pivot.position.x = lerp(vx, E - 0.04, back) + Math.max(0, t - edge) * 0.9;
      pivot.position.y = fallY(t);
      // nel burrone la nebbia si chiude e diventa nera: il corpo sparisce nel buio
      const dark = seg(t, slowEnd - 0.2, slowEnd + 1.6);
      if (scene.fog) { scene.fog.density = 0.045 + dark * 0.05; scene.fog.color.setHex(0x1c1214).multiplyScalar(1 - dark); }
      pivot.rotation.z = -lerp(0, 1.3, ease(seg(t, edge - 0.22, edge + 0.6))) - Math.max(0, t - edge - 0.6) * 0.35;
    },
    shotAt(t, out) {
      const kx = K.root.position.x;
      if (t < 1.15) { out.cam.set(E + 2.6, 0.2 + t * 0.15, 4.2); out.look.set(E - 1.2, -0.3, 0); return 44; } // la parete che sprofonda, la vittima sull'orlo
      if (t < H0 - 0.05) { out.cam.set(E + 0.85, 1.0, -0.7); out.look.set(kx, 1.2, 0); return 34; } // sopra il vuoto, verso chi arriva
      if (t < edge - 0.05) { out.cam.set(vx - 0.4, 1.3, 1.8); out.look.set(vx, 1.1, 0); return 34; }
      const c = wpos(bone(V, 'DEF-spine003'));
      if (t < slowEnd) { // dall'alto, vicino al petto, mentre cade al rallentatore
        out.cam.set(c.x - 0.35, c.y + 1.15, c.z + 0.12); out.look.copy(c);
        frozen = { cam: out.cam.clone() };
        return 44;
      }
      // fine del rallentatore: la telecamera resta ferma e guarda il corpo sparire nel buio
      out.cam.copy(frozen?.cam || out.cam); out.look.copy(c);
      return 44;
    },
  };
}
