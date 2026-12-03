// Terreno "dipinto" dell'arena: colori naturali, dettagli per bioma (alberi, rocce, acqua...)
// e un filtro SVG che aggiunge rilievo, bordi irregolari e grana. Si disegna una sola volta.

const NS = 'http://www.w3.org/2000/svg';

function el(name, attrs = {}, parent) {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

// generatore pseudo-casuale con seme: la mappa è sempre uguale
function mulberry(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BASE = {
  monolite: ['#5b5750', '#3d3a35'],
  bosco: ['#35603a', '#22442a'],
  foresta: ['#1f3d26', '#14291a'],
  fiume: ['#5c7a3e', '#43602d'],
  lago: ['#667e45', '#4a6233'],
  rovine: ['#7a705e', '#585042'],
  prati: ['#86a14c', '#6a8a3a'],
  canneto: ['#748c45', '#56702f'],
  grotte: ['#5e5a62', '#3f3c44'],
  picchi: ['#6e6259', '#4b4039'],
  palude: ['#4d5a36', '#343f25'],
  canyon: ['#b0603a', '#7d3c22'],
  ghiaccio: ['#cfe3ee', '#9ec1d4'],
};

export function terrainFilter(defs) {
  const f = el('filter', { id: 'terrainFx', x: 0, y: 0, width: 1000, height: 1000, filterUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' }, defs);
  el('feTurbulence', { type: 'fractalNoise', baseFrequency: 0.03, numOctaves: 2, seed: 4, result: 'warp' }, f);
  el('feDisplacementMap', { in: 'SourceGraphic', in2: 'warp', scale: 16, xChannelSelector: 'R', yChannelSelector: 'G', result: 'wobbly' }, f);
  el('feTurbulence', { type: 'fractalNoise', baseFrequency: 0.011, numOctaves: 5, seed: 11, result: 'height' }, f);
  const lt = el('feDiffuseLighting', { in: 'height', surfaceScale: 5, 'lighting-color': '#fff6e6', result: 'light' }, f);
  el('feDistantLight', { azimuth: 225, elevation: 48 }, lt);
  el('feComposite', { in: 'wobbly', in2: 'light', operator: 'arithmetic', k1: 1.25, k2: 0.12, k3: 0, k4: 0, result: 'lit' }, f);
  el('feTurbulence', { type: 'fractalNoise', baseFrequency: 0.8, numOctaves: 2, seed: 2, result: 'grain' }, f);
  el('feColorMatrix', { in: 'grain', type: 'saturate', values: 0, result: 'ggrain' }, f);
  el('feComposite', { in: 'lit', in2: 'ggrain', operator: 'arithmetic', k1: 0.22, k2: 0.88, k3: 0, k4: 0, result: 'grained' }, f);
  const ct = el('feComponentTransfer', { in: 'grained' }, f);
  el('feFuncA', { type: 'linear', slope: 0, intercept: 1 }, ct);

  // gradiente dell'acqua
  const w = el('radialGradient', { id: 'water', cx: '45%', cy: '40%', r: '65%' }, defs);
  el('stop', { offset: '0%', 'stop-color': '#3f86ad' }, w);
  el('stop', { offset: '70%', 'stop-color': '#1f5476' }, w);
  el('stop', { offset: '100%', 'stop-color': '#173f5a' }, w);
  const sw = el('radialGradient', { id: 'swampwater', cx: '50%', cy: '50%', r: '60%' }, defs);
  el('stop', { offset: '0%', 'stop-color': '#3d5a4a' }, sw);
  el('stop', { offset: '100%', 'stop-color': '#1f3329' }, sw);
}

export function drawTerrain(g, zones, geo, { C, R0, R1, R2, pt, annular }) {
  const rng = mulberry(1977);
  const R = (a, b) => a + rng() * (b - a);
  // punto casuale dentro un settore
  const inZone = (z, pad = 10) => {
    if (z.ring === 0) {
      const r = Math.sqrt(rng()) * (R0 - pad);
      const a = rng() * 360;
      return pt(r, a);
    }
    const [r1, r2] = z.ring === 1 ? [R0, R1] : [R1, R2];
    const a1 = z.ring === 1 ? z.idx * 60 : z.idx * 60 + 30;
    const r = Math.sqrt(R((r1 + pad) ** 2, (r2 - pad) ** 2));
    const a = R(a1 + pad / r * 57, a1 + 60 - pad / r * 57);
    return pt(r, a);
  };
  const blob = (cx, cy, rx, ry, n = 9, jitter = 0.28) => {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const k = 1 + R(-jitter, jitter);
      pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
    }
    let d = `M${(pts[0][0] + pts[n - 1][0]) / 2},${(pts[0][1] + pts[n - 1][1]) / 2}`;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % n];
      d += ` Q${p[0]},${p[1]} ${(p[0] + q[0]) / 2},${(p[1] + q[1]) / 2}`;
    }
    return `${d} Z`;
  };

  // fondo di ogni zona, con gradiente verso il centro dell'arena
  for (const z of zones) {
    const [c1, c2] = BASE[z.biome];
    const gid = `base-${z.id}`;
    const gr = el('radialGradient', { id: gid, gradientUnits: 'userSpaceOnUse', cx: C, cy: C, r: R2 }, g.ownerSVGElement.querySelector('defs'));
    el('stop', { offset: '0%', 'stop-color': c1 }, gr);
    el('stop', { offset: '100%', 'stop-color': c2 }, gr);
    if (z.ring === 0) el('circle', { cx: C, cy: C, r: R0 + 6, fill: `url(#${gid})` }, g);
    else el('path', { d: geo[z.id].path, fill: `url(#${gid})`, stroke: `url(#${gid})`, 'stroke-width': 3 }, g);
  }

  const byBiome = Object.fromEntries(zones.map((z) => [z.biome, z]));

  // chiazze di colore per spezzare l'uniformità
  for (const z of zones) {
    if (z.ring === 0) continue;
    const [c1, c2] = BASE[z.biome];
    for (let i = 0; i < 7; i++) {
      const [x, y] = inZone(z, 20);
      el('path', { d: blob(x, y, R(18, 40), R(14, 30)), fill: rng() < 0.5 ? c1 : c2, opacity: 0.55 }, g);
    }
  }

  // --- acqua: lago e fiume ---
  const lago = byBiome.lago;
  if (lago) {
    const [lx, ly] = geo.o1.anchor;
    el('path', { d: blob(lx + 10, ly + 6, 68, 50, 11, 0.22), fill: '#c9c08f', opacity: 0.8 }, g); // riva sabbiosa
    el('path', { d: blob(lx + 10, ly + 6, 60, 43, 11, 0.2), fill: 'url(#water)' }, g);
    for (let i = 0; i < 6; i++) el('path', { d: `M${lx - 30 + R(0, 50)},${ly - 20 + i * 8} q8 -3 16 0`, stroke: 'rgba(255,255,255,.25)', 'stroke-width': 1.2, fill: 'none' }, g);
  }
  const fiume = byBiome.fiume;
  if (fiume && lago) {
    // il fiume nasce dal lago e scorre verso il Monolite serpeggiando
    const [ax, ay] = geo.o1.anchor;
    const p0 = pt(R0 + 4, 92);
    const c1p = pt(200, 70);
    const c2p = pt(250, 115);
    const p1 = [ax - 20, ay - 10];
    const d = `M${p1[0]},${p1[1]} C${c2p[0]},${c2p[1]} ${c1p[0]},${c1p[1]} ${p0[0]},${p0[1]}`;
    el('path', { d, stroke: '#c9c08f', 'stroke-width': 26, fill: 'none', 'stroke-linecap': 'round', opacity: 0.7 }, g);
    el('path', { d, stroke: '#1f5476', 'stroke-width': 18, fill: 'none', 'stroke-linecap': 'round' }, g);
    el('path', { d, stroke: '#4f97b8', 'stroke-width': 7, fill: 'none', 'stroke-linecap': 'round', opacity: 0.7 }, g);
  }

  // --- alberi ---
  const tree = (x, y, r, light, dark) => {
    el('circle', { cx: x + r * 0.35, cy: y + r * 0.45, r, fill: 'rgba(0,0,0,.35)' }, g);
    el('circle', { cx: x, cy: y, r, fill: dark }, g);
    el('circle', { cx: x - r * 0.25, cy: y - r * 0.25, r: r * 0.6, fill: light, opacity: 0.85 }, g);
  };
  const forest = (z, n, rmin, rmax, light, dark) => {
    const pts = Array.from({ length: n }, () => inZone(z, 12)).sort((a, b) => a[1] - b[1]);
    for (const [x, y] of pts) tree(x, y, R(rmin, rmax), light[Math.floor(rng() * light.length)], dark[Math.floor(rng() * dark.length)]);
  };
  if (byBiome.foresta) forest(byBiome.foresta, 150, 7, 12, ['#2f5d39', '#3a6b3f', '#2a5233'], ['#173322', '#1b3a26']);
  if (byBiome.bosco) forest(byBiome.bosco, 80, 5, 8, ['#4f8a52', '#5b9a59', '#468049'], ['#24482c', '#2b5233']);
  if (byBiome.fiume) forest(byBiome.fiume, 14, 5, 8, ['#5e9a55'], ['#2f5a33']);
  if (byBiome.prati) forest(byBiome.prati, 8, 5, 7, ['#6aa55a'], ['#355e33']);

  // --- prati: fiori ---
  if (byBiome.prati) {
    for (let i = 0; i < 160; i++) {
      const [x, y] = inZone(byBiome.prati, 8);
      el('circle', { cx: x, cy: y, r: R(0.8, 1.8), fill: ['#f2e48a', '#ffffff', '#e8a0c8'][Math.floor(rng() * 3)], opacity: 0.8 }, g);
    }
  }

  // --- canneto e palude: acqua bassa e canne ---
  for (const key of ['canneto', 'palude']) {
    const z = byBiome[key];
    if (!z) continue;
    const pools = key === 'palude' ? 9 : 5;
    for (let i = 0; i < pools; i++) {
      const [x, y] = inZone(z, 26);
      el('path', { d: blob(x, y, R(14, 30), R(9, 20)), fill: key === 'palude' ? 'url(#swampwater)' : '#3d6f7d', opacity: 0.85 }, g);
    }
    for (let i = 0; i < (key === 'palude' ? 120 : 220); i++) {
      const [x, y] = inZone(z, 8);
      const h = R(5, 10);
      el('path', { d: `M${x},${y} l${R(-1.5, 1.5)},${-h}`, stroke: key === 'palude' ? '#6f7d45' : '#9bb05a', 'stroke-width': 1.4, 'stroke-linecap': 'round' }, g);
    }
  }

  // --- montagne ---
  const peak = (x, y, w, h, snow) => {
    el('path', { d: `M${x - w},${y} L${x},${y - h} L${x + w},${y} Z`, fill: 'rgba(0,0,0,.3)', transform: `translate(${w * 0.3} 4)` }, g);
    el('path', { d: `M${x - w},${y} L${x},${y - h} L${x},${y} Z`, fill: '#9a8a7c' }, g);
    el('path', { d: `M${x},${y - h} L${x + w},${y} L${x},${y} Z`, fill: '#5a4c43' }, g);
    if (snow) {
      el('path', { d: `M${x - w * 0.32},${y - h * 0.68} L${x},${y - h} L${x + w * 0.32},${y - h * 0.68} L${x + w * 0.1},${y - h * 0.6} L${x - w * 0.08},${y - h * 0.7} Z`, fill: '#f1f4f6' }, g);
    }
  };
  if (byBiome.picchi) {
    const pts = Array.from({ length: 22 }, () => inZone(byBiome.picchi, 22)).sort((a, b) => a[1] - b[1]);
    for (const [x, y] of pts) peak(x, y, R(12, 22), R(18, 34), rng() < 0.6);
  }
  if (byBiome.ghiaccio) {
    const z = byBiome.ghiaccio;
    for (let i = 0; i < 18; i++) {
      const [x, y] = inZone(z, 12);
      el('path', { d: `M${x},${y} l${R(-18, 18)},${R(-10, 10)} l${R(-14, 14)},${R(-10, 10)}`, stroke: '#7fa8c0', 'stroke-width': R(1, 2.4), fill: 'none', 'stroke-linecap': 'round' }, g);
    }
    const pts = Array.from({ length: 8 }, () => inZone(z, 26)).sort((a, b) => a[1] - b[1]);
    for (const [x, y] of pts) {
      el('path', { d: `M${x - 16},${y} L${x},${y - 26} L${x + 16},${y} Z`, fill: '#e9f4fa' }, g);
      el('path', { d: `M${x},${y - 26} L${x + 16},${y} L${x},${y} Z`, fill: '#a9c9dc' }, g);
    }
  }

  // --- canyon: strati di roccia ---
  if (byBiome.canyon) {
    const z = byBiome.canyon;
    const a1 = z.idx * 60 + 30;
    for (let r = R1 + 12; r < R2; r += R(9, 16)) {
      const [x1, y1] = pt(r, a1 + 2);
      const [x2, y2] = pt(r, a1 + 58);
      el('path', { d: `M${x1},${y1} A${r},${r} 0 0 1 ${x2},${y2}`, stroke: rng() < 0.5 ? '#c97a4b' : '#8a4026', 'stroke-width': R(2, 6), fill: 'none', opacity: 0.7 }, g);
    }
    const crack = [];
    for (let i = 0; i <= 8; i++) crack.push(pt(R1 + 10 + i * 20, a1 + 30 + R(-3, 3)));
    el('path', { d: `M${crack.map((p) => p.join(',')).join(' L')}`, stroke: '#4a1d0e', 'stroke-width': 3.5, fill: 'none', 'stroke-linejoin': 'round' }, g);
  }

  // --- rovine ---
  if (byBiome.rovine) {
    const z = byBiome.rovine;
    for (let i = 0; i < 14; i++) {
      const [x, y] = inZone(z, 20);
      const w = R(10, 26);
      const h = R(8, 18);
      el('rect', { x: x + 2, y: y + 3, width: w, height: h, fill: 'none', stroke: 'rgba(0,0,0,.35)', 'stroke-width': 3, transform: `rotate(${R(-20, 20)} ${x} ${y})`, 'stroke-dasharray': `${R(6, 14)} ${R(3, 8)}` }, g);
      el('rect', { x, y, width: w, height: h, fill: 'none', stroke: '#b7ad98', 'stroke-width': 3, transform: `rotate(${R(-20, 20)} ${x} ${y})`, 'stroke-dasharray': `${R(6, 14)} ${R(3, 8)}` }, g);
    }
    for (let i = 0; i < 12; i++) {
      const [x, y] = inZone(z, 14);
      el('circle', { cx: x, cy: y, r: R(2.5, 4), fill: '#cfc6b2', stroke: 'rgba(0,0,0,.4)', 'stroke-width': 1 }, g);
    }
    for (let i = 0; i < 4; i++) {
      const [x, y] = inZone(z, 24);
      el('path', { d: blob(x, y, R(10, 18), R(8, 12)), fill: '#3d6f7d', opacity: 0.8 }, g); // pozze: rovine sommerse
    }
  }

  // --- grotte: massi e ingressi ---
  if (byBiome.grotte) {
    const z = byBiome.grotte;
    const pts = Array.from({ length: 16 }, () => inZone(z, 18)).sort((a, b) => a[1] - b[1]);
    for (const [x, y] of pts) {
      const rx = R(9, 18);
      el('path', { d: blob(x + 3, y + 4, rx, rx * 0.7), fill: 'rgba(0,0,0,.35)' }, g);
      el('path', { d: blob(x, y, rx, rx * 0.7), fill: '#7a7480' }, g);
      el('path', { d: blob(x - rx * 0.2, y - rx * 0.2, rx * 0.55, rx * 0.35), fill: '#9d97a3', opacity: 0.8 }, g);
    }
    for (let i = 0; i < 4; i++) {
      const [x, y] = inZone(z, 26);
      el('ellipse', { cx: x, cy: y, rx: R(8, 12), ry: R(5, 7), fill: '#111015' }, g);
    }
  }

  // --- piazza del Monolite ---
  el('circle', { cx: C, cy: C, r: R0 - 4, fill: '#57524a' }, g);
  for (let r = 30; r < R0; r += 22) el('circle', { cx: C, cy: C, r, fill: 'none', stroke: 'rgba(0,0,0,.25)', 'stroke-width': 2 }, g);
  for (let a = 0; a < 360; a += 15) {
    const [x1, y1] = pt(30, a);
    const [x2, y2] = pt(R0 - 4, a);
    el('line', { x1, y1, x2, y2, stroke: 'rgba(0,0,0,.18)', 'stroke-width': 1.5 }, g);
  }
  // casse di rifornimenti sparse
  for (let i = 0; i < 18; i++) {
    const [x, y] = pt(R(42, 80), R(0, 360));
    el('rect', { x: x - 4, y: y - 3, width: 8, height: 6, fill: '#8a6a3a', stroke: '#3b2b14', 'stroke-width': 1, transform: `rotate(${R(0, 90)} ${x} ${y})` }, g);
  }
}

// bordi tra le zone: linee sottili da carta geografica
export function drawBorders(g, zones, geo, { C, R0, R1, R2, pt }) {
  const st = { stroke: 'rgba(255,244,214,.28)', 'stroke-width': 1.6, fill: 'none', 'stroke-dasharray': '7 5' };
  el('circle', { cx: C, cy: C, r: R0, ...st }, g);
  el('circle', { cx: C, cy: C, r: R1, ...st }, g);
  for (let i = 0; i < 6; i++) {
    const [x1, y1] = pt(R0, i * 60);
    const [x2, y2] = pt(R1, i * 60);
    el('line', { x1, y1, x2, y2, ...st }, g);
    const [x3, y3] = pt(R1, i * 60 + 30);
    const [x4, y4] = pt(R2, i * 60 + 30);
    el('line', { x1: x3, y1: y3, x2: x4, y2: y4, ...st }, g);
  }
}
