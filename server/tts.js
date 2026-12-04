// Voce narrante generata dal server (facoltativa). Due motori, in quest'ordine:
// 1. Voce locale (gratuita, offline, sul tuo computer): Kokoro "Nicola" o Piper "Paola", attiva se c'è
//    una voce nella cartella voices/ (si scarica con "npm run voce") e sherpa-onnx-node è installato.
// 2. Fish Audio (online, a pagamento): attivo se nel file .env c'è FISH_API_KEY.
// Senza nessuno dei due lo schermo principale usa la sintesi vocale del browser.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import express from 'express';

// legge un file .env semplice (CHIAVE=valore) senza dipendenze; le variabili già impostate vincono
export function loadEnv(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return; }
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i.exec(line);
    if (!m || line.trim().startsWith('#')) continue;
    let v = m[2];
    if (/^(["']).*\1$/.test(v)) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}

const API = process.env.FISH_API_URL || 'https://api.fish.audio/v1/tts'; // sostituibile solo per i test
const MAX_CACHE = 400; // frasi tenute in memoria (le frasi fisse, come il gong, si ripetono)

// WAV 16 bit mono da campioni float
function wav(samples, rate) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + samples.length * 2, 4); buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  return buf;
}

// voci locali installate con "npm run voce <nome>" nella cartella voices/
const LOCAL_VOICES = {
  nicola: { dir: 'kokoro-int8-multi-lang-v1_0', kind: 'kokoro', sid: 36, label: 'Nicola (Kokoro, offline)' },
  sara: { dir: 'kokoro-int8-multi-lang-v1_0', kind: 'kokoro', sid: 35, label: 'Sara (Kokoro, offline)' },
  paola: { dir: 'vits-piper-it_IT-paola-medium', kind: 'piper', label: 'Paola (Piper, offline)' },
  riccardo: { dir: 'vits-piper-it_IT-riccardo-x_low', kind: 'piper', label: 'Riccardo (Piper, offline)' },
};
const DEFAULT_ORDER = ['nicola', 'paola', 'riccardo', 'sara'];

// voce scelta: PIPER_VOICE (o VOCE_NARRANTE) nel .env, altrimenti l'ultima scaricata con npm run voce,
// altrimenti la prima installata nell'ordine predefinito
function pickVoice(dir) {
  const installed = DEFAULT_ORDER.filter((n) => fs.existsSync(path.join(dir, LOCAL_VOICES[n].dir, 'tokens.txt')));
  if (!installed.length) return null;
  const fromEnv = (process.env.VOCE_NARRANTE || process.env.PIPER_VOICE || '').trim().toLowerCase();
  let fromFile = '';
  try { fromFile = fs.readFileSync(path.join(dir, 'scelta.txt'), 'utf8').trim().toLowerCase(); } catch { /* nessuna scelta salvata */ }
  for (const want of [fromEnv, fromFile]) {
    if (!want) continue;
    if (installed.includes(want)) return want;
    console.warn(`  La voce "${want}" non è installata: lancia "npm run voce ${want}". Per ora uso ${installed[0]}.`);
  }
  return installed[0];
}

// carica la voce locale scelta con sherpa-onnx-node; null se manca qualcosa
async function loadLocal(root) {
  const dir = path.join(root, 'voices');
  const name = pickVoice(dir);
  if (!name) return null;
  const v = LOCAL_VOICES[name];
  const d = path.join(dir, v.dir);
  let sherpa;
  try { sherpa = (await import('sherpa-onnx-node')).default; } catch {
    console.warn('  Voce locale trovata ma manca il pacchetto sherpa-onnx-node: lancia di nuovo "npm install".');
    return null;
  }
  try {
    let model;
    if (v.kind === 'kokoro') {
      model = { kokoro: {
        model: path.join(d, 'model.int8.onnx'), voices: path.join(d, 'voices.bin'), tokens: path.join(d, 'tokens.txt'),
        dataDir: path.join(d, 'espeak-ng-data'), lexicon: `${path.join(d, 'lexicon-us-en.txt')},${path.join(d, 'lexicon-zh.txt')}`, lang: 'it',
      } };
    } else {
      const onnx = fs.readdirSync(d).find((f) => f.endsWith('.onnx'));
      if (!onnx) return null;
      model = { vits: { model: path.join(d, onnx), tokens: path.join(d, 'tokens.txt'), dataDir: path.join(d, 'espeak-ng-data') } };
    }
    const tts = new sherpa.OfflineTts({ model: { ...model, numThreads: Math.max(2, Math.min(4, os.cpus().length - 1)), provider: 'cpu' }, maxNumSentences: 1 });
    const sid = v.sid || 0;
    return {
      label: v.label,
      async synth(text, speed) {
        const a = tts.generateAsync ? await tts.generateAsync({ text, sid, speed }) : tts.generate({ text, sid, speed });
        return wav(a.samples, a.sampleRate);
      },
    };
  } catch (e) {
    console.warn(`  Voce ${name} non caricata (${e.message}).`);
    return null;
  }
}

export async function createTts(root) {
  loadEnv(path.join(root, '.env'));
  const piper = process.env.VOCE === 'fish' || process.env.VOCE === 'browser' ? null : await loadLocal(root);
  const key = process.env.FISH_API_KEY?.trim();
  const voice = process.env.FISH_VOICE_ID?.trim() || null;
  const model = process.env.FISH_MODEL?.trim() || 's3-pro';
  const cache = new Map(); // hash -> Buffer mp3
  const pending = new Map(); // hash -> Promise<Buffer>
  let chars = 0;
  let failures = 0;
  let lastError = null;

  const engine = piper ? 'piper' : key && process.env.VOCE !== 'browser' ? 'fish' : null;
  const label = piper ? piper.label : engine === 'fish' ? 'Fish Audio (online)' : null;
  const mime = piper ? 'audio/wav' : 'audio/mpeg';

  async function synth(text, speed) {
    if (piper) return piper.synth(text, speed);
    const res = await fetch(API, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', model },
      body: JSON.stringify({
        text,
        reference_id: voice,
        format: 'mp3',
        mp3_bitrate: 128,
        latency: 'balanced',
        language: 'it-IT',
        normalize: true,
        prosody: { speed },
      }),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) {
      let msg = `${res.status}`;
      try { const j = await res.json(); msg += ` ${j.message || j.reason || ''}`; } catch { /* niente */ }
      throw new Error(msg.trim());
    }
    return Buffer.from(await res.arrayBuffer());
  }

  function get(text, speed = 1) {
    const s = Math.min(1.5, Math.max(0.7, Number(speed) || 1));
    const h = crypto.createHash('sha1').update(`${engine}|${model}|${voice}|${s}|${text}`).digest('hex');
    if (cache.has(h)) {
      const buf = cache.get(h);
      cache.delete(h);
      cache.set(h, buf); // in fondo: usata di recente
      return Promise.resolve(buf);
    }
    if (pending.has(h)) return pending.get(h);
    const p = synth(text, s).then((buf) => {
      if (engine === 'fish') chars += Buffer.byteLength(text);
      failures = 0;
      cache.set(h, buf);
      while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
      return buf;
    }).catch((e) => {
      failures++;
      lastError = e.message;
      console.warn(`Voce ${label} non disponibile (${e.message}): si usa la voce del browser.`);
      throw e;
    }).finally(() => pending.delete(h));
    pending.set(h, p);
    return p;
  }

  // la voce a pagamento serve solo lo schermo aperto su questo computer, per non consumare credito
  // (FISH_ALLOW_LAN=1 la apre anche agli altri dispositivi della rete); Piper è gratis e serve tutti
  const allowed = (req) => engine === 'piper' || process.env.FISH_ALLOW_LAN === '1' || /^(::1|127\.|::ffff:127\.)/.test(req.socket.remoteAddress || '');

  return {
    engine,
    mount(app) {
      app.get('/api/tts/status', (req, res) => {
        const ok = !!engine && allowed(req);
        res.json({ engine: ok ? engine : null, label: ok ? label : null, lastError });
      });
      app.post('/api/tts', express.json({ limit: '8kb' }), async (req, res) => {
        if (!engine || !allowed(req)) return res.status(404).json({ error: 'voce del server non configurata' });
        const text = String(req.body?.text || '').slice(0, 600).trim();
        if (!text) return res.status(400).json({ error: 'testo vuoto' });
        try {
          const buf = await get(text, req.body?.speed);
          res.set('Content-Type', mime).set('Cache-Control', 'no-store').send(buf);
        } catch (e) {
          res.status(502).json({ error: e.message });
        }
      });
    },
    log() {
      if (engine === 'piper') console.log(`  Voce narrante: ${label}`);
      else if (engine === 'fish') console.log(`  Voce narrante: Fish Audio (modello ${model}${voice ? '' : ', voce predefinita: imposta FISH_VOICE_ID per una voce italiana'})`);
      else console.log('  Voce narrante: voce del browser (per una voce migliore e gratuita: npm run voce)');
    },
    get failures() { return failures; },
  };
}
