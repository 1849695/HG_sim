// Simula una partita completa con soli tributi automatici e stampa il racconto.
// Uso: npm run simulate            (una partita con racconto)
//      npm run simulate -- 200      (200 partite, solo statistiche)
//      EVENTI=alti npm run simulate -- 200   (con eventi bassi, medi o alti)
import { Game } from '../server/game.js';

const runs = Number(process.argv[2] || 1);
const stats = { phases: [], winners: {} };
for (let r = 0; r < runs; r++) {
  let clock = 0;
  const g = new Game({ now: () => clock, settings: { events: process.env.EVENTI || 'medi' } });
  g.fillBots();
  g.start();
  let guard = 0;
  while (g.phase !== 'ended' && guard++ < 5000) {
    if (g.phase === 'narration') {
      if (runs === 1) {
        console.log(`\n=== ${g.narration.title} ===`);
        for (const e of g.narration.events) console.log(`${e.deaths.length ? '☠ ' : '  '}${g.resolveNames(e.text)}`);
      }
      if (g.day === 1 && g.time === 'giorno') stats.bb = (stats.bb || []).concat(g.narration.events.reduce((n, e) => n + e.deaths.length, 0));
      g.narrationDone();
    } else {
      clock = g.timerEnd + 1;
      g.tick();
    }
  }
  if (g.phase !== 'ended') throw new Error('partita bloccata in fase ' + g.phase);
  stats.phases.push(guard);
  const w = g.byId(g.winnerId);
  stats.winners[w.name] = (stats.winners[w.name] || 0) + 1;
  if (runs === 1) console.log(`\nVincitore: ${[w.name, w.surname].filter(Boolean).join(" ")} (giorno ${g.day}, ${w.kills} uccisioni)`, w.stats);
  else stats.days = (stats.days || []).concat(g.day);
}
if (runs > 1) {
  const d = stats.days;
  console.log(`${runs} partite ok. Giorni: min ${Math.min(...d)}, max ${Math.max(...d)}, media ${(d.reduce((a, b) => a + b, 0) / d.length).toFixed(1)}. Morti nel bagno di sangue: media ${(stats.bb.reduce((a, b) => a + b, 0) / stats.bb.length).toFixed(1)}`);
}
