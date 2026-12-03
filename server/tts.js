// Voce narrante di qualità con Fish Audio (facoltativa).
// Se nel file .env c'è FISH_API_KEY, lo schermo principale chiede qui l'audio di ogni frase;
// altrimenti usa la sintesi vocale del browser. La chiave resta sul server e non arriva mai ai client.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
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

export function createTts(root) {
  loadEnv(path.join(root, '.env'));
  const key = process.env.FISH_API_KEY?.trim();
  const voice = process.env.FISH_VOICE_ID?.trim() || null;
  const model = process.env.FISH_MODEL?.trim() || 's3-pro';
  const cache = new Map(); // hash -> Buffer mp3
  const pending = new Map(); // hash -> Promise<Buffer>
  let chars = 0;
  let failures = 0;
  let lastError = null;

  async function synth(text, speed) {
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
    const h = crypto.createHash('sha1').update(`${model}|${voice}|${s}|${text}`).digest('hex');
    if (cache.has(h)) {
      const buf = cache.get(h);
      cache.delete(h);
      cache.set(h, buf); // in fondo: usata di recente
      return Promise.resolve(buf);
    }
    if (pending.has(h)) return pending.get(h);
    const p = synth(text, s).then((buf) => {
      chars += Buffer.byteLength(text);
      failures = 0;
      cache.set(h, buf);
      while (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
      return buf;
    }).catch((e) => {
      failures++;
      lastError = e.message;
      console.warn(`Voce Fish Audio non disponibile (${e.message}): si usa la voce del browser.`);
      throw e;
    }).finally(() => pending.delete(h));
    pending.set(h, p);
    return p;
  }

  return {
    enabled: !!key,
    status: () => ({ fish: !!key, model, voice: !!voice, bytes: chars, lastError }),
    // collega le rotte all'app Express
    // per non consumare credito, la voce a pagamento serve solo lo schermo aperto su questo computer
    // (FISH_ALLOW_LAN=1 la apre anche agli altri dispositivi della rete)
    mount(app) {
      const allowed = (req) => process.env.FISH_ALLOW_LAN === '1' || /^(::1|127\.|::ffff:127\.)/.test(req.socket.remoteAddress || '');
      app.get('/api/tts/status', (req, res) => res.json({ fish: !!key && allowed(req), model, voice: !!voice, lastError }));
      app.post('/api/tts', express.json({ limit: '8kb' }), async (req, res) => {
        if (!key || !allowed(req)) return res.status(404).json({ error: 'Fish Audio non configurato' });
        const text = String(req.body?.text || '').slice(0, 600).trim();
        if (!text) return res.status(400).json({ error: 'testo vuoto' });
        try {
          const buf = await get(text, req.body?.speed);
          res.set('Content-Type', 'audio/mpeg').set('Cache-Control', 'no-store').send(buf);
        } catch (e) {
          res.status(502).json({ error: e.message });
        }
      });
    },
    log() {
      if (key) console.log(`  Voce narrante: Fish Audio (modello ${model}${voice ? '' : ', voce predefinita: imposta FISH_VOICE_ID per una voce italiana'})`);
      else console.log('  Voce narrante: voce del browser (per Fish Audio vedi .env.example)');
    },
    get failures() { return failures; },
  };
}
