// Filmato a schermo intero dell'uccisione più feroce, in 3D con three.js.
// Figure umane: manichino Quaternius (CC0, vedi models/LICENZA.md) con le sue animazioni di corsa,
// attacco, colpo e morte. Tutto il resto è generato qui: armi, arena al tramonto, luci da cinema,
// rallentatore, inquadrature, sangue (schizzi, fiotti, chiazze, pozza) e suono sintetizzato.
// Se WebGL non c'è o il modello non si carica si usa la versione 2D (brutalcam2d.js).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import * as SCENES from './brutalscenes.js';

const MODEL = '/host/models/manichino.glb';
const lerp = (a, b, k) => a + (b - a) * k;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const seg = (t, a, b) => clamp01((t - a) / (b - a));
const ease = (k) => k * k * (3 - 2 * k);
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------- caricamento (una volta sola) ----------
let gltfPromise = null;
function loadModel() {
  if (!gltfPromise) gltfPromise = new GLTFLoader().loadAsync(MODEL).catch((e) => { gltfPromise = null; throw e; });
  return gltfPromise;
}

let shared = null; // renderer, composer e risorse riutilizzate tra un filmato e l'altro
function getShared() {
  if (shared) return shared;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  shared = { renderer, tex: makeTextures() };
  shared.tex.renderer = renderer;
  return shared;
}

// ---------- texture disegnate su canvas ----------
function canvasTex(size, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  t.anisotropy = 4;
  return t;
}

