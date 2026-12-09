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

// Turno di spostamento: restare o andare in una zona vicina.
export function chooseMove(game, t, rng) {
  const { stats } = t;
  const exits = ADJACENCY[t.zone].filter((z) => game.isZoneSafe(z));
  if (!exits.length) return { action: 'resta' };
  if (!game.isZoneSafe(t.zone)) {
    // verso la zona più interna disponibile
    exits.sort((a, b) => ZONE_BY_ID[a].ring - ZONE_BY_ID[b].ring);
    return { action: 'muovi', target: exits[0] };
  }
  const count = (z) => game.alive().filter((o) => o.zone === z && o.id !== t.id).length;
  const aggressive = stats.forza * 2 + (weaponOf(t) ? 3 : 0) > 8 && t.hp > 50;
  // chi è aggressivo va dove c'è gente, chi è prudente cerca zone vuote e ricche di cibo
  const pMove = 0.3 + stats.agilita * 0.06 + (aggressive && count(t.zone) === 0 ? 0.3 : 0) + (!aggressive && count(t.zone) > 1 ? 0.2 : 0);
  if (rng() > pMove) return { action: 'resta' };
  const score = (z) => (aggressive ? count(z) * 2 : -count(z) + ZONE_BY_ID[z].food + ZONE_BY_ID[z].cover * 0.5) + rng() * 2;
  exits.sort((a, b) => score(b) - score(a));
  return { action: 'muovi', target: exits[0] };
}

// Turno di azione (e bagno di sangue): ambiente oppure una persona della propria zona.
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
  const others = game.alive().filter((o) => o.id !== t.id && o.zone === t.zone);
  const foes = others.filter((o) => !t.allies.includes(o.id));
  const me = estPower(t);
  // bersaglio preferito: il più debole
  const weakest = [...foes].sort((a, b) => estPower(a) - estPower(b))[0];
  if (game.finalCall) {
    if (weakest && (stats.forza + stats.agilita > stats.furtivita * 2 || rng() < 0.7)) return { action: 'attacca', target: weakest.id };
    return { action: 'nascondi' };
  }
  const canAlly = game.aliveCount() > 6 && t.allies.length < 3;
  const aggressive = stats.forza * 2 + (weaponOf(t) ? 3 : 0);
  const crowd = game.aliveCount() <= 10 ? 1.6 : 1;
  const weights = [
    ['cerca', (t.energy < 40 && !t.items.includes('razioni') ? 12 : 3) + stats.ingegno],
    ['nascondi', (t.hp < 45 ? 10 : 2) + stats.furtivita * 1.2 + (game.time === 'notte' ? 3 : 0)],
    ['attacca', weakest ? (aggressive + (me > estPower(weakest) + 2 ? 5 : 0)) * crowd * (game.time === 'notte' ? 0.8 : 1) * (t.hp < 40 ? 0.3 : 1) : 0],
    ['alleanza', canAlly && foes.length ? 2.5 : 0],
  ];
  const total = weights.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [action, w] of weights) {
    r -= w;
    if (r <= 0) {
      if (action === 'attacca') return { action, target: weakest.id };
      if (action === 'alleanza') {
        // solo con chi può entrare nell'alleanza senza superare il massimo
        const ok = foes.filter((f) => game.groupOf(t).length + game.groupOf(f).length <= 4);
        if (!ok.length) return { action: 'nascondi' };
        return { action, target: ok[Math.floor(rng() * ok.length)].id };
      }
      return { action };
    }
  }
  return { action: 'nascondi' };
}

// Risposta in uno scontro. mode: 'free' (bagno di sangue), 'attacked' (rispondi o scappa),
// 'proposal' (accetta, rifiuta o tradisci), 'mutual' non chiede nulla.
export function chooseClash(game, t, opp, rng, mode = 'free') {
  const me = estPower(t);
  const them = estPower(opp);
  const canAlly = game.aliveCount() > 6 && t.allies.length < 2 && !game.finalCall;
  const r = rng();
  if (mode === 'attacked') {
    if (game.finalCall) return r < 0.8 ? 'attacca' : 'fuggi';
    if (me > them + 1) return r < 0.85 ? 'attacca' : 'fuggi';
    if (me < them - 2) return r < 0.7 ? 'fuggi' : 'attacca';
    return r < 0.55 ? 'attacca' : 'fuggi';
  }
  if (mode === 'proposal') {
    if (!canAlly) return me > them + 2 && r < 0.4 ? 'attacca' : 'fuggi';
    if (me > them + 3 && r < 0.25) return 'attacca'; // tradimento
    return r < 0.7 ? 'alleanza' : 'fuggi';
  }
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

// Un alleato è coinvolto in uno scontro nella tua zona. mode 'defend': l'alleato è attaccato
// (difendi, fuggi, tradisci); mode 'assist': l'alleato attacca (aiuta, fuggi, tradisci).
export function chooseSupport(game, t, ally, foe, rng, mode = 'defend') {
  const me = estPower(t);
  const them = estPower(foe);
  // tradire conviene solo quando restano in pochi e l'avversario è più forte dell'alleato
  if (game.aliveCount() <= 9 && them > estPower(ally) + 3 && rng() < 0.15) return 'tradisci';
  if (t.hp < 30 && them > me && rng() < 0.6) return 'fuggi';
  if (rng() < 0.12) return 'fuggi';
  return mode === 'defend' ? 'difendi' : 'aiuta';
}
