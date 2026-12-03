// Scarica una voce italiana Piper (gratuita, funziona offline) nella cartella voices/.
// Uso: npm run voce            → Paola (consigliata)
//      npm run voce -- riccardo → Riccardo (maschile, qualità più bassa)
// I file vengono dal pacchetto di modelli pronti di sherpa-onnx su GitHub (circa 65 MB).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const VOICES = {
  paola: 'vits-piper-it_IT-paola-medium',
  riccardo: 'vits-piper-it_IT-riccardo-x_low',
};
const pick = (process.argv[2] || 'paola').toLowerCase();
const name = VOICES[pick];
if (!name) {
  console.log(`Voce sconosciuta "${pick}". Disponibili: ${Object.keys(VOICES).join(', ')}`);
  process.exit(1);
}
const dir = path.join(ROOT, 'voices');
const dest = path.join(dir, name);
if (fs.existsSync(path.join(dest, 'tokens.txt'))) {
  console.log(`La voce ${pick} è già installata in voices/${name}. Avvia il gioco con npm start.`);
  process.exit(0);
}
fs.mkdirSync(dir, { recursive: true });
const url = `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${name}.tar.bz2`;
const file = path.join(dir, `${name}.tar.bz2`);
console.log(`Scarico la voce ${pick} (circa 65 MB)…`);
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
console.log(`Fatto: voce ${pick} installata. Avvia il gioco con npm start.`);
