// Server: pagine statiche + Socket.IO. Avvio: npm start
import express from 'express';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import QRCode from 'qrcode';
import { Game } from './game.js';
import { loadEnv, createTts } from './tts.js';
import { createAvatar } from '@dicebear/core';
import * as adventurer from '@dicebear/adventurer';
import * as avataaars from '@dicebear/avataaars';
import * as lorelei from '@dicebear/lorelei';
import * as notionists from '@dicebear/notionists';
import * as bigSmile from '@dicebear/big-smile';
import * as personas from '@dicebear/personas';
import * as funEmoji from '@dicebear/fun-emoji';
import * as toonHead from '@dicebear/toon-head';
import * as micah from '@dicebear/micah';
import { SECTORS, ZONES, ADJACENCY, STAT_KEYS, STAT_LABELS, STAT_POINTS, STAT_MIN, STAT_MAX, MAX_HUMANS } from './data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
loadEnv(path.join(ROOT, '.env')); // impostazioni facoltative (porta, voce Fish Audio)
const PORT = Number(process.env.PORT) || 3000;

function lanAddress() {
  if (process.env.HOST_IP) return process.env.HOST_IP;
  const candidates = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) candidates.push({ name, address: a.address });
    }
  }
  // preferisce le reti domestiche tipiche (192.168.x / 10.x) e le schede Wi-Fi/Ethernet
  candidates.sort((x, y) => score(y) - score(x));
  return candidates[0]?.address || 'localhost';
  function score(c) {
    let s = 0;
    if (c.address.startsWith('192.168.')) s += 3;
    if (c.address.startsWith('10.')) s += 2;
    if (/^(en|eth|wl|wi)/i.test(c.name)) s += 1;
    if (/(vbox|vmnet|docker|utun|bridge)/i.test(c.name)) s -= 5;
    return s;
  }
}

const app = express();
app.use('/fonts', express.static(path.join(ROOT, 'node_modules/@fontsource')));
app.use('/vendor/three', express.static(path.join(ROOT, 'node_modules/three'))); // 3D per il filmato dell'uccisione più feroce
app.use(express.static(path.join(ROOT, 'public')));

// voce narrante generata dal server: Piper (gratis, offline) o Fish Audio (facoltativi)
const tts = await createTts(ROOT);
tts.mount(app);

// musica personale: file nella cartella music/ con il nome dell'atmosfera (es. notte.mp3)
const MUSIC_DIR = path.join(ROOT, 'music');
const MOOD_FILES = { lobby: 'lobby', bagno: 'bloodbath', giorno: 'day', notte: 'night', scontro: 'clash', finale: 'final', memoriale: 'memorial', vittoria: 'victory' };
app.use('/music', express.static(MUSIC_DIR));
app.get('/api/music', (req, res) => {
  const found = {};
  try {
    for (const f of fs.readdirSync(MUSIC_DIR)) {
      const m = /^([a-z]+)\.(mp3|m4a|ogg|wav|aac|flac|webm)$/i.exec(f);
      if (m && MOOD_FILES[m[1].toLowerCase()]) found[MOOD_FILES[m[1].toLowerCase()]] = `/music/${encodeURIComponent(f)}`;
    }
  } catch { /* cartella assente: si usa la musica generata */ }
  res.json(found);
});
app.get('/', (req, res) => res.redirect('/host/'));
app.get('/play', (req, res) => res.redirect('/play/'));
app.get('/host', (req, res) => res.redirect('/host/'));

// foto/avatar dei giocatori, tenute in memoria: id tributo -> { mime, buf }
const avatars = new Map();
app.get('/avatar/:id', (req, res) => {
  const a = avatars.get(req.params.id);
  if (!a) return res.status(404).end();
  res.set('Content-Type', a.mime);
  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(a.buf);
});

// generatore di avatar illustrati (DiceBear, stili con licenza libera: vedi README)
const AVATAR_STYLES = { adventurer, avataaars, lorelei, notionists, 'big-smile': bigSmile, personas, 'fun-emoji': funEmoji, 'toon-head': toonHead, micah };
app.get('/api/avatar/:style/:seed', (req, res) => {
  const style = AVATAR_STYLES[req.params.style];
  if (!style) return res.status(404).end();
  const bg = /^[0-9a-f]{6}$/i.test(req.query.bg || '') ? req.query.bg : 'transparent';
  const svg = createAvatar(style, { seed: String(req.params.seed).slice(0, 40), size: 256, backgroundColor: [bg] }).toString();
  res.set('Content-Type', 'image/svg+xml');
  res.set('Cache-Control', 'public, max-age=86400');
  res.send(svg);
});

