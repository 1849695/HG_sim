// Kill cam di fine fase: un caduto alla volta, con una breve animazione originale (SVG + CSS)
// scelta in base alla causa della morte. Nessuna immagine esterna.

const WEAPON_ANIM = { coltello: 'slash', falcetto: 'slash', ascia: 'chop', lancia: 'pierce', arco: 'arrow', fionda: 'stone', mani: 'impact' };
const HAZARD_ANIM = { nebbia: 'fog', frana: 'rocks', tempesta: 'lightning', incendio: 'fire', piena: 'water', gelo: 'frost', branco: 'claws', corvi: 'claws', vespe: 'swarm', serpi: 'venom' };
const HAZARD_NAME = {
  nebbia: 'la nebbia acida', frana: 'la frana', tempesta: 'la tempesta di fulmini', incendio: "l'incendio", piena: 'la piena',
  gelo: 'il gelo', branco: 'i Lupi di Cenere', corvi: 'i Corvi Falce', vespe: 'lo Sciame di Rame', serpi: 'le Serpi di Nebbia',
};
const WEAPON_NAME = { coltello: 'con il coltello', falcetto: 'con il falcetto', ascia: "con l'ascia", lancia: 'con la lancia', arco: "con l'arco", fionda: 'con la fionda', mani: 'a mani nude' };

export function animFor(cause) {
  if (!cause) return 'impact';
  if (cause.type === 'arma') return WEAPON_ANIM[cause.weapon] || 'impact';
  if (cause.type === 'evento') return HAZARD_ANIM[cause.hazard] || 'fog';
  if (cause.type === 'gas') return 'fog';
  if (cause.type === 'fame') return 'fade';
  return 'impact';
}

// testo sotto il nome, neutro rispetto al genere
export function causeText(cause, killerName) {
  if (!cause) return '';
  if (cause.type === 'arma') {
    const w = WEAPON_NAME[cause.weapon];
    return `Per mano di <b>${killerName || 'un altro tributo'}</b>${w ? ` · ${w}` : ''}`;
  }
  if (cause.type === 'evento') return `Vittima dell'arena: ${HAZARD_NAME[cause.hazard] || 'un evento'}`;
  if (cause.type === 'gas') return 'Il gas delle barriere';
  if (cause.type === 'fame') return 'La fame e la fatica';
  return '';
}

// livello animato sopra il ritratto (viewBox 0 0 300 300)
export function animLayer(anim) {
  const rocks = Array.from({ length: 7 }, (_, i) => `<path class="rock" style="--i:${i}" d="M${30 + i * 38} -40 l18 6 l6 18 l-12 14 l-20 -4 l-6 -18 z"/>`).join('');
  const dots = Array.from({ length: 28 }, (_, i) => `<circle class="bee" style="--i:${i};--x:${(i * 53) % 300}px;--y:${(i * 97) % 300}px" r="4"/>`).join('');
  const dust = Array.from({ length: 18 }, (_, i) => `<circle class="dust" style="--i:${i};--x:${(i * 71) % 300}px" r="${1.5 + (i % 3)}"/>`).join('');
  const L = {
    slash: '<path class="streak s1" d="M20 60 L280 230"/><path class="streak s2" d="M280 50 L30 250"/>',
    chop: '<path class="streak heavy" d="M150 -10 L150 310"/><path class="crack" d="M150 150 l-40 -30 m40 30 l45 -25 m-45 25 l-35 40 m35 -40 l40 45"/>',
    pierce: '<g class="spear"><path d="M-260 150 L130 150" class="shaft"/><path d="M130 138 L170 150 L130 162 Z" class="tip"/></g><circle class="ring" cx="160" cy="150" r="20"/>',
    arrow: '<g class="arrowg"><path d="M560 120 L175 140" class="shaft thin"/><path d="M178 132 L150 141 L179 148 Z" class="tip"/><path d="M548 112 l22 -10 M548 128 l22 10" class="fletch"/></g><circle class="ring" cx="160" cy="140" r="16"/>',
    stone: '<circle class="stone" cx="150" cy="140" r="14"/><circle class="ring" cx="150" cy="140" r="16"/>',
    impact: '<circle class="ring r1" cx="150" cy="150" r="30"/><circle class="ring r2" cx="150" cy="150" r="30"/><circle class="ring r3" cx="150" cy="150" r="30"/>',
    fog: '<rect class="fog" x="-20" y="0" width="340" height="300"/>',
    fade: dust,
    rocks,
    lightning: '<rect class="flash" width="300" height="300"/><path class="bolt" d="M170 -10 L130 110 L175 120 L120 310"/>',
    fire: '<rect class="flames" x="0" y="0" width="300" height="300"/><path class="flame f1" d="M40 300 q20 -90 50 -120 q-5 60 30 120 z"/><path class="flame f2" d="M130 300 q25 -120 60 -150 q-10 80 35 150 z"/><path class="flame f3" d="M210 300 q20 -80 45 -110 q0 50 30 110 z"/>',
    water: '<path class="wave" d="M-300 120 q37 -20 75 0 t75 0 t75 0 t75 0 t75 0 t75 0 t75 0 t75 0 t75 0 t75 0 V400 H-300 Z"/>',
    frost: '<rect class="frost" width="300" height="300"/><path class="ice" d="M0 0 l60 40 l-20 30 l50 20 M300 0 l-50 50 l20 20 l-40 40 M0 300 l50 -60 l30 10 l20 -50 M300 300 l-60 -40 l10 -30 l-50 -20"/>',
    claws: '<path class="claw c1" d="M70 40 Q120 150 90 270"/><path class="claw c2" d="M140 30 Q190 150 160 280"/><path class="claw c3" d="M210 40 Q260 150 230 270"/>',
    swarm: dots,
    venom: '<rect class="venom" width="300" height="300"/><path class="vein" d="M150 300 C140 240 170 200 150 150 S120 80 160 20 M150 210 C190 190 220 200 260 170 M150 180 C110 170 80 180 40 150"/>',
  };
  return `<svg class="kc-anim" viewBox="0 0 300 300" preserveAspectRatio="xMidYMid slice">${L[anim] || L.impact}</svg>`;
}
