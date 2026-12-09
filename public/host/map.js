// Disegno della mappa dell'arena in SVG e posizionamento delle pedine.


const NS = 'http://www.w3.org/2000/svg';
const C = 500; // centro
const R0 = 128; // raggio della zona centrale
const R1 = 292; // fine anello interno
const R2 = 470; // fine anello esterno

const BIOMES = {
  monolite: { fill: '#121419', ink: '#3a3426' },
  bosco: { fill: '#1b2a20', ink: '#2c4433' },
  foresta: { fill: '#152119', ink: '#24382a' },
  fiume: { fill: '#18293a', ink: '#2a4560' },
  lago: { fill: '#162536', ink: '#284259' },
  rovine: { fill: '#29251f', ink: '#3f382d' },
  prati: { fill: '#252b1b', ink: '#3a4428' },
  canneto: { fill: '#242a1b', ink: '#394227' },
  grotte: { fill: '#22212b', ink: '#373447' },
  picchi: { fill: '#28221f', ink: '#3e3430' },
  palude: { fill: '#1f251c', ink: '#323c2c' },
  canyon: { fill: '#2e1d16', ink: '#4a2c20' },
  ghiaccio: { fill: '#233039', ink: '#3a4f5e' },
};

function el(name, attrs = {}, parent) {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

const rad = (deg) => ((deg - 90) * Math.PI) / 180;
const pt = (r, deg) => [C + r * Math.cos(rad(deg)), C + r * Math.sin(rad(deg))];

function annular(r1, r2, a1, a2) {
  const [x1, y1] = pt(r2, a1);
  const [x2, y2] = pt(r2, a2);
  const [x3, y3] = pt(r1, a2);
  const [x4, y4] = pt(r1, a1);
  const large = a2 - a1 > 180 ? 1 : 0;
  return `M${x1},${y1} A${r2},${r2} 0 ${large} 1 ${x2},${y2} L${x3},${y3} A${r1},${r1} 0 ${large} 0 ${x4},${y4} Z`;
}

export function zoneGeometry(z) {
  if (z.ring === 0) return { path: null, anchor: [C, C], labelAt: [C, C + 88] };
  if (z.ring === 1) {
    const a1 = z.idx * 60;
    const mid = a1 + 30;
    return { path: annular(R0, R1, a1, a1 + 60), anchor: pt(212, mid), labelAt: pt(R1 - 22, mid), mid };
  }
  const a1 = z.idx * 60 + 30;
  const mid = a1 + 30;
  return { path: annular(R1, R2, a1, a1 + 60), anchor: pt(385, mid), labelAt: pt(R2 - 22, mid), mid };
}

function patterns(defs) {
  // texture leggere per ogni bioma
  const mk = (id, size, draw) => {
    const p = el('pattern', { id, width: size, height: size, patternUnits: 'userSpaceOnUse' }, defs);
    draw(p);
  };
  for (const [key, b] of Object.entries(BIOMES)) {
    mk(`tex-${key}`, 40, (p) => {
      el('rect', { width: 40, height: 40, fill: b.fill }, p);
      const ink = { stroke: b.ink, fill: 'none', 'stroke-width': 1.4, opacity: 0.8 };
      switch (key) {
        case 'bosco': case 'foresta':
          el('path', { d: 'M10 26 l6 -12 l6 12 z M28 36 l5 -10 l5 10 z', fill: b.ink, opacity: 0.6 }, p);
          break;
        case 'fiume': case 'lago':
          el('path', { d: 'M2 14 q6 -5 12 0 t12 0 t12 0 M2 32 q6 -5 12 0 t12 0 t12 0', ...ink }, p);
          break;
        case 'rovine':
          el('path', { d: 'M6 8 h10 v8 h-10 z M24 24 h12 v10 h-12 z', ...ink }, p);
          break;
        case 'prati': case 'canneto':
          el('path', { d: 'M8 30 l2 -9 M12 30 l-1 -8 M26 16 l2 -9 M30 16 l-1 -8', ...ink }, p);
          break;
        case 'grotte':
          el('path', { d: 'M6 30 q8 -16 16 0 M24 14 q6 -10 12 0', ...ink }, p);
          break;
        case 'picchi':
          el('path', { d: 'M4 34 l9 -18 l9 18 M20 20 l7 -12 l7 12', ...ink }, p);
          break;
        case 'palude':
          el('circle', { cx: 10, cy: 12, r: 3, ...ink }, p);
          el('circle', { cx: 28, cy: 30, r: 4, ...ink }, p);
          break;
        case 'canyon':
          el('path', { d: 'M0 12 l10 4 l8 -6 l12 8 l10 -4 M0 32 l14 -3 l10 6 l16 -4', ...ink }, p);
          break;
        case 'ghiaccio':
          el('path', { d: 'M10 6 v10 M5 11 h10 M30 24 v10 M25 29 h10', ...ink }, p);
          break;
        default:
          break;
      }
    });
  }
  // sigillo rosso per le zone chiuse
  mk('tex-sealed', 16, (p) => {
    el('rect', { width: 16, height: 16, fill: 'rgba(60,8,6,0.7)' }, p);
    el('path', { d: 'M-4 4 l8 -8 M0 16 l16 -16 M12 20 l8 -8', stroke: 'rgba(255,80,60,0.6)', 'stroke-width': 2 }, p);
  });
}

export class ArenaMap {
  constructor(svg, zones) {
    this.svg = svg;
    this.zones = zones;
    this.geo = Object.fromEntries(zones.map((z) => [z.id, zoneGeometry(z)]));
    this.tokens = new Map();
    this.build();
  }

  build() {
    const s = this.svg;
    s.setAttribute('viewBox', '0 0 1000 1000');
    s.innerHTML = '';
    const defs = el('defs', {}, s);
    this.defs = defs;
    patterns(defs);
    const g1 = el('radialGradient', { id: 'dome', cx: '50%', cy: '50%', r: '50%' }, defs);
    el('stop', { offset: '82%', 'stop-color': '#000', 'stop-opacity': 0 }, g1);
    el('stop', { offset: '100%', 'stop-color': '#000', 'stop-opacity': 0.75 }, g1);
    const g2 = el('radialGradient', { id: 'monoglow', cx: '50%', cy: '50%', r: '50%' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#f5d27a', 'stop-opacity': 0.55 }, g2);
    el('stop', { offset: '100%', 'stop-color': '#f5d27a', 'stop-opacity': 0 }, g2);
    const night = el('radialGradient', { id: 'nightshade', cx: '50%', cy: '50%', r: '50%' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#0a1530', 'stop-opacity': 0.35 }, night);
    el('stop', { offset: '100%', 'stop-color': '#030712', 'stop-opacity': 0.7 }, night);
    const f = el('filter', { id: 'glow', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
    el('feGaussianBlur', { stdDeviation: 4, result: 'b' }, f);
    const m = el('feMerge', {}, f);
    el('feMergeNode', { in: 'b' }, m);
    el('feMergeNode', { in: 'SourceGraphic' }, m);
    const tc = el('clipPath', { id: 'tokclip' }, defs);
    el('circle', { r: 18 }, tc);
    const clip = el('clipPath', { id: 'arenaClip' }, defs);
    el('circle', { cx: C, cy: C, r: R2 }, clip);

    // cornice esterna: anello dorato sottile con le tacche, come una meridiana
    const rim = el('g', { class: 'rim' }, s);
    el('circle', { cx: C, cy: C, r: R2 + 22, fill: 'none', stroke: 'rgba(216,180,90,0.16)', 'stroke-width': 1.5, 'stroke-dasharray': '2 9' }, rim);
    el('circle', { cx: C, cy: C, r: R2 + 9, fill: 'none', stroke: 'rgba(216,180,90,0.32)', 'stroke-width': 1.5 }, rim);
    for (let d = 0; d < 360; d += 10) {
      const big = d % 30 === 0;
      const [x1, y1] = pt(R2 + 9, d);
      const [x2, y2] = pt(R2 + (big ? 24 : 16), d);
      el('line', { x1, y1, x2, y2, stroke: 'rgba(216,180,90,0.35)', 'stroke-width': big ? 2 : 1 }, rim);
    }

    // settori piatti, toni scuri del bioma con una trama leggera (niente filtri: leggero sui portatili)
    const world = el('g', { 'clip-path': 'url(#arenaClip)' }, s);
    const base = el('g', { class: 'flat' }, world);
    for (const z of this.zones) {
      const g = this.geo[z.id];
      const attrs = { fill: `url(#tex-${z.biome || 'monolite'})`, stroke: '#07090d', 'stroke-width': 7 };
      if (z.ring === 0) el('circle', { cx: C, cy: C, r: R0, ...attrs }, base);
      else el('path', { d: g.path, ...attrs }, base);
    }
    this.zoneEls = {};
    const overlays = el('g', { class: 'zone-overlays' }, world);
    for (const z of this.zones) {
      const g = this.geo[z.id];
      const grp = el('g', { class: 'zone', 'data-zone': z.id }, overlays);
      const shape = (cls, fill) => (z.ring === 0
        ? el('circle', { cx: C, cy: C, r: R0, class: cls, fill }, grp)
        : el('path', { d: g.path, class: cls, fill }, grp));
      shape('zone-flash', '#ff8a3c');
      const seal = shape('zone-seal', 'url(#tex-sealed)');
      const outline = shape('zone-outline', 'none');
      this.zoneEls[z.id] = { grp, seal, outline };
    }
    // il Monolite: cerchio scuro con il bordo d'oro e la gemma al centro
    el('circle', { cx: C, cy: C, r: R0 - 6, fill: 'none', stroke: '#d8b45a', 'stroke-width': 3, opacity: 0.75 }, world);
    el('circle', { cx: C, cy: C, r: 90, fill: 'url(#monoglow)', class: 'mono-glow' }, world);
    el('polygon', { points: `${C},${C - 62} ${C + 22},${C - 6} ${C},${C + 50} ${C - 22},${C - 6}`, fill: '#a8893f', stroke: '#e8c977', 'stroke-width': 1.5 }, world);
    el('polygon', { points: `${C},${C - 62} ${C + 22},${C - 6} ${C},${C - 6}`, fill: '#d9b860', opacity: 0.55 }, world);
    el('circle', { cx: C, cy: C, r: R2, fill: 'url(#dome)', 'pointer-events': 'none' }, world);
    this.nightLayer = el('circle', { cx: C, cy: C, r: R2, fill: 'url(#nightshade)', class: 'night-layer', 'pointer-events': 'none' }, world);

    // etichette dritte in alto in ogni settore, con la riga "si sigilla" / "sigillata" sotto
    const labels = el('g', { class: 'labels' }, s);
    this.subLabels = {};
    for (const z of this.zones) {
      if (z.ring === 0) continue; // al centro ci sono le pedine: il Monolite si riconosce dalla gemma
      const g = this.geo[z.id];
      const [x, y] = z.ring === 0 ? [C, C + 112] : [g.anchor[0], g.anchor[1] - (z.ring === 1 ? 46 : 52)];
      const t = el('text', { x, y, class: `zone-label ring${z.ring}`, 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, labels);
      const name = z.ring === 0 ? 'Il Monolite' : z.name.replace(/^il /i, '');
      // i nomi lunghi vanno su due righe, spezzati allo spazio più vicino al centro
      let lines = [name];
      if (name.length > 12 && name.includes(' ')) {
        const sp = [...name].map((c, i) => (c === ' ' ? i : -1)).filter((i) => i > 0);
        const cut = sp.sort((a, b) => Math.abs(a - name.length / 2) - Math.abs(b - name.length / 2))[0];
        lines = [name.slice(0, cut), name.slice(cut + 1)];
      }
      if (lines.length === 1) t.textContent = name;
      else {
        t.setAttribute('y', y - 9);
        lines.forEach((ln, i) => { const ts = el('tspan', { x, dy: i ? 18 : 0 }, t); ts.textContent = ln; });
      }
      const sub = el('text', { x, y: y + (lines.length > 1 ? 26 : 19), class: 'zone-sub', 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, labels);
      this.subLabels[z.id] = sub;
    }
    this.markers = el('g', { class: 'markers' }, s);
    this.tokenLayer = el('g', { class: 'tokens' }, s);
  }

  setZones({ closed = [], closing = [], hazard = [] }) {
    for (const [id, z] of Object.entries(this.zoneEls)) {
      z.grp.classList.toggle('sealed', closed.includes(id));
      z.grp.classList.toggle('closing', closing.includes(id));
      z.grp.classList.toggle('hazard', hazard.includes(id));
      const sub = this.subLabels?.[id];
      if (sub) {
        sub.textContent = closed.includes(id) ? 'sigillata' : closing.includes(id) ? 'si sigilla' : '';
        this.labelsSealed(id, closed.includes(id));
      }
    }
  }

  labelsSealed(id, on) {
    this.subLabels[id]?.previousSibling?.classList.toggle('sealed', on);
  }

  // inquadratura: tutta l'arena oppure solo il cerchio del Monolite (richiamo finale), con passaggio morbido
  focusMonolith(on) {
    const target = on ? [C - 175, C - 175, 350, 350] : [0, 0, 1000, 1000];
    if (this.focused === on) return;
    this.focused = on;
    this.svg.classList.toggle('focus-mono', on);
    const from = (this.svg.getAttribute('viewBox') || '0 0 1000 1000').split(' ').map(Number);
    const t0 = performance.now();
    const dur = 1800;
    cancelAnimationFrame(this.zoomRaf);
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.svg.setAttribute('viewBox', from.map((v, i) => (v + (target[i] - v) * e).toFixed(2)).join(' '));
      if (k < 1) this.zoomRaf = requestAnimationFrame(step);
    };
    this.zoomRaf = requestAnimationFrame(step);
  }

  setNight(isNight) {
    this.svg.classList.toggle('is-night', isNight);
  }

  // posizioni di tutte le pedine dato {id: zona}
  layout(tributes, zoneOf, opening = false) {
    const byZone = {};
    for (const t of tributes) (byZone[zoneOf(t)] ||= []).push(t);
    const pos = {};
    for (const [zid, list] of Object.entries(byZone)) {
      list.sort((a, b) => a.id.localeCompare(b.id));
      const [ax, ay0] = this.geo[zid].anchor;
      const ay = zid === 'centro' ? ay0 : ay0 + 10;
      if (zid === 'centro' && opening) {
        list.forEach((t, i) => {
          const a = (i / list.length) * Math.PI * 2;
          pos[t.id] = [ax + Math.cos(a) * 104, ay + Math.sin(a) * 104];
        });
        continue;
      }
      if (zid === 'centro') {
        // anelli concentrici attorno al Monolite
        const rings = [[64, 12], [97, 19]];
        let i = 0;
        for (const [r, cap] of rings) {
          const n = Math.min(cap, list.length - i);
          for (let k = 0; k < n; k++, i++) {
            const a = (k / n) * Math.PI * 2 + r;
            pos[list[i].id] = [ax + Math.cos(a) * r, ay + Math.sin(a) * r];
          }
        }
        continue;
      }
      // file ordinate sotto il nome della zona, al massimo 4 per riga
      const per = list.length > 8 ? 5 : 4;
      list.forEach((t, i) => {
        const row = Math.floor(i / per);
        const inRow = Math.min(per, list.length - row * per);
        const col = i % per;
        pos[t.id] = [ax + (col - (inRow - 1) / 2) * 40, ay - 4 + row * 40];
      });
    }
    return pos;
  }

  render(tributes, { zoneOf, aliveSet, opening = false }) {
    const living = tributes.filter((t) => aliveSet.has(t.id));
    const pos = this.layout(living, zoneOf, opening);
    for (const t of tributes) {
      let tok = this.tokens.get(t.id);
      if (!tok) {
        tok = el('g', { class: `tok ${t.isHuman ? 'human' : 'bot'}` }, this.tokenLayer);
        if (t.isHuman) tok.style.setProperty('--c', t.color);
        el('circle', { r: 21, class: 'tok-halo' }, tok);
        el('circle', { r: 15, class: 'tok-body' }, tok);
        const tx = el('text', { class: 'tok-text', 'text-anchor': 'middle', 'dominant-baseline': 'central' }, tok);
        tx.textContent = (t.name[0] || '?').toUpperCase();
        this.tokens.set(t.id, tok);
      }
      if (t.avatar && tok.dataset.avatar !== t.avatar) {
        tok.dataset.avatar = t.avatar;
        tok.classList.add('photo');
        tok.querySelector('.tok-body').setAttribute('r', 19);
        tok.querySelector('.tok-halo').setAttribute('r', 25);
        // la foto riempie il cerchio tramite un pattern: resta centrata qualunque sia la trasformazione
        const pid = `avp-${t.id}`;
        this.svg.querySelector(`#${pid}`)?.remove();
        const pat = el('pattern', { id: pid, patternContentUnits: 'objectBoundingBox', width: 1, height: 1 }, this.defs);
        el('image', { href: t.avatar, x: 0, y: 0, width: 1, height: 1, preserveAspectRatio: 'xMidYMid slice' }, pat);
        tok.querySelector('.tok-body').setAttribute('fill', `url(#${pid})`);
        tok.querySelector('.tok-body').style.fill = `url(#${pid})`;
      }
      const alive = aliveSet.has(t.id);
      if (alive && pos[t.id]) {
        const [x, y] = pos[t.id];
        tok.style.transform = `translate(${x}px, ${y}px)`;
        tok.dataset.x = x;
        tok.dataset.y = y;
      }
      tok.classList.toggle('dead', !alive);
    }
  }

  highlight(ids = []) {
    for (const [id, tok] of this.tokens) tok.classList.toggle('hl', ids.includes(id));
  }

  kill(id) {
    const tok = this.tokens.get(id);
    if (!tok) return;
    tok.classList.add('dying');
    const x = Number(tok.dataset.x);
    const y = Number(tok.dataset.y);
    if (!Number.isNaN(x)) {
      const g = el('g', { class: 'death-mark', transform: `translate(${x} ${y})` }, this.markers);
      el('circle', { r: 11 }, g);
      el('path', { d: 'M-5 -5 L5 5 M5 -5 L-5 5' }, g);
    }
    setTimeout(() => { tok.classList.remove('dying'); tok.classList.add('dead'); }, 1400);
  }

  // pedine visibili solo durante il racconto; i segni dei caduti restano sempre
  setTokensVisible(on) {
    this.tokenLayer.classList.toggle('hidden', !on);
  }

  clearMarkers() {
    this.markers.innerHTML = '';
  }
}