const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 2e6 });

const game = new Game();

// nomi inseriti dal computer: restano da una partita all'altra (anche dopo un riavvio) finché non si svuota la lista
const NAMES_FILE = path.join(ROOT, 'nomi-salvati.json');
function saveNames() {
  if (game.phase !== 'lobby') return;
  try { fs.writeFileSync(NAMES_FILE, `${JSON.stringify(game.customNames(), null, 2)}\n`); } catch (e) { console.warn(`  Nomi non salvati (${e.message}).`); }
}
function restoreNames() {
  let list = [];
  try { list = JSON.parse(fs.readFileSync(NAMES_FILE, 'utf8')); } catch { return; }
  for (const n of Array.isArray(list) ? list : []) {
    try {
      const t = game.addBot({ name: n.name });
      if (n.sector) game.setSector(t.id, n.sector);
    } catch { break; } // arena piena
  }
}
restoreNames();
const joinUrl = `http://${lanAddress()}:${PORT}/play/`;
let qrDataUrl = '';
QRCode.toDataURL(joinUrl, { margin: 1, width: 480, color: { dark: '#0b0e13', light: '#f3e7c9' } }).then((d) => { qrDataUrl = d; });

const staticInfo = { sectors: SECTORS, zones: ZONES, adjacency: ADJACENCY, statKeys: STAT_KEYS, statLabels: STAT_LABELS, statPoints: STAT_POINTS, statMin: STAT_MIN, statMax: STAT_MAX, maxHumans: MAX_HUMANS };

// socket.id -> tributo
const playerSockets = new Map();

function refreshConnected() {
  const ids = new Set(playerSockets.values());
  game.tributes.forEach((t) => { t.connected = ids.has(t.id); });
}

let lastVersion = -1;
function broadcast(force = false) {
  if (!force && game.version === lastVersion) return;
  lastVersion = game.version;
  refreshConnected();
  io.to('host').emit('host:state', { ...game.publicState(), joinUrl, qr: qrDataUrl });
  for (const [sid, tid] of playerSockets) {
    io.to(sid).emit('player:state', game.playerView(tid));
  }
}

function safe(fn) {
  return (...args) => {
    const ack = typeof args[args.length - 1] === 'function' ? args.pop() : () => {};
    try {
      const r = fn(...args);
      ack({ ok: true, ...(r || {}) });
    } catch (e) {
      ack({ ok: false, error: e.message });
    }
    game.touch();
    broadcast();
  };
}

