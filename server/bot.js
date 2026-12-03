// Intelligenza dei tributi automatici (e scelta automatica per chi non risponde in tempo).
// Le decisioni dipendono dalle doti: un tributo forte attacca, uno furtivo si nasconde, ecc.

import { ADJACENCY, ZONE_BY_ID, WEAPON_BY_ID } from './data.js';

export function weaponOf(t) {
  const w = t.items.find((i) => WEAPON_BY_ID[i]);
  return w ? WEAPON_BY_ID[w] : null;
}

export function estPower(t) {
  const w = weaponOf(t);
  return t.stats.forza * 2 + t.stats.agilita + (w ? w.power : 0) + t.hp / 25;
}

// Scelta dell'azione nella fase decisionale.
export function chooseAction(game, t, rng) {
  const { stats } = t;
  if (game.isBloodbath()) {
    const pMonolite = 0.15 + (stats.forza + stats.agilita) * 0.06;
    const r = rng();
    if (r < pMonolite) return { action: 'monolite' };
    if (r < pMonolite + 0.3) return { action: 'margini' };
    const inner = ADJACENCY.centro;
    return { action: 'fuga', target: inner[Math.floor(rng() * inner.length)] };
  }
  if (game.finalCall) {
    return { action: stats.forza + stats.agilita > stats.furtivita * 2 ? 'caccia' : 'nascondi' };
  }
  const here = t.zone;
  const exits = ADJACENCY[here].filter((z) => game.isZoneSafe(z));
  const inDanger = !game.isZoneSafe(here);
  if (inDanger && exits.length) {
    // verso la zona più interna disponibile
    exits.sort((a, b) => ZONE_BY_ID[a].ring - ZONE_BY_ID[b].ring);
    return { action: 'muovi', target: exits[0] };
  }
  if (t.energy < 40 && !t.items.includes('razioni')) return { action: 'cerca' };
  if (t.hp < 45) return { action: 'nascondi' };
  const aggressive = stats.forza * 2 + (weaponOf(t) ? 3 : 0);
  const weights = [
    ['caccia', aggressive * (game.time === 'notte' ? 0.6 : 1)],
    ['cerca', 3 + stats.ingegno],
    ['nascondi', 2 + stats.furtivita * 1.5 + (game.time === 'notte' ? 3 : 0)],
    ['muovi', exits.length ? 4 + stats.agilita : 0],
  ];
  const total = weights.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [action, w] of weights) {
    r -= w;
    if (r <= 0) {
      if (action === 'muovi') return { action, target: exits[Math.floor(rng() * exits.length)] };
      return { action };
    }
  }
  return { action: 'nascondi' };
}

// Scelta durante uno scontro: attacca / fuggi / alleanza.
export function chooseClash(game, t, opp, rng) {
  const me = estPower(t);
  const them = estPower(opp);
  const canAlly = game.aliveCount() > 6 && t.allies.length < 2 && !game.finalCall;
  const r = rng();
  if (game.isBloodbath() || game.finalCall) {
    if (me > them - 1) return r < 0.85 ? 'attacca' : 'fuggi';
    return r < 0.55 ? 'attacca' : 'fuggi';
  }
  if (me > them + 2) return r < 0.78 ? 'attacca' : canAlly && r < 0.9 ? 'alleanza' : 'fuggi';
  if (me < them - 2) return r < 0.55 ? 'fuggi' : canAlly && r < 0.8 ? 'alleanza' : 'attacca';
  if (r < 0.55) return 'attacca';
  if (canAlly && r < 0.75) return 'alleanza';
  return 'fuggi';
}
