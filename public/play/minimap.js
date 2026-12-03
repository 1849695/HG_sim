// Mappa dell'arena per il telefono: mostra solo la tua posizione e chi è nella tua zona.
// Stessa geometria dello schermo principale (centro + anello interno + anello esterno).

const C = 500;
const R0 = 128;
const R1 = 292;
const R2 = 470;
const FILL = {
  monolite: '#2a2c33', bosco: '#24492f', foresta: '#173020', fiume: '#1f4a61', lago: '#1a4057', rovine: '#4a4337',
  prati: '#52672f', canneto: '#4b5730', grotte: '#3a3646', picchi: '#463c38', palude: '#323d2b', canyon: '#673424', ghiaccio: '#5f8296',
};
const rad = (deg) => ((deg - 90) * Math.PI) / 180;
const pt = (r, deg) => [C + r * Math.cos(rad(deg)), C + r * Math.sin(rad(deg))];
function annular(r1, r2, a1, a2) {
  const [x1, y1] = pt(r2, a1);
  const [x2, y2] = pt(r2, a2);
  const [x3, y3] = pt(r1, a2);
  const [x4, y4] = pt(r1, a1);
  return `M${x1},${y1} A${r2},${r2} 0 0 1 ${x2},${y2} L${x3},${y3} A${r1},${r1} 0 0 0 ${x4},${y4} Z`;
}
function geo(z) {
  if (z.ring === 0) return { anchor: [C, C], label: [C, C + 70] };
  const a1 = z.ring === 1 ? z.idx * 60 : z.idx * 60 + 30;
  const mid = a1 + 30;
  return z.ring === 1
    ? { path: annular(R0, R1, a1, a1 + 60), anchor: pt(212, mid), label: pt(212, mid) }
    : { path: annular(R1, R2, a1, a1 + 60), anchor: pt(385, mid), label: pt(385, mid) };
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// nome corto su due righe al massimo
function shortName(name) {
  const n = name.replace(/^il /i, '');
  const words = n.split(' ');
  if (n.length <= 11 || words.length === 1) return [n];
  const half = Math.ceil(words.length / 2);
  return [words.slice(0, half).join(' '), words.slice(half).join(' ')];
}

// opts: { me, near, closed, closing, selectable: [zone ids], selected }
export function miniMap(zones, opts) {
  const { me, near = [], closed = [], closing = [], selectable = [], selected = null } = opts;
  const parts = [];
  parts.push('<defs><pattern id="mm-sealed" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="22" height="22" fill="#2a0c0c"/><rect width="9" height="22" fill="#7a1d1d"/></pattern>'
    + '<clipPath id="mm-me"><circle r="40"/></clipPath></defs>');
  for (const z of zones) {
    const g = geo(z);
    const cls = ['mm-zone'];
    if (closed.includes(z.id)) cls.push('sealed');
    if (closing.includes(z.id)) cls.push('closing');
    if (selectable.includes(z.id)) cls.push('can');
    if (selected === z.id) cls.push('sel');
    if (me && me.zone === z.id) cls.push('here');
    const fill = closed.includes(z.id) ? 'url(#mm-sealed)' : FILL[z.biome] || '#333';
    const shape = z.ring === 0 ? `<circle cx="${C}" cy="${C}" r="${R0}" fill="${fill}"/>` : `<path d="${g.path}" fill="${fill}"/>`;
    const outline = z.ring === 0 ? `<circle class="mm-line" cx="${C}" cy="${C}" r="${R0}"/>` : `<path class="mm-line" d="${g.path}"/>`;
    const lines = shortName(z.name);
    const [lx, ly] = g.label;
    const text = (me && me.zone === z.id) ? '' : `<text x="${lx}" y="${ly - (lines.length - 1) * 17}" class="mm-label">${lines.map((l, i) => `<tspan x="${lx}" dy="${i ? 34 : 0}">${esc(l)}</tspan>`).join('')}</text>`;
    parts.push(`<g class="${cls.join(' ')}" data-zone="${z.id}">${shape}${outline}${text}</g>`);
  }
  // il Monolite
  parts.push(`<polygon points="${C - 14},${C + 30} ${C - 8},${C - 40} ${C},${C - 52} ${C + 8},${C - 40} ${C + 14},${C + 30}" fill="#14161b" stroke="#d8b45a" stroke-width="3" pointer-events="none"/>`);
  if (me) {
    const z = zones.find((x) => x.id === me.zone);
    const [ax, ay] = geo(z).anchor;
    // chi è con te: piccoli segni attorno al tuo
    near.forEach((p, i) => {
      const a = (i / Math.max(near.length, 1)) * Math.PI * 2 - Math.PI / 2;
      const r = 74 + (i % 2) * 18;
      const x = ax + Math.cos(a) * r;
      const y = ay + Math.sin(a) * r;
      const col = p.isHuman ? p.color : '#8a8f99';
      parts.push(`<g class="mm-other" transform="translate(${x} ${y})"><circle r="19" fill="${col}" stroke="#0b0d12" stroke-width="4"/><text class="mm-ini">${esc(p.name[0] || '?')}</text></g>`);
    });
    const col = me.color || '#d8b45a';
    parts.push(`<g class="mm-me" transform="translate(${ax} ${ay})"><circle r="54" class="mm-pulse" fill="none" stroke="${col}" stroke-width="6"/>`
      + `<circle r="44" fill="${col}"/>${me.avatar ? `<image href="${esc(me.avatar)}" x="-40" y="-40" width="80" height="80" clip-path="url(#mm-me)" preserveAspectRatio="xMidYMid slice"/>` : `<text class="mm-ini big">${esc(me.name[0] || '?')}</text>`}</g>`);
  }
  return `<svg class="minimap" viewBox="10 10 980 980" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`;
}