io.on('connection', (socket) => {
  socket.emit('static', staticInfo);

  // ---- schermo principale ----
  socket.on('host:hello', safe(() => { socket.join('host'); lastVersion = -1; }));
  const hostOnly = (fn) => safe((...a) => {
    if (!socket.rooms.has('host')) throw new Error('Solo lo schermo principale.');
    return fn(...a);
  });
  socket.on('host:add-bot', hostOnly((d) => { game.addBot(d || {}); saveNames(); }));
  socket.on('host:clear-names', hostOnly(() => { game.clearBots(); saveNames(); }));
  socket.on('host:fill', hostOnly(() => game.fillBots()));
  socket.on('host:remove', hostOnly((id) => { game.removeTribute(id); saveNames(); }));
  socket.on('host:sector', hostOnly(({ id, sector }) => { game.setSector(id, sector); saveNames(); }));
  socket.on('host:random-sectors', hostOnly(() => { game.randomizeSectors(); saveNames(); }));
  socket.on('host:settings', hostOnly((s) => game.setSettings(s || {})));
  socket.on('host:start', hostOnly(() => game.start()));
  socket.on('host:skip', hostOnly(() => {
    if (game.phase === 'action') game.endAction();
    else if (game.phase === 'clash') game.endClash();
  }));
  // il narratore è arrivato all'evento index: i telefoni dei morti fin lì lo scoprono ora
  socket.on('host:narration-progress', hostOnly(({ id, index } = {}) => game.narrationProgress(id, index)));
  socket.on('host:narration-done', hostOnly((id) => {
    if (game.narration && game.narration.id === id) game.narrationDone();
  }));
  // resoconto aperto sullo schermo: i telefoni mostrano il pulsante PRONTO
  socket.on('host:end-game', hostOnly(() => { if (!game.endNow()) throw new Error('Nessuna partita in corso.'); }));
  socket.on('host:recap', hostOnly((id) => game.openRecap(id)));
  socket.on('host:new-game', hostOnly(() => {
    // tiene i giocatori veri collegati, azzera tutto il resto
    const humans = game.humans().map((h) => ({ token: h.token, name: h.name, surname: h.surname, stats: h.stats, ready: h.ready }));
    const oldIds = new Map(game.humans().map((h) => [h.token, h.id]));
    const settings = { ...game.settings };
    game.reset();
    game.settings = settings;
    const oldAvatars = new Map(avatars);
    avatars.clear();
    for (const h of humans) {
      const t = game.addHuman(h);
      t.token = h.token;
      t.stats = h.stats;
      t.ready = h.ready;
      const av = oldAvatars.get(oldIds.get(h.token));
      if (av) { avatars.set(t.id, av); game.setAvatar(t.id); }
      for (const [sid, tid] of playerSockets) if (tid === oldIds.get(h.token)) playerSockets.set(sid, t.id);
    }
    restoreNames(); // i nomi inseriti dal computer nella partita precedente
  }));

  // ---- telefoni ----
  socket.on('player:resume', safe((token) => {
    const t = game.findByToken(token);
    if (!t) return { found: false };
    playerSockets.set(socket.id, t.id);
    return { found: true, token: t.token };
  }));
  socket.on('player:join', safe(({ name }) => {
    const t = game.addHuman({ name });
    playerSockets.set(socket.id, t.id);
    return { token: t.token };
  }));
  const asPlayer = (fn) => safe((...a) => {
    const id = playerSockets.get(socket.id);
    if (!id) throw new Error('Non sei in partita.');
    return fn(id, ...a);
  });
  socket.on('player:stats', asPlayer((id, stats) => {
    if (!game.setStats(id, stats || {})) throw new Error('Distribuzione non valida.');
  }));
  socket.on('player:sponsor-skip', asPlayer((id) => { if (!game.sponsorSkip(id)) throw new Error('Non puoi farlo adesso.'); }));
  socket.on('player:recap-ready', asPlayer((id) => { game.recapReady(id); }));
  socket.on('player:ally-chat', asPlayer((id, d) => { game.sendAllyChat(id, d?.text); }));
  socket.on('player:ally-give', asPlayer((id, d) => { game.giveToAlly(id, d?.to, d?.item); }));
  socket.on('player:choose', asPlayer((id, c) => {
    if (!game.submitAction(id, c)) throw new Error('Scelta non valida.');
  }));
  socket.on('player:avatar', asPlayer((id, dataUrl) => {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
    if (!m) throw new Error('Immagine non valida.');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 400_000) throw new Error('Immagine troppo grande.');
    avatars.set(id, { mime: m[1], buf });
    game.setAvatar(id);
  }));
  socket.on('player:clash', asPlayer((id, c) => {
    if (!game.submitClash(id, c)) throw new Error('Scelta non valida.');
  }));
  socket.on('player:summon', asPlayer((id, { zone, key }) => {
    if (!game.summon(id, zone, key)) throw new Error('Evento non possibile ora.');
  }));
  socket.on('player:sponsor', asPlayer((id, { to, gift }) => {
    if (!game.sponsor(id, to, gift)) throw new Error('Regalo non possibile ora.');
  }));
  socket.on('player:leave', asPlayer((id) => {
    if (game.phase === 'lobby') game.removeTribute(id);
    playerSockets.delete(socket.id);
  }));

  socket.on('disconnect', () => {
    playerSockets.delete(socket.id);
    game.touch();
    broadcast();
  });
});

setInterval(() => {
  game.tick();
  broadcast();
}, 400);

server.listen(PORT, '0.0.0.0', () => {
  const line = '─'.repeat(52);
  console.log(`\n${line}\n  ARENA è in esecuzione\n${line}`);
  console.log(`  Schermo principale:  http://localhost:${PORT}/host/`);
  console.log(`  Telefoni (stessa Wi-Fi): ${joinUrl}`);
  tts.log();
  console.log(`${line}\n  Premi Ctrl+C per chiudere.\n`);
});
