// Scarica una voce italiana gratuita (funziona offline) nella cartella voices/ e la imposta come voce narrante.
// Uso: npm run voce             → Nicola (maschile, Kokoro, consigliata, circa 130 MB)
//      npm run voce paola       → Paola (femminile, Piper, circa 65 MB)
//      npm run voce sara        → Sara (femminile, Kokoro, stesso pacchetto di Nicola)
//      npm run voce riccardo    → Riccardo (maschile, Piper, qualità più bassa)
// Se la voce è già scaricata, il comando la rende solo la voce in uso (riavvia npm start).
// I file vengono dal pacchetto di modelli pronti di sherpa-onnx su GitHub.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const VOICES = {
  nicola: { name: 'kokoro-int8-multi-lang-v1_0', size: '130 MB' },
  sara: { name: 'kokoro-int8-multi-lang-v1_0', size: '130 MB' },
  paola: { name: 'vits-piper-it_IT-paola-medium', size: '65 MB' },
  riccardo: { name: 'vits-piper-it_IT-riccardo-x_low', size: '30 MB' },
};
const pick = (process.argv[2] || 'nicola').toLowerCase().replace(/^-+/, '');
const name = VOICES[pick]?.name;
if (!name) {
  console.log(`Voce sconosciuta "${pick}". Disponibili: ${Object.keys(VOICES).join(', ')}`);
  process.exit(1);
}
const dir = path.join(ROOT, 'voices');
const dest = path.join(dir, name);
fs.mkdirSync(dir, { recursive: true });
// la voce appena scelta diventa quella in uso (vince solo PIPER_VOICE/VOCE_NARRANTE scritto nel file .env)
const choose = () => fs.writeFileSync(path.join(dir, 'scelta.txt'), `${pick}\n`);
if (fs.existsSync(path.join(dest, 'tokens.txt'))) {
  choose();
  console.log(`La voce ${pick} è già installata: ora è la voce narrante. Riavvia il gioco con npm start.`);
  process.exit(0);
}
const url = `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${name}.tar.bz2`;
const file = path.join(dir, `${name}.tar.bz2`);
console.log(`Scarico la voce ${pick} (circa ${VOICES[pick].size}, una volta sola)…`);
const res = await fetch(url);
if (!res.ok) {
  console.log(`Download non riuscito (${res.status}). Controlla la connessione e riprova.`);
  process.exit(1);
}
await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(file));
console.log('Estraggo…');
// tar è presente su macOS, Linux e Windows 10/11
const r = spawnSync('tar', ['xjf', file, '-C', dir], { stdio: 'inherit' });
fs.rmSync(file, { force: true });
if (r.status !== 0) {
  console.log('Estrazione non riuscita: serve il comando "tar" (incluso in macOS, Linux e Windows 10/11).');
  process.exit(1);
}
choose();
console.log(`Fatto: voce ${pick} installata e impostata come voce narrante. Avvia il gioco con npm start.`);