function makeTextures() {
  // terra battuta con sassi, crepe e chiazze scure
  const ground = canvasTex(1024, (g, s) => {
    g.fillStyle = '#2a1d17'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 9000; i++) {
      const v = Math.random();
      g.fillStyle = `rgba(${v < 0.5 ? '12,8,6' : '70,52,40'},${rnd(0.05, 0.25)})`;
      const r = rnd(1, v < 0.97 ? 6 : 26);
      g.beginPath(); g.arc(Math.random() * s, Math.random() * s, r, 0, 7); g.fill();
    }
    g.strokeStyle = 'rgba(8,5,4,.5)';
    for (let i = 0; i < 40; i++) {
      g.lineWidth = rnd(0.5, 2); g.beginPath();
      let x = Math.random() * s, y = Math.random() * s; g.moveTo(x, y);
      for (let k = 0; k < 8; k++) { x += rnd(-30, 30); y += rnd(-30, 30); g.lineTo(x, y); }
      g.stroke();
    }
    for (let i = 0; i < 500; i++) { // ciottoli
      const x = Math.random() * s, y = Math.random() * s, r = rnd(2, 7);
      g.fillStyle = `rgba(${90 + rnd(0, 40)},${80 + rnd(0, 30)},${70 + rnd(0, 30)},.55)`;
      g.beginPath(); g.ellipse(x, y, r, r * 0.7, rnd(0, 3), 0, 7); g.fill();
    }
  }, 14);
  // macchia di sangue irregolare con bordo più scuro (usata per chiazze e pozza)
  const splat = canvasTex(256, (g, s) => {
    const c = s / 2;
    const blob = (x, y, r, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(170,4,10,${a})`); gr.addColorStop(0.85, `rgba(130,0,6,${a})`); gr.addColorStop(0.93, `rgba(70,0,3,${a})`); gr.addColorStop(1, 'rgba(40,0,2,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
    blob(c, c, s * 0.3, 1);
    for (let i = 0; i < 18; i++) { const a = rnd(0, 7), d = rnd(s * 0.12, s * 0.42); blob(c + Math.cos(a) * d, c + Math.sin(a) * d, rnd(s * 0.02, s * 0.09), rnd(0.7, 1)); }
  });
  // goccia morbida per la nebbia di sangue e la cenere
  const dot = canvasTex(64, (g, s) => { const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); });
  return { ground, splat, dot };
}

// ---------- armi procedurali (impugnatura nell'origine, asse lungo +Y, filo verso +Z) ----------
const MAT = {
  steel: () => new THREE.MeshStandardMaterial({ color: 0xd0d4dc, metalness: 0.9, roughness: 0.25, envMapIntensity: 1.6 }),
  wood: () => new THREE.MeshStandardMaterial({ color: 0x5a3820, roughness: 0.75 }),
  leather: () => new THREE.MeshStandardMaterial({ color: 0x1c120c, roughness: 0.9 }),
};

function blade(shape, depth, mat) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: depth * 0.4, bevelSize: 0.004, bevelSegments: 1, steps: 1 });
  g.translate(0, 0, -depth / 2);
  g.rotateY(-Math.PI / 2); // il profilo disegnato in XY diventa ZY: il filo guarda +Z
  return new THREE.Mesh(g, mat);
}

function makeWeapon(id) {
  const grp = new THREE.Group();
  const steel = MAT.steel(), wood = MAT.wood(), leather = MAT.leather();
  const add = (m) => { m.castShadow = true; grp.add(m); return m; };
  const cyl = (r, h, mat, y) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), mat); m.position.y = y; return add(m); };
  let tip = new THREE.Vector3(0, 0.3, 0);
  if (id === 'coltello') {
    cyl(0.016, 0.12, leather, -0.02);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.012, 0.025), steel)).position.y = 0.045;
    const s = new THREE.Shape(); s.moveTo(-0.012, 0.05); s.lineTo(0.016, 0.05); s.lineTo(0.012, 0.18); s.quadraticCurveTo(0.008, 0.25, -0.012, 0.27); s.lineTo(-0.012, 0.05);
    add(blade(s, 0.004, steel)); tip = new THREE.Vector3(0, 0.27, 0);
  } else if (id === 'ascia') {
    cyl(0.018, 0.78, wood, 0.24);
    const s = new THREE.Shape(); s.moveTo(-0.02, 0.5); s.lineTo(0.06, 0.48); s.quadraticCurveTo(0.2, 0.42, 0.21, 0.6); s.quadraticCurveTo(0.2, 0.74, 0.06, 0.66); s.lineTo(-0.02, 0.64); s.lineTo(-0.02, 0.5);
    add(blade(s, 0.016, steel)); tip = new THREE.Vector3(0, 0.58, 0.2);
  } else if (id === 'falcetto') {
    cyl(0.017, 0.15, wood, -0.01);
    const s = new THREE.Shape(); s.moveTo(-0.01, 0.06); s.quadraticCurveTo(0.02, 0.34, 0.2, 0.36); s.quadraticCurveTo(0.08, 0.3, 0.012, 0.06); s.lineTo(-0.01, 0.06);
    add(blade(s, 0.004, steel)); tip = new THREE.Vector3(0, 0.36, 0.2);
  } else if (id === 'lancia') {
    cyl(0.015, 1.9, wood, 0.35);
    const h = add(new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.26, 4), steel)); h.position.y = 1.43; h.scale.z = 0.35;
    tip = new THREE.Vector3(0, 1.56, 0);
  } else if (id === 'arco') {
    const arc = add(new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.012, 6, 30, 2.1), wood));
    arc.rotation.set(0, Math.PI / 2, Math.PI - 1.05); arc.position.z = -0.52;
    const str = add(new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 1.08, 4), new THREE.MeshBasicMaterial({ color: 0xcfc4b0 })));
    str.position.z = -0.21;
    cyl(0.02, 0.12, leather, 0);
    tip = new THREE.Vector3(0, 0, 0.1);
  } else if (id === 'fionda') {
    const cord = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1 });
    for (const x of [-0.02, 0.02]) { const c = add(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.4, 4), cord)); c.position.set(x, -0.2, 0); }
    const pouch = add(new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), leather)); pouch.position.y = -0.4;
    tip = new THREE.Vector3(0, -0.4, 0);
  }
  grp.userData.tip = tip;
  grp.userData.blades = [steel];
  return grp;
}

function makeArrow() {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.75, 6), MAT.wood());
  shaft.rotation.x = Math.PI / 2; g.add(shaft);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.07, 4), MAT.steel());
  head.rotation.x = Math.PI / 2; head.position.z = 0.4; g.add(head);
  const fl = new THREE.MeshStandardMaterial({ color: 0x5a1010, side: THREE.DoubleSide, roughness: 1 });
  for (let i = 0; i < 3; i++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.1), fl); f.position.z = -0.32; f.rotation.set(0, 0, (i * Math.PI * 2) / 3); f.translateX(0.015); f.rotation.y = Math.PI / 2; g.add(f); }
  g.traverse((m) => { m.castShadow = true; });
  return g;
}

// ---------- coreografie per arma ----------
// strikes: colpi in sequenza (l'ultimo uccide); hitAt è l'istante d'impatto dentro la clip;
// reach: distanza tra i due corpi; wound: osso da cui esce il sangue.
const PLANS = {
  coltello: { reach: 0.86, wound: 'spine', strikes: [{ clip: 'Punch_Jab', hitAt: 0.2, react: 'Hit_Chest' }, { clip: 'Punch_Cross', hitAt: 0.25, react: 'Hit_Chest' }, { clip: 'Punch_Cross', hitAt: 0.25 }] },
  ascia: { reach: 1.05, wound: 'neck', strikes: [{ clip: 'Sword_Attack', hitAt: 0.42 }] },
  falcetto: { reach: 0.95, wound: 'neck', strikes: [{ clip: 'Sword_Attack', hitAt: 0.42, react: 'Hit_Head' }, { clip: 'Sword_Attack', hitAt: 0.42 }] },
  lancia: { reach: 1.75, wound: 'spine', strikes: [{ clip: 'Punch_Cross', hitAt: 0.24 }] },
  mani: { reach: 0.72, wound: 'head', strikes: [{ clip: 'Punch_Jab', hitAt: 0.19, react: 'Hit_Head' }, { clip: 'Punch_Cross', hitAt: 0.25, react: 'Hit_Head' }, { clip: 'Punch_Cross', hitAt: 0.25 }] },
  arco: { ranged: 'arrow', wound: 'spine', dist: 9 },
  fionda: { ranged: 'stone', wound: 'head', dist: 7 },
};

// riferimento per orientare le armi nella mano: nella posa di mira il braccio è teso in avanti
const GRIP = {
  coltello: { up: [0, -0.25, 1], fwd: [0, 1, 0.2] },
  ascia: { up: [0, 1, 0.35], fwd: [0, -0.3, 1] },
  falcetto: { up: [0, 1, 0.3], fwd: [0, -0.3, 1] },
  lancia: { up: [0, 0.05, 1], fwd: [0, 1, 0] },
  arco: { up: [0, 1, 0], fwd: [0, 0, 1] },
  fionda: { up: [0, 1, 0], fwd: [0, 0, 1] },
};

// ---------- personaggio ----------
function makeCharacter(gltf, { skin, cloth }) {
  const root = SkeletonUtils.clone(gltf.scene);
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    const name = o.material?.name;
    o.material = name === 'M_Joints'
      ? new THREE.MeshStandardMaterial({ color: cloth, roughness: 0.75, metalness: 0.05 })
      : new THREE.MeshPhysicalMaterial({ color: skin, roughness: 0.55, metalness: 0, sheen: 0.4, sheenColor: new THREE.Color(0x552222), clearcoat: 0.15, clearcoatRoughness: 0.6 });
  });
  const mixer = new THREE.AnimationMixer(root);
  const clips = Object.fromEntries(gltf.animations.map((a) => [a.name, a]));
  const bone = (n) => root.getObjectByName(n);
  const ch = {
    root, mixer,
    bones: { hand: bone('DEF-handR'), handL: bone('DEF-handL'), head: bone('DEF-head'), neck: bone('DEF-neck'), spine: bone('DEF-spine003'), hips: bone('DEF-hips') },
    current: null,
    play(name, { fade = 0.12, loop = true, speed = 1, from = 0 } = {}) {
      const a = mixer.clipAction(clips[name]);
      a.reset();
      a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      a.clampWhenFinished = !loop;
      a.timeScale = speed;
      a.time = from;
      a.enabled = true;
      a.setEffectiveWeight(1);
      if (ch.current && ch.current !== a) a.crossFadeFrom(ch.current, fade, false);
      a.play();
      ch.current = a;
      return a;
    },
    world(b) { return ch.bones[b].getWorldPosition(new THREE.Vector3()); },
  };
  return ch;
}

// mette l'arma nella mano destra con l'orientamento voluto, calcolato nella posa di mira
function attachWeapon(ch, weapon, gltf, id) {
  const ref = gltf.animations.find((a) => a.name === 'Pistol_Aim_Neutral');
  const a = ch.mixer.clipAction(ref); a.reset().play(); ch.mixer.update(0); ch.root.updateMatrixWorld(true);
  const hand = ch.bones.hand;
  const hq = hand.getWorldQuaternion(new THREE.Quaternion());
  const hp = hand.getWorldPosition(new THREE.Vector3());
  const finger = new THREE.Vector3(0, 1, 0).applyQuaternion(hq);
  const grip = hp.clone().addScaledVector(finger, 0.075);
  const rootInv = new THREE.Quaternion().copy(ch.root.quaternion).invert();
  const g = GRIP[id] || GRIP.ascia;
  const up = new THREE.Vector3(...g.up).normalize().applyQuaternion(ch.root.quaternion);
  const fw = new THREE.Vector3(...g.fwd).normalize().applyQuaternion(ch.root.quaternion);
  const x = new THREE.Vector3().crossVectors(up, fw).normalize();
  const z = new THREE.Vector3().crossVectors(x, up).normalize();
  const m = new THREE.Matrix4().makeBasis(x, up, z).setPosition(grip);
  const local = new THREE.Matrix4().copy(hand.matrixWorld).invert().multiply(m);
  local.decompose(weapon.position, weapon.quaternion, weapon.scale);
  hand.add(weapon);
  a.stop();
  void rootInv;
}

// ---------- suono sintetizzato ----------
function makeSound(ctx) {
  if (!ctx) return null;
  try { if (ctx.state === 'suspended') ctx.resume(); } catch { /* niente */ }
  const out = ctx.createGain(); out.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6;
  out.connect(comp); comp.connect(ctx.destination);
  // riverbero con risposta all'impulso generata
  const rev = ctx.createConvolver();
  const len = ctx.sampleRate * 2.4;
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
  rev.buffer = ir;
  const revGain = ctx.createGain(); revGain.gain.value = 0.35; rev.connect(revGain); revGain.connect(out);
  const noise = (() => { const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; })();
  const nodes = [];
  const bus = (wet = true) => { const g = ctx.createGain(); g.connect(out); if (wet) g.connect(rev); return g; };
  const env = (g, at, a, peak, d) => { g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(peak, at + a); g.gain.exponentialRampToValueAtTime(0.0001, at + a + d); };
  const noiseHit = ({ at = 0, type = 'lowpass', f = 800, f2, q = 1, peak = 0.6, a = 0.005, d = 0.2, wet = true, rate = 1 }) => {
    const t = ctx.currentTime + at;
    const s = ctx.createBufferSource(); s.buffer = noise; s.playbackRate.value = rate;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + a + d);
    const g = ctx.createGain(); env(g, t, a, peak, d);
    s.connect(fl); fl.connect(g); g.connect(bus(wet));
    s.start(t, Math.random()); s.stop(t + a + d + 0.05);
  };
  const tone = ({ at = 0, type = 'sine', f = 60, f2, peak = 0.7, a = 0.004, d = 0.5, wet = false }) => {
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d);
    const g = ctx.createGain(); env(g, t, a, peak, d);
    o.connect(g); g.connect(bus(wet)); o.start(t); o.stop(t + a + d + 0.05);
  };
  // tappeto cupo continuo
  const drone = (() => {
    const g = ctx.createGain(); g.gain.value = 0.0001; g.connect(out);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220; lp.connect(g);
    for (const f of [41.2, 41.7, 61.8]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start(); nodes.push(o); }
    g.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + 1.2);
    return g;
  })();
  return {
    step() { noiseHit({ type: 'lowpass', f: 300, peak: 0.25, d: 0.08, wet: false }); },
    heart() { tone({ f: 55, f2: 38, peak: 0.5, d: 0.16 }); tone({ at: 0.18, f: 50, f2: 35, peak: 0.35, d: 0.14 }); },
    whoosh(len = 0.35) { noiseHit({ type: 'bandpass', f: 300, f2: 2600, q: 2.5, peak: 0.45, a: len * 0.6, d: len * 0.4 }); },
    twang() { tone({ type: 'triangle', f: 180, f2: 120, peak: 0.25, d: 0.35, wet: true }); noiseHit({ type: 'highpass', f: 3000, peak: 0.2, d: 0.05 }); },
    flyby(len) { noiseHit({ type: 'bandpass', f: 900, f2: 300, q: 4, peak: 0.3, a: len * 0.8, d: len * 0.2 }); },
    // entrata nel rallentatore: risucchio grave
    slow() { noiseHit({ type: 'lowpass', f: 2400, f2: 120, peak: 0.5, a: 0.3, d: 0.9, rate: 0.5 }); tone({ type: 'sawtooth', f: 90, f2: 30, peak: 0.25, a: 0.2, d: 1.6, wet: true }); },
    impact(heavy = 1) {
      tone({ f: 85, f2: 28, peak: 0.95 * heavy, d: 0.9 });
      noiseHit({ type: 'lowpass', f: 1600, f2: 200, peak: 0.9 * heavy, d: 0.3 });
      // ossa che si spezzano: schiocchi secchi ravvicinati
      for (let i = 0; i < 6; i++) noiseHit({ at: 0.01 + i * rnd(0.012, 0.035), type: 'bandpass', f: rnd(1800, 4200), q: 6, peak: rnd(0.3, 0.6) * heavy, a: 0.001, d: rnd(0.015, 0.04) });
      // carne: tonfo umido
      noiseHit({ at: 0.02, type: 'bandpass', f: 420, f2: 160, q: 3, peak: 0.7 * heavy, a: 0.01, d: 0.35, rate: 0.6 });
    },
    squirt(at = 0) { noiseHit({ at, type: 'bandpass', f: rnd(500, 900), f2: 250, q: 5, peak: 0.25, a: 0.02, d: 0.25, rate: 0.7 }); },
    splash(at = 0) { noiseHit({ at, type: 'bandpass', f: 1200, f2: 400, q: 2, peak: 0.25, a: 0.005, d: 0.18 }); },
    thud() { tone({ f: 70, f2: 30, peak: 0.8, d: 0.6 }); noiseHit({ type: 'lowpass', f: 500, f2: 120, peak: 0.6, d: 0.4 }); },
    // il legno dell'arco che si carica: scricchiolii sempre più fitti e acuti
    creak(len = 0.9) { for (let i = 0; i < 14; i++) { const k = i / 13; noiseHit({ at: len * Math.sqrt(k), type: 'bandpass', f: 380 + k * 900, q: 12, peak: 0.05 + k * 0.08, a: 0.004, d: 0.05, wet: false, rate: 0.6 }); } },
    // vento che sale mentre si precipita
    fall(len = 4) {
      const t = ctx.currentTime;
      const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
      const fl = ctx.createBiquadFilter(); fl.type = 'bandpass'; fl.Q.value = 0.8; fl.frequency.setValueAtTime(300, t); fl.frequency.exponentialRampToValueAtTime(1400, t + len);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.45, t + len * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      s.connect(fl); fl.connect(g); g.connect(bus(true)); s.start(t); s.stop(t + len + 0.05); nodes.push(s);
    },
    gurgle() { for (let i = 0; i < 5; i++) noiseHit({ at: i * rnd(0.12, 0.2), type: 'bandpass', f: rnd(250, 500), q: 8, peak: 0.12, a: 0.02, d: 0.1, rate: 0.5 }); },
    stop() {
      const t = ctx.currentTime;
      drone.gain.cancelScheduledValues(t); drone.gain.setValueAtTime(Math.max(0.0001, drone.gain.value), t); drone.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      setTimeout(() => { nodes.forEach((n) => { try { n.stop(); } catch { /* già fermo */ } }); out.disconnect(); }, 900);
    },
  };
}

// ---------- sangue ----------
function makeBlood(scene, tex) {
  const MAX = 1600;
  const geo = new THREE.SphereGeometry(1, 6, 5);
  const mat = new THREE.MeshPhysicalMaterial({ color: 0x8a000c, roughness: 0.3, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.3, emissive: 0x480004, envMapIntensity: 0.25 });
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; mesh.castShadow = true;
  scene.add(mesh);
  const drops = [];
  // nebbia rossa finissima
  const MIST = 500;
  const mistGeo = new THREE.BufferGeometry();
  const mpos = new Float32Array(MIST * 3);
  const malpha = new Float32Array(MIST);
  mistGeo.setAttribute('position', new THREE.BufferAttribute(mpos, 3));
  mistGeo.setAttribute('alpha', new THREE.BufferAttribute(malpha, 1));
  const mistMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: tex.dot }, size: { value: 22 } },
    vertexShader: 'attribute float alpha; varying float va; uniform float size; void main(){ va=alpha; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=size*(1.+ (1.-alpha)*2.)/-mv.z; gl_Position=projectionMatrix*mv; }',
    fragmentShader: 'uniform sampler2D map; varying float va; void main(){ float a=texture2D(map,gl_PointCoord).a*va*.45; if(a<.01) discard; gl_FragColor=vec4(.5,.0,.02,a); }',
    transparent: true, depthWrite: false,
  });
  const mist = new THREE.Points(mistGeo, mistMat); mist.frustumCulled = false; scene.add(mist);
  const mists = [];
  // chiazze a terra
  const splatMat = new THREE.MeshStandardMaterial({ map: tex.splat, transparent: true, depthWrite: false, roughness: 0.12, metalness: 0, color: 0xffffff, emissive: 0xffffff, emissiveMap: tex.splat, emissiveIntensity: 0.55, envMapIntensity: 1.2, polygonOffset: true, polygonOffsetFactor: -2 });
  const splatGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const splats = [];
  let layer = 0;
  const addSplat = (x, z, size, grow = 0) => {
    if (splats.length > 260 && !grow) return null;
    const m = new THREE.Mesh(splatGeo, splatMat);
    m.position.set(x, grow ? 0.016 : 0.004 + (layer++ % 50) * 0.0002, z);
    m.rotation.y = rnd(0, 7);
    m.scale.setScalar(grow ? 0.01 : size);
    m.userData = { size, grow };
    m.receiveShadow = true;
    scene.add(m); splats.push(m);
    return m;
  };
  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const tmp = new THREE.Vector3();
  return {
    // fiotto: n gocce da p lungo la direzione dir con apertura spread
    burst(p, dir, { n = 80, speed = 5, spread = 0.5, size = 0.012, mistN = 40 } = {}) {
      for (let i = 0; i < n && drops.length < MAX; i++) {
        const v = dir.clone().normalize().multiplyScalar(speed * rnd(0.35, 1.2));
        v.x += rnd(-1, 1) * spread * speed; v.y += rnd(-0.4, 1) * spread * speed; v.z += rnd(-1, 1) * spread * speed;
        drops.push({ p: p.clone().add(new THREE.Vector3(rnd(-0.03, 0.03), rnd(-0.03, 0.03), rnd(-0.03, 0.03))), v, s: size * rnd(0.4, 1.8), life: 0 });
      }
      for (let i = 0; i < mistN; i++) {
        const v = dir.clone().normalize().multiplyScalar(speed * rnd(0.1, 0.5));
        v.x += rnd(-1, 1) * 0.8; v.y += rnd(-0.3, 1) * 0.8; v.z += rnd(-1, 1) * 0.8;
        if (mists.length < MIST) mists.push({ p: p.clone(), v, life: 0, max: rnd(0.6, 1.6) });
      }
    },
    pool(x, z, size) { return addSplat(x, z, size, 0.7); },
    update(dt) {
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        d.v.y -= 9.8 * dt; d.v.multiplyScalar(1 - 0.4 * dt);
        d.p.addScaledVector(d.v, dt); d.life += dt;
        if (d.p.y <= 0.01) { if (Math.random() < 0.35) addSplat(d.p.x, d.p.z, d.s * rnd(7, 15)); drops.splice(i, 1); }
      }
      for (let i = 0; i < drops.length; i++) {
        const d = drops[i];
        const sp = d.v.length();
        dummy.position.copy(d.p);
        dummy.quaternion.setFromUnitVectors(up, tmp.copy(d.v).normalize());
        dummy.scale.set(d.s, d.s * (1 + Math.min(3, sp * 0.3)), d.s);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.count = drops.length;
      mesh.instanceMatrix.needsUpdate = true;
      for (let i = mists.length - 1; i >= 0; i--) {
        const m = mists[i]; m.life += dt; m.v.multiplyScalar(1 - 2.2 * dt); m.v.y -= 0.6 * dt; m.p.addScaledVector(m.v, dt);
        if (m.life > m.max) mists.splice(i, 1);
      }
      for (let i = 0; i < MIST; i++) {
        const m = mists[i];
        if (m) { mpos[i * 3] = m.p.x; mpos[i * 3 + 1] = m.p.y; mpos[i * 3 + 2] = m.p.z; malpha[i] = 1 - m.life / m.max; } else malpha[i] = 0;
      }
      mistGeo.attributes.position.needsUpdate = true; mistGeo.attributes.alpha.needsUpdate = true;
      for (const s of splats) if (s.userData.grow) { const k = Math.min(s.userData.size, s.scale.x + dt * s.userData.grow); s.scale.setScalar(k); }
    },
  };
}

// ---------- arena ----------
function buildArena(scene, tex, { cliff = false } = {}) {
  const E = SCENES.CLIFF_X; // orlo del burrone, se c'è
  scene.background = new THREE.Color(0x14070a);
  scene.fog = new THREE.FogExp2(0x1c1214, 0.045);
  // cielo: cupola con sfumatura dal rosso all'orizzonte al nero
  const sky = new THREE.Mesh(new THREE.SphereGeometry(80, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vp; void main(){ vp=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 vp; void main(){ float h=clamp(vp.y,0.,1.); vec3 c=mix(vec3(.36,.13,.09),vec3(.02,.025,.05),pow(h,.4)); c+=vec3(.45,.2,.1)*pow(max(0.,1.-abs(vp.y-0.03)*9.),3.)*.6; c*=smoothstep(-.3,-.02,vp.y); gl_FragColor=vec4(c,1.); }',
  }));
  scene.add(sky);
  // ambiente riflesso (metallo delle armi, sangue lucido): il cielo stesso più due pannelli di luce
  if (!tex.env) {
    const es = new THREE.Scene();
    es.add(sky.clone());
    const panel = (c, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(30, 12), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); };
    panel(0xff8060, 0, 6, -40); panel(0x8090c0, -30, 25, 20); panel(0x403030, 30, 10, 30);
    tex.env = new THREE.PMREMGenerator(tex.renderer).fromScene(es, 0.02).texture;
  }
  scene.environment = tex.env;
  scene.environmentIntensity = 0.6;
  const groundMat = new THREE.MeshStandardMaterial({ map: tex.ground, roughness: 0.95, metalness: 0, color: 0xb89a84 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(cliff ? 70 : 140, 140), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  if (cliff) {
    // il terreno finisce all'orlo: sotto c'è una parete di roccia che sprofonda nel buio
    ground.position.x = E - 35;
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x3a2e28, roughness: 1, flatShading: true, vertexColors: true, envMapIntensity: 0 }); // niente riflessi del cielo: la parete deve sparire nel buio
    const wallGeo = (w, h, top = 0) => {
      const g = new THREE.PlaneGeometry(w, h, 60, 40);
      const p = g.attributes.position;
      const col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        p.setZ(i, Math.sin(p.getX(i) * 1.7) * 0.25 + Math.sin(p.getY(i) * 2.3 + p.getX(i)) * 0.2 + Math.random() * 0.15);
        // la roccia si spegne con la profondità: più giù è solo buio
        const k = Math.pow(Math.max(0, 1 + (p.getY(i) + h / 2 - (h - top)) / 9), 1.6);
        col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k;
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.computeVertexNormals();
      return g;
    };
    const wall = new THREE.Mesh(wallGeo(140, 90), wallMat);
    wall.rotation.y = Math.PI / 2; wall.position.set(E + 0.12, -45, 0); wall.receiveShadow = true; scene.add(wall);
    const far = new THREE.Mesh(wallGeo(140, 95, 2.5), wallMat);
    far.rotation.y = -Math.PI / 2; far.position.set(E + 16, -45 + 2.5, 0); scene.add(far);
    const plateau = new THREE.Mesh(new THREE.PlaneGeometry(60, 140), groundMat);
    plateau.rotation.x = -Math.PI / 2; plateau.position.set(E + 46, 2.5, 0); scene.add(plateau);
    // il fondo: nero assoluto
    const pit = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    pit.rotation.x = -Math.PI / 2; pit.position.y = -88; scene.add(pit);
    // sassi sull'orlo
    for (let i = 0; i < 18; i++) { const r = 0.05 + Math.random() * 0.18; const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), new THREE.MeshStandardMaterial({ color: 0x3a312c, roughness: 0.9, flatShading: true })); m.position.set(E - 0.15 - Math.random() * 0.6, r * 0.3, (Math.random() - 0.5) * 9); m.castShadow = true; scene.add(m); }
  }
  // alberi spogli e rocce tutt'intorno, lasciando libera la striscia dove si combatte
  const bark = new THREE.MeshStandardMaterial({ color: 0x120a08, roughness: 1 });
  const rock = new THREE.MeshStandardMaterial({ color: 0x2b2522, roughness: 0.9, flatShading: true });
  const rand = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  for (let i = 0; i < 70; i++) {
    const a = rand() * Math.PI * 2, d = 9 + rand() * 30;
    const x = Math.cos(a) * d, z = Math.sin(a) * d - 6;
    if (Math.abs(z) < 4 && Math.abs(x) < 14) continue;
    if (cliff && x > E - 1 && x < E + 17) continue;
    const h = 4 + rand() * 6;
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.22, h, 6), bark); tr.position.set(x, h / 2, z); tr.rotation.z = (rand() - 0.5) * 0.2; tr.castShadow = true; scene.add(tr);
    for (let b = 0; b < 4; b++) { const bl = 1 + rand() * 1.8; const br = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.07, bl, 5), bark); br.position.set(x, h * (0.45 + rand() * 0.45), z); br.rotation.set(rand() - 0.5, rand() * 6, 0.7 + rand() * 0.6); br.translateY(bl / 2); scene.add(br); }
  }
  for (let i = 0; i < 40; i++) {
    const x = (rand() - 0.5) * 40, z = (rand() - 0.5) * 30 - 3;
    if (Math.abs(z) < 2.2 && Math.abs(x) < 11) continue;
    if (cliff && x > E - 0.6) continue;
    const r = 0.15 + rand() * 0.9;
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), rock); m.position.set(x, r * 0.35, z); m.rotation.set(rand() * 3, rand() * 3, rand() * 3); m.scale.y = 0.6; m.castShadow = m.receiveShadow = true; scene.add(m);
  }
  // il Monolite all'orizzonte con la sua venatura rossa
  const mono = new THREE.Mesh(new THREE.BoxGeometry(3, 26, 3), new THREE.MeshStandardMaterial({ color: 0x050304, roughness: 0.4, metalness: 0.6 }));
  mono.position.set(cliff ? 24 : 6, cliff ? 15.5 : 13, -45); scene.add(mono);
  const vein = new THREE.Mesh(new THREE.BoxGeometry(0.12, 26, 3.05), new THREE.MeshBasicMaterial({ color: 0xff2a10, fog: false }));
  vein.position.copy(mono.position); scene.add(vein);
  // cenere che fluttua
  const N = 700, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 24; pos[i * 3 + 1] = Math.random() * 6; pos[i * 3 + 2] = (Math.random() - 0.5) * 16; }
  const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const ash = new THREE.Points(ag, new THREE.PointsMaterial({ map: tex.dot, color: 0xff9a70, size: 0.05, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(ash);
  // luci: luna fredda che proietta le ombre, controluce rosso, torcia calda che tremola
  scene.add(new THREE.HemisphereLight(0x5a5560, 0x1a140e, 0.8));
  const moon = new THREE.DirectionalLight(0xc4ccff, 2.4);
  moon.position.set(-6, 10, 7); moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048); moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.02;
  Object.assign(moon.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
  scene.add(moon); scene.add(moon.target);
  const rim = new THREE.SpotLight(0xff3a1c, 28, 30, 0.6, 0.6, 1.6); rim.position.set(2, 4, -7); scene.add(rim); scene.add(rim.target);
  const torch = new THREE.PointLight(0xff8a40, 5, 12, 1.8); torch.position.set(-2.5, 1.6, 2.5); scene.add(torch);
  return { ash, torch, rim, moon };
}

// ---------- effetti finali: grana, vignettatura, aberrazione, colori sbiaditi tranne il rosso ----------
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, aberr: { value: 0 }, flash: { value: 0 }, sat: { value: 0.7 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, aberr, flash, sat; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec2 d = (vUv-.5);
      float a = aberr*.006 + .001;
      vec3 c = vec3(texture2D(tDiffuse, vUv - d*a).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv + d*a).b);
      float l = dot(c, vec3(.299,.587,.114));
      float red = smoothstep(1.5, 2.6, c.r / (max(c.g, c.b) + .015)) * smoothstep(.01, .06, c.r);
      c = mix(vec3(l), c, clamp(sat + red*.6, 0., 1.15));
      c = (c - .5) * 1.12 + .5;
      c *= smoothstep(0., .012, l); // il nero vero (il fondo del burrone) resta nero anche dopo il tone mapping
      c *= 1. - dot(d, d) * 1.55;
      c += (h(vUv*vec2(1600.,900.) + time) - .5) * (.012 + .09 * l); // grana più leggera nel buio: il nero resta nero
      c = mix(c, vec3(1., .12, .08), flash*.55);
      gl_FragColor = vec4(c, 1.);
    }`,
};

// ---------- filmato ----------
export function playBrutalCam(box, opts) {
  const runId = (box.dataset.run = String(Number(box.dataset.run || 0) + 1));
  return Promise.race([
    loadModel(),
    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 6000)),
  ]).then((gltf) => {
    if (box.dataset.run !== runId) return undefined;
    const { renderer } = getShared();
    if (!renderer.getContext()) throw new Error('webgl');
    return run3d(box, opts, gltf, runId);
  }).catch(async (err) => {
    console.warn('Filmato 3D non disponibile, uso la versione 2D:', err?.message || err);
    if (box.dataset.run !== runId) return undefined;
    const m = await import('./brutalcam2d.js');
    return m.playBrutalCam(box, opts);
  });
}

// ---------- arco: impugnatura, incocco, trazione fino al viso, rilascio ----------
// L'arco è costruito con le punte in posizioni note, così la corda (due segmenti fino alla cocca)
// segue davvero la mano che tende. Il braccio dell'arco e quello che tende sono guidati dalla cinematica inversa.
function makeBowRig(K, wpn, scene, snd, at, { shot }) {
  const { reach, arm, bone, wpos, rotWorld, stretch } = SCENES;
  const V3 = THREE.Vector3;
  const D = new V3(1, 0, 0); // direzione di tiro
  const UP = new V3(0, 1, 0);
  K.root.rotation.y = Math.PI / 2 + 0.7; // di fianco, spalla dell'arco verso il bersaglio
  const bowG = new THREE.Group();
  scene.add(bowG);
  const L = 0.68, BACK = 0.16; // mezza lunghezza e curvatura dei flettenti (verso l'arciere = +Z locale)
  const pts = [];
  for (let i = 0; i <= 20; i++) { const y = -L + (2 * L * i) / 20; const k = Math.abs(y) / L; pts.push(new V3(0, y, BACK * k * k - (k > 0.9 ? (k - 0.9) * 0.4 : 0))); }
  const wood = MAT.wood();
  const limb = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.012, 6), wood);
  limb.castShadow = true; bowG.add(limb);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.13, 8), MAT.leather()); bowG.add(grip);
  const strMat = new THREE.MeshBasicMaterial({ color: 0xd8ccb4 });
  const strA = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 1, 4), strMat);
  const strB = strA.clone();
  scene.add(strA, strB);
  const arrow = makeArrow(); arrow.visible = false; scene.add(arrow);
  if (wpn) wpn.userData.blades = [wood];
  const RA = arm(K, 'R'), LA = arm(K, 'L');
  const neck = bone(K, 'DEF-neck'), head = bone(K, 'DEF-head');
  const N0 = 0.72, N1 = 1.0, D0 = 1.05, D1 = 1.95; // incocco e trazione
  let released = false;
  at(D0, () => snd?.creak(D1 - D0));
  at(N0 + 0.1, () => snd?.whoosh(0.15));
  const pts3 = { nock: new V3(), G: new V3(), head: new V3(), top: new V3(), bottom: new V3() };
  const tmp = new V3();
  return {
    pts: pts3,
    release() { released = true; arrow.visible = false; },
    arrowPos() { return arrow.position.clone(); },
    post(t) {
      const aimW = ease(seg(t, 0.35, 0.95));
      rotWorld(neck, UP, -0.5 * aimW); // lo sguardo va al bersaglio
      rotWorld(head, UP, -0.15 * aimW);
      const sR = wpos(bone(K, 'DEF-upper_armR'));
      const G = sR.clone().addScaledVector(D, 0.62).add(new V3(0, 0.02, -0.06));
      const low = wpos(bone(K, 'DEF-hips')).add(new V3(0.2, 0.0, 0.28));
      reach(RA, low.lerp(G, aimW), 1);
      const hand = wpos(RA.eff);
      const fdir = hand.clone().sub(wpos(RA.chain[1])).normalize();
      bowG.position.copy(hand).addScaledVector(fdir, 0.06);
      // orientamento: verticale (appena inclinato) col dorso verso il bersaglio; a riposo pende in basso
      const up = new V3(0.55, -0.83, 0.1).lerp(new V3(0.04, 1, -0.12), aimW).normalize();
      const z = D.clone().multiplyScalar(-1).addScaledVector(up, D.dot(up)).normalize();
      const x = new V3().crossVectors(up, z).normalize();
      bowG.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, up, z));
      // quanto è tesa la corda
      const s = t - shot;
      const draw = released ? 0 : ease(seg(t, D0, D1));
      bowG.scale.set(1, 1 - 0.05 * draw, 1 + 0.85 * draw);
      bowG.updateMatrixWorld(true);
      const top = bowG.localToWorld(new V3(0, L, BACK - 0.04));
      const bottom = bowG.localToWorld(new V3(0, -L, BACK - 0.04));
      const rest = top.clone().add(bottom).multiplyScalar(0.5);
      const hp = wpos(head);
      const anchor = new V3(hp.x - 0.02, lerp(hp.y - 0.1, rest.y, 0.35), rest.z); // all'angolo della bocca
      const fullDraw = rest.clone().sub(anchor).length();
      let nock;
      if (released) nock = rest.clone().addScaledVector(D, 0.035 * Math.sin(s * 70) * Math.exp(-s * 14)); // la corda vibra
      else nock = rest.clone().addScaledVector(rest.clone().sub(anchor).normalize(), -fullDraw * draw);
      // mano che tende: a riposo lungo il fianco, poi alla corda, poi indietro fino al viso
      let w = 0, target = nock.clone().addScaledVector(D, -0.05).add(new V3(0, -0.02, 0));
      if (!released) w = ease(seg(t, N0, N1));
      else {
        const back = anchor.clone().addScaledVector(D, -0.16).add(new V3(0, 0.05, 0.04));
        target = anchor.clone().lerp(back, ease(seg(s, 0, 0.12)));
        w = 1 - ease(seg(s, 0.9, 1.5));
      }
      if (t < N0 + 0.3 && !released) target = wpos(LA.eff).lerp(target, ease(seg(t, N0, N1)));
      reach(LA, target, w);
      stretch(strA, top, nock); stretch(strB, nock, bottom);
      // la freccia incoccata
      if (!released && t > N0 + 0.12) {
        const dir = tmp.copy(G).sub(nock).normalize();
        arrow.visible = true;
        arrow.position.copy(nock).addScaledVector(dir, 0.37);
        arrow.quaternion.setFromUnitVectors(new V3(0, 0, 1), dir);
      }
      pts3.nock.copy(nock); pts3.G.copy(G); pts3.head.copy(hp); pts3.top.copy(top); pts3.bottom.copy(bottom);
    },
  };
}

// biomi con strapiombi: lì l'uccisione a mani nude diventa una spinta nel burrone
const CLIFF_PLACES = new Set(['picchi', 'canyon', 'ghiaccio']);
const CUSTOM = new Set(['coltello', 'lancia', 'mani', 'dirupo']);

function run3d(box, { killer, victim, weapon, killerColor, victimColor, title, audio, step, onFrame, place, scene: forced, debug }, gltf, runId) {
  return new Promise((resolve) => {
    const S = getShared();
    const { renderer, tex } = S;
    const id = PLANS[weapon] ? weapon : 'mani';
    const P = PLANS[id];
    const sceneId = forced || (id === 'mani' && CLIFF_PLACES.has(place) ? 'dirupo' : id);
    box.innerHTML = `<div class="bc-bar top"></div><div class="bc-bar bottom"></div><div class="bc-flash"></div>
      <div class="bc-title">L'uccisione più feroce</div><div class="bc-names"><b style="color:${killerColor}">${killer}</b><span>su</span><b style="color:${victimColor}">${victim}</b></div>`;
    if (title) box.querySelector('.bc-title').textContent = title;
    box.prepend(renderer.domElement);
    const flashEl = box.querySelector('.bc-flash');
    const W = () => box.clientWidth || innerWidth, H = () => box.clientHeight || innerHeight;
    renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
    renderer.setSize(W(), H());

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, W() / H(), 0.05, 200);
    const arena = buildArena(scene, tex, { cliff: sceneId === 'dirupo' });
    const blood = makeBlood(scene, tex);
    const snd = makeSound(audio);

    const composer = new EffectComposer(renderer);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(W(), H());
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(W(), H()), 0.35, 0.6, 0.82));
    const grade = new ShaderPass(GradeShader);
    composer.addPass(grade);
    composer.addPass(new OutputPass());

    // i due tributi: pelle realistica, vestiti scuri tinti col colore del giocatore
    const tint = (hex, k) => new THREE.Color(hex || '#888').multiplyScalar(k);
    const K = makeCharacter(gltf, { skin: 0x9a8272, cloth: tint(killerColor, 0.5) });
    const V = makeCharacter(gltf, { skin: 0xa88c7a, cloth: tint(victimColor, 0.5) });
    scene.add(K.root, V.root);
    K.root.rotation.y = Math.PI / 2; // guarda verso +X
    V.root.rotation.y = -Math.PI / 2; // guarda verso -X
    const vx = 0.6;
    V.root.position.set(vx, 0, 0);
    const wpn = id === 'mani' || sceneId === 'dirupo' ? null : makeWeapon(id);
    if (wpn && id !== 'arco') attachWeapon(K, wpn, gltf, id);

    // effetti condivisi con le scene: scossa, aberrazione, lampo, schizzi sull'obiettivo
    const fx = {
      shake: 0, aberr: 0, flash: 0,
      lens(n = 6) {
        for (let i = 0; i < n; i++) {
          const d = document.createElement('div');
          d.className = 'bc-splat';
          const sz = rnd(4, 16);
          d.style.cssText = `left:${rnd(-5, 95)}%;top:${rnd(-5, 80)}%;width:${sz}vmin;height:${sz * rnd(0.7, 1.3)}vmin;animation-delay:${rnd(0, 0.15)}s;--rot:${rnd(0, 360)}deg`;
          box.appendChild(d);
        }
      },
    };
    // ---- costruzione della sequenza in tempo-scena ----
    const cues = [];
    const at = (t, fn) => cues.push({ t, fn });
    const out = { cam: new THREE.Vector3(), look: new THREE.Vector3() };
    if (debug?.expose) window.__bcScene = scene; // solo per le prove
    const C = CUSTOM.has(sceneId)
      ? SCENES[sceneId]({ K, V, at, blood, snd, fx, wpn, scene, box })
      : generic();
    cues.sort((a, b) => a.t - b.t);

    // ---- coreografia generica: corsa e colpi, oppure tiro a distanza ----
    function generic() {
    let kx0, kx1, runA, runB, H0; // posizione e tempi della corsa, istante del colpo mortale
    const woundBone = P.wound;
    let projectile = null;
    const strikes = [];
    if (!P.ranged) {
      kx1 = vx - P.reach; kx0 = kx1 - 6.5; runA = 0.35; runB = 1.95;
      let s = runB;
      P.strikes.forEach((st, i) => {
        const hit = s + st.hitAt;
        strikes.push({ ...st, start: s, hit, last: i === P.strikes.length - 1 });
        s = hit + (i === P.strikes.length - 2 ? 0.3 : 0.22);
      });
      H0 = strikes[strikes.length - 1].hit;
      K.root.position.set(kx0, 0, 0);
      K.play('Idle_Loop');
      V.play('Idle_Loop', { from: 0.8 });
      at(runA - 0.15, () => K.play('Sprint_Loop', { speed: 1.1 }));
      at(0.9, () => V.play(id === 'mani' ? 'Punch_Enter' : 'Sword_Idle', { loop: id !== 'mani', fade: 0.3 }));
      for (const st of strikes) {
        at(st.start, () => { K.play(st.clip, { loop: false, fade: 0.08 }); snd?.whoosh(st.last ? 0.45 : 0.25); });
        at(st.hit, () => hitFx(st));
      }
    } else {
      kx0 = kx1 = vx - P.dist; runA = runB = 0;
      K.root.position.set(kx0, 0, 0);
      K.play('Idle_Loop');
      V.play('Walk_Loop', { speed: 0.6 });
      V.root.rotation.y = 0; // la vittima cammina di lato, ignara
      at(1.2, () => { V.play('Idle_Loop', { fade: 0.4 }); });
      const shot = P.ranged === 'arrow' ? 2.6 : 2.15;
      const flight = P.ranged === 'arrow' ? 0.42 : 0.5;
      if (P.ranged === 'arrow') {
        at(0.4, () => K.play('Pistol_Aim_Neutral', { fade: 0.5 }));
        at(shot, () => { launch(); snd?.twang(); fx.shake = Math.max(fx.shake, 0.15); });
      } else {
        at(0.4, () => K.play('Sword_Idle', { fade: 0.4 }));
        at(shot - 0.42, () => { K.play('Sword_Attack', { loop: false, fade: 0.1 }); snd?.whoosh(0.4); });
        at(shot, launch);
      }
      at(1.6, () => { V.root.rotation.y = -Math.PI / 2; V.play('Idle_Loop', { fade: 0.2 }); });
      H0 = shot + flight;
      strikes.push({ hit: H0, last: true, react: null });
      at(H0, () => hitFx(strikes[0]));
      function launch() {
        projectile = P.ranged === 'arrow' ? makeArrow() : new THREE.Mesh(new THREE.DodecahedronGeometry(0.045, 1), new THREE.MeshStandardMaterial({ color: 0x6b625a, roughness: 0.9, flatShading: true }));
        const from = bow ? bow.arrowPos() : K.world('hand');
        if (bow) bow.release(); else from.y = Math.max(from.y, 1.3);
        projectile.userData = { from, t0: shot, t1: H0 };
        scene.add(projectile);
        snd?.flyby(flight / 0.3);
        if (wpn && P.ranged === 'stone') wpn.children.at(-1).visible = false;
      }
    }
    const END = H0 + 4.4;
    const bow = id === 'arco' ? makeBowRig(K, wpn, scene, snd, at, { shot: H0 - 0.42 }) : null;

    // ---- impatto: sangue, reazione, rallentatore, suono ----
    let wound = null, pulses = 0;
    const kdir = new THREE.Vector3(1, 0, 0); // dal killer alla vittima
    function hitFx(st) {
      const p = V.world(woundBone === 'head' ? 'head' : woundBone === 'neck' ? 'neck' : 'spine');
      if (woundBone === 'spine') p.y -= 0.05;
      const big = st.last;
      const dir = kdir.clone().add(new THREE.Vector3(0, 0.25, rnd(-0.4, 0.4)));
      blood.burst(p, dir, { n: big ? 280 : 70, speed: big ? 4.5 : 3, spread: big ? 0.45 : 0.35, size: big ? 0.008 : 0.006, mistN: big ? 120 : 35 });
      blood.burst(p, kdir.clone().multiplyScalar(-1).add(new THREE.Vector3(0, 0.6, 0)), { n: big ? 120 : 25, speed: 2.5, spread: 0.5, size: 0.006, mistN: big ? 50 : 10 });
      fx.shake = big ? 1 : 0.45;
      fx.aberr = big ? 1 : 0.4;
      fx.flash = big ? 1 : 0.35;
      snd?.impact(big ? 1.1 : 0.6);
      snd?.squirt(0.05);
      // l'arma si sporca
      if (wpn) for (const m of wpn.userData.blades) m.color.lerp(new THREE.Color(0x5a0505), big ? 0.7 : 0.35), (m.roughness = 0.15);
      // ferita: grumo scuro attaccato all'osso
      if (!wound) {
        const b = V.bones[woundBone === 'head' ? 'head' : woundBone === 'neck' ? 'neck' : 'spine'];
        wound = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshPhysicalMaterial({ color: 0x3a0003, roughness: 0.2, clearcoat: 1 }));
        b.attach(wound);
        wound.position.copy(b.worldToLocal(p.clone()));
        const s = 0.05 / b.getWorldScale(new THREE.Vector3()).x;
        wound.scale.set(s, s * 1.4, s * 0.5);
      } else wound.scale.multiplyScalar(1.25);
      if (projectile) { // la freccia (o il sasso) resta piantata
        const b = V.bones.spine;
        if (P.ranged === 'arrow') b.attach(projectile); else { projectile.userData.drop = true; }
      }
      if (!big) { V.play(st.react || 'Hit_Chest', { loop: false, fade: 0.04 }); return; }
      V.play(woundBone === 'head' || woundBone === 'neck' ? 'Hit_Head' : 'Hit_Chest', { loop: false, fade: 0.03, speed: 0.8 });
      pulses = 7;
    }
    at(H0 - 0.12, () => snd?.slow());
    at(H0 + 0.28, () => V.play('Death01', { loop: false, fade: 0.15, from: 0.45, speed: 1.05 }));
    at(H0 + 1.12, () => { snd?.thud(); fx.shake = Math.max(fx.shake, 0.35); const p = V.world('spine'); blood.burst(new THREE.Vector3(p.x, 0.1, p.z), new THREE.Vector3(0, 1, 0), { n: 30, speed: 1.4, spread: 0.8, size: 0.009, mistN: 10 }); snd?.splash(0.05); });
    at(H0 + 1.15, () => { const p = V.world(woundBone === 'spine' ? 'spine' : 'neck'); blood.pool(p.x, p.z, 1.9); snd?.gurgle(); });
    at(H0 + 1.5, () => { K.play(wpn ? 'Sword_Idle' : 'Idle_Loop', { fade: 0.5 }); });
    at(H0 + 1.7, () => box.classList.add('named'));
    // fiotti arteriosi a ogni battito
    for (let i = 0; i < 7; i++) at(H0 + 0.35 + i * 0.36, () => {
      if (pulses-- <= 0) return;
      const p = V.world(woundBone === 'head' ? 'head' : woundBone === 'neck' ? 'neck' : 'spine');
      const n = new THREE.Vector3(1, 0.9 - i * 0.12, rnd(-0.3, 0.3));
      blood.burst(p, n, { n: 70 - i * 7, speed: 3.2 - i * 0.3, spread: 0.16, size: 0.007, mistN: 14 });
      snd?.squirt();
    });
    // battito cardiaco che accelera prima del colpo
    for (let t = 0.2, gap = 0.75; t < H0 - 0.2; t += gap, gap = Math.max(0.42, gap * 0.9)) at(t, () => snd?.heart());

    // ---- velocità del tempo: rallentatore attorno al colpo mortale ----
    const speedAt = (t) => {
      if (P.ranged && t > H0 - (P.ranged === 'arrow' ? 0.42 : 0.5) && t < H0 - 0.08) return 0.32; // segue il proiettile
      if (t > H0 - 0.1 && t < H0 + 0.55) return 0.13;
      if (t >= H0 + 0.55 && t < H0 + 1.2) return lerp(0.13, 1, seg(t, H0 + 0.55, H0 + 1.2));
      if (!P.ranged && P.strikes.length > 1 && strikes.some((s) => !s.last && t > s.hit - 0.04 && t < s.hit + 0.12)) return 0.35;
      return 1;
    };

    // ---- inquadrature ----
    const look = new THREE.Vector3();
    const cam = new THREE.Vector3();
    const kp = () => K.root.position;
    function shotAt(t) {
      const kpos = kp();
      if (!P.ranged) {
        if (t < 1.45) { // carrellata laterale bassa che insegue la corsa
          const x = lerp(kpos.x, vx, 0.35);
          cam.set(x - 1.2 + t * 0.4, 0.75, 5.2 - t * 0.6); look.set(x + 0.4, 1.0, 0);
          return 40;
        }
        if (t < H0 - 0.1) { // da dietro la spalla della vittima, dal basso: l'assassino incombe
          cam.set(vx + 1.7, 1.3, -1.7); look.set(kpos.x, 1.3, 0);
          return 32;
        }
        if (t < H0 + 0.75) { // impatto al rallentatore: primo piano che gira attorno ai due
          const k = seg(t, H0 - 0.1, H0 + 0.75);
          const a = lerp(1.25, 0.35, ease(k));
          const c = new THREE.Vector3((kpos.x + vx) / 2 + 0.2, 1.3, 0);
          cam.set(c.x + Math.cos(a) * 2.1 - 0.6, 1.25 + k * 0.15, Math.sin(a) * 2.1); look.copy(c);
          return 30;
        }
      } else {
        const sh = H0 - (P.ranged === 'arrow' ? 0.42 : 0.5);
        if (bow) {
          const b = bow.pts;
          if (t < 0.95) { cam.set(kpos.x - 1.5, 1.55, 3.2 - t * 0.4); look.set(kpos.x + 3, 1.2, 0); return 42; } // l'arciere di tre quarti
          if (t < 1.95) { // primo piano: la mano incocca e tende la corda fino al viso
            const m = b.nock.clone().lerp(b.G, 0.45);
            cam.set(m.x - 0.05, m.y + 0.18, m.z + 1.75 - seg(t, 0.95, 1.95) * 0.35); look.copy(m); return 34;
          }
          if (t < sh) { // sopra la spalla, lungo la freccia, verso il bersaglio
            cam.set(b.head.x - 0.95, b.head.y + 0.22, b.head.z + 0.5); look.set(b.head.x + 7, b.head.y - 0.25, 0); return 30;
          }
        }
        if (t < 1.3) { cam.set(kpos.x - 1.4, 1.6, 3.4 - t * 0.4); look.set(kpos.x + 4, 1.2, 0); return 42; } // tiratore di tre quarti
        if (t < sh) { // primo piano basso sul tiratore che prende la mira
          cam.set(kpos.x + 1.4, 1.1, 1.0); look.set(kpos.x, 1.45, 0); return 32;
        }
        if (t < H0 - 0.08 && projectile) { // la camera insegue il proiettile
          const pp = projectile.position;
          cam.set(pp.x - 0.7, pp.y + 0.06, pp.z + 0.32); look.set(pp.x + 1.5, pp.y - 0.02, pp.z);
          return 30;
        }
        if (t < H0 + 0.75) { const c = V.world('spine'); cam.set(c.x - 1.3, 1.35, 1.4); look.copy(c); return 30; }
      }
      if (t < H0 + 1.75) { // la caduta, a livello del terreno
        const c = V.world('hips');
        cam.set(vx - 1.6, 0.4, 2.6); look.set(c.x + 0.2, 0.45, 0);
        return 36;
      }
      // dall'alto: il corpo nella pozza, l'assassino in piedi
      const k = ease(seg(t, H0 + 1.75, END));
      const c = V.world('spine');
      cam.set(c.x - 1.2 + k * 0.6, 1.5 + k * 1.0, c.z + 3.6 - k * 0.9); look.set(P.ranged ? c.x : lerp(c.x, kpos.x, 0.4), 0.4, c.z);
      return 38;
    }
    // corsa, proiettile in volo e spinta all'indietro dopo il colpo mortale
    function pre(t, dt) {
      if (!P.ranged) {
        const k = seg(t, runA, runB);
        K.root.position.x = lerp(kx0, kx1, k < 1 ? k * (0.85 + 0.15 * k) : 1);
        if (k > 0 && k < 1) { stepPhase += dt / 0.335; if (stepPhase >= 1) { stepPhase -= 1; snd?.step(); } }
      }
      if (t > H0) V.root.position.x = vx + 0.28 * ease(seg(t, H0, H0 + 0.6));
      if (projectile && projectile.parent === scene && !projectile.userData.drop) {
        const u = projectile.userData;
        const k = seg(t, u.t0, u.t1);
        const to = V.world('spine').add(new THREE.Vector3(-0.08, P.ranged === 'stone' ? 0.45 : 0.02, 0));
        const prev = projectile.position.clone();
        projectile.position.lerpVectors(u.from, to, k);
        projectile.position.y += Math.sin(k * Math.PI) * (P.ranged === 'stone' ? 0.35 : 0.12);
        if (P.ranged === 'arrow' && k > 0) projectile.lookAt(projectile.position.clone().add(projectile.position.clone().sub(prev).normalize()));
        else projectile.rotation.x += dt * 20;
      } else if (projectile?.userData.drop) { projectile.position.y = Math.max(0.04, projectile.position.y - dt * 3); }
    }
    let stepPhase = 0;
    return {
      END, speedAt, pre,
      post: bow ? (t) => bow.post(t) : null,
      focus: new THREE.Vector3(vx, 1, 0),
      shotAt(t, o) { const f = shotAt(t); o.cam.copy(cam); o.look.copy(look); return f; },
    };
    }

    // ---- ciclo ----
    let t = 0, last = performance.now(), done = false, ci = 0;
    const perf = { n: 0, sum: 0 };
    const tmpLook = new THREE.Vector3();
    const poseBones = [];
    for (const ch of [K, V]) ch.root.traverse((o) => { if (o.isBone) poseBones.push(o); });
    const poseSaved = poseBones.map((b) => b.quaternion.clone());
    const finish = () => {
      if (done) return; done = true;
      snd?.stop();
      box.classList.remove('show', 'named');
      setTimeout(() => {
        if (box.dataset.run === runId) box.innerHTML = '';
        scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && !o.material.map) o.material.dispose?.(); });
        composer.dispose?.();
      }, 450);
      resolve();
    };
    box.onclick = finish;
    const onResize = () => { renderer.setSize(W(), H()); composer.setSize(W(), H()); camera.aspect = W() / H(); camera.updateProjectionMatrix(); };
    addEventListener('resize', onResize, { once: true });

    const frame = (now) => {
      if (done || box.dataset.run !== runId) { if (!done) finish(); return; }
      const real = step || Math.min(0.05, (now - last) / 1000);
      // computer lento (es. portatile senza scheda grafica): dopo i primi fotogrammi si abbassa la risoluzione
      if (!step && perf.n < 40) {
        perf.n++; if (perf.n > 8) perf.sum += now - last;
        if (perf.n === 40 && perf.sum / 32 > 30 && renderer.getPixelRatio() > 1) { renderer.setPixelRatio(1); composer.setPixelRatio(1); onResize(); }
      }
      last = now;
      const sp = C.speedAt(t);
      const dt = real * sp;
      t += dt;
      while (ci < cues.length && cues[ci].t <= t) cues[ci++].fn();
      C.pre?.(t, dt);
      // le pose costruite sopra l'animazione vanno tolte prima di aggiornarla: il mixer riscrive
      // un osso solo quando il suo valore cambia, quindi su una posa ferma le correzioni si sommerebbero
      for (let i = 0; i < poseBones.length; i++) poseBones[i].quaternion.copy(poseSaved[i]);
      K.mixer.update(dt); V.mixer.update(dt);
      for (let i = 0; i < poseBones.length; i++) poseSaved[i].copy(poseBones[i].quaternion);
      scene.updateMatrixWorld();
      if (!debug?.noPost) C.post?.(t, dt); // pose costruite sopra l'animazione (mani, testa, arco)
      blood.update(dt);
      // cenere e torcia
      const ap = arena.ash.geometry.attributes.position;
      for (let i = 0; i < ap.count; i++) { let y = ap.getY(i) - dt * 0.15; if (y < 0) y = 6; ap.setY(i, y); ap.setX(i, ap.getX(i) + Math.sin(t + i) * dt * 0.05); }
      ap.needsUpdate = true;
      arena.torch.intensity = 4.5 + Math.sin(now * 0.013) * 0.8 + Math.random() * 1;
      arena.rim.target.position.set(C.focus.x - 0.5, 1, 0);
      arena.moon.target.position.set(C.focus.x - 1, 0, 0);
      // camera con mano libera e scossa
      let fov = C.shotAt(t, out);
      if (debug?.cam) { out.cam.set(...debug.cam); out.look.set(...debug.look); fov = debug.fov || 40; } // solo per le prove
      camera.fov = fov; camera.updateProjectionMatrix();
      const hand = 0.012;
      camera.position.copy(out.cam).add(new THREE.Vector3(Math.sin(now * 0.0011) * hand, Math.sin(now * 0.0017) * hand, Math.sin(now * 0.0013) * hand));
      tmpLook.copy(out.look);
      if (fx.shake > 0.001) {
        const a = fx.shake * fx.shake * 0.09;
        camera.position.add(new THREE.Vector3(rnd(-a, a), rnd(-a, a), rnd(-a, a)));
        tmpLook.add(new THREE.Vector3(rnd(-a, a), rnd(-a, a), 0));
        fx.shake = Math.max(0, fx.shake - real * 1.8);
      }
      camera.lookAt(tmpLook);
      fx.aberr = Math.max(0, fx.aberr - real * 1.2);
      fx.flash = Math.max(0, fx.flash - real * 5);
      flashEl.style.opacity = String(fx.flash * 0.6);
      grade.uniforms.time.value = now * 0.001 % 100;
      grade.uniforms.aberr.value = fx.aberr + (sp < 0.5 ? 0.35 : 0);
      grade.uniforms.flash.value = fx.flash * 0.4;
      grade.uniforms.sat.value = sp < 0.5 ? 0.45 : 0.7;
      composer.render(real);
      if (t >= C.END) { finish(); return; }
      if (onFrame) Promise.resolve(onFrame(t)).then(() => requestAnimationFrame(frame)); // solo per le prove
      else requestAnimationFrame(frame);
    };
    box.classList.add('show');
    requestAnimationFrame(frame);
  });
}

// carica in anticipo il modello, così il filmato parte senza attese
export function preloadBrutalCam() { loadModel().catch(() => {}); }
