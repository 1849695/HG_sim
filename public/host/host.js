// Schermo principale: lobby, mappa, cronaca, memoriale e fine partita.
import { esc, fullName, renderNames, initials, face, syncClock, secondsLeft, $, $$ } from '/shared/common.js';
import { ArenaMap } from './map.js';
import { Music } from './music.js';
import { Narrator, spoken, phaseRecap } from './narrator.js';
import { animFor, causeText, animLayer } from './killcam.js';

const socket = io();
let info = null; // dati statici (settori, zone...)
let state = null;
let map = null;
let tributesById = new Map();
const byId = (id) => tributesById.get(id);

// stato locale della narrazione
const player = { id: null, running: false, skip: false, zones: {}, alive: new Set(), opening: false };

// ---------------- audio (sintetizzato, nessun file) ----------------
const audio = { ctx: null, on: true };
function ac() {
  if (!audio.ctx) audio.ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (audio.ctx.state === 'suspended') audio.ctx.resume();
  return audio.ctx;
}
const music = new Music(ac);
// voce narrante: mentre parla, la musica si abbassa
const narrator = new Narrator();
narrator.onSpeaking = (on) => music.duck(on);
function startMusic() {
  if (music.ready) return;
  ac();
  music.init();
  music.setEnabled(audio.on);
  $('#lobby-audio')?.remove();
  updateMood();
}
document.addEventListener('pointerdown', startMusic);
document.addEventListener('keydown', startMusic);

// sceglie l'atmosfera musicale in base a ciò che succede
function updateMood() {
  if (!state) return;
  let mood;
  const day = player.running ? player.nDay : state.day;
  const time = player.running ? player.nTime : state.time;
  if (player.memorial) mood = 'memorial';
  else if (player.winner || (state.phase === 'ended' && !player.running)) mood = 'victory';
  else if (state.phase === 'lobby') mood = 'lobby';
  else if (state.phase === 'clash' && !player.running) mood = 'clash';
  else if (state.finalCall || player.suspense) mood = 'final';
  else if (day === 1 && time === 'giorno') mood = 'bloodbath';
  else mood = time === 'notte' ? 'night' : 'day';
  music.setMood(mood);
}

function boom() {
  if (!audio.on) return;
  const c = ac();
  const len = c.sampleRate * 2.2;
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
  const src = c.createBufferSource();
  src.buffer = buf;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 180;
  const g = c.createGain();
  g.gain.value = 1.6;
  src.connect(lp).connect(g).connect(c.destination);
  src.start();
}
function gong() {
  if (!audio.on) return;
  const c = ac();
  const now = c.currentTime;
  [110, 220, 331, 442].forEach((f, i) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.value = f;
    o.type = 'sine';
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.25 / (i + 1), now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 4 - i * 0.6);
    o.connect(g).connect(c.destination);
    o.start(now);
    o.stop(now + 4);
  });
}
function tick() {
  if (!audio.on) return;
  const c = ac();
  const o = c.createOscillator();
  const g = c.createGain();
  o.frequency.value = 880;
  g.gain.setValueAtTime(0.08, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.12);
  o.connect(g).connect(c.destination);
  o.start();
  o.stop(c.currentTime + 0.15);
}

// ---------------- connessione ----------------
socket.on('connect', () => socket.emit('host:hello'));
socket.on('static', (s) => {
  info = s;
  if (!map) map = new ArenaMap($('#map'), info.zones);
});
socket.on('host:state', (s) => {
  const prevPhase = state?.phase;
  state = s;
  syncClock(s.serverNow);
  tributesById = new Map(s.tributes.map((t) => [t.id, t]));
  document.body.dataset.phase = s.phase === 'narration' || player.running ? (s.phase === 'ended' && player.running ? 'narration' : s.phase) : s.phase;
  if (s.phase === 'lobby') renderLobby();
  if (['action', 'clash', 'narration'].includes(s.phase) || player.running) renderArena(prevPhase);
  if (s.phase === 'ended' && !player.running) renderEnded();
  if (s.phase === 'lobby') player.winner = false;
  updateRecap(s);
  updateMood();
});

function send(ev, data) {
  return new Promise((res) => socket.emit(ev, data, (r) => {
    if (r && !r.ok) toast(r.error);
    res(r);
  }));
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 3000);
}

// ---------------- lobby ----------------
function renderLobby() {
  $('#qr').src = state.qr;
  $('#join-url').textContent = state.joinUrl;
  const humans = state.tributes.filter((t) => t.isHuman);
  $('#humans-count').textContent = humans.length;
  $('#tribute-count').textContent = state.tributes.length;
  renderRules();
  const html = info.sectors.map((sec) => {
    const members = state.tributes.filter((t) => t.sector === sec.id);
    const slots = [0, 1].map((i) => {
      const t = members[i];
      if (!t) return '<div class="slot empty">libero</div>';
      const opts = info.sectors.map((s) => `<option value="${s.id}"${s.id === t.sector ? ' selected' : ''}>S${s.id}</option>`).join('');
      const tag = t.isHuman ? (t.ready ? '<span class="tag ready">pronto</span>' : '<span class="tag">sceglie</span>') : '';
      return `<div class="slot ${t.isHuman ? 'human' : 'bot'}" style="${t.isHuman ? `--c:${t.color}` : ''}">
        ${face(t, 'dot')}
        <span class="nm">${esc(fullName(t))}</span>${tag}
        <select data-sector="${t.id}" title="Cambia settore">${opts}</select>
        <button class="x" data-remove="${t.id}" title="Rimuovi">×</button>
      </div>`;
    }).join('');
    return `<div class="sector"><div class="sector-head"><span class="sector-num">${sec.id}</span><span class="sector-name">${esc(sec.name)}</span></div>${slots}</div>`;
  }).join('');
  $('#sectors').innerHTML = html;
}

$('#sectors').addEventListener('change', (e) => {
  const id = e.target.dataset.sector;
  if (id) send('host:sector', { id, sector: Number(e.target.value) });
});
$('#sectors').addEventListener('click', (e) => {
  const id = e.target.dataset.remove;
  if (id) send('host:remove', id);
});
$('#add-bot').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  const name = f.name.value.trim();
  send('host:add-bot', name ? { name } : {});
  f.reset();
  f.name.focus();
});
$('#fill').onclick = () => send('host:fill');
$('#clear-names').onclick = () => send('host:clear-names');
$('#random-sectors').onclick = () => send('host:random-sectors');
// tendina delle regole: pulsanti a scelta singola per ogni impostazione
const fmtSec = (v) => (v >= 60 ? (v % 60 ? `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}` : `${v / 60} min`) : `${v} s`);
function renderRules() {
  const st = state.settings;
  const cur = { actionSeconds: st.actionSeconds, clashSeconds: st.clashSeconds, difficulty: st.difficulty || 'normale', events: st.events || 'medi' };
  for (const seg of $$('.seg')) {
    for (const b of seg.children) b.classList.toggle('sel', String(cur[seg.dataset.setting]) === b.dataset.v);
  }
  const cap = (x) => x[0].toUpperCase() + x.slice(1);
  $('#rules-sum').textContent = `${fmtSec(Number(cur.actionSeconds))} · ${fmtSec(Number(cur.clashSeconds))} · ${cap(cur.difficulty)} · Eventi ${cur.events}`;
}
$('#rules-body').addEventListener('click', (e) => {
  const b = e.target.closest('.seg button');
  if (!b) return;
  const key = b.parentElement.dataset.setting;
  send('host:settings', { [key]: b.dataset.v });
});
function setRulesOpen(open) {
  $('#rules-body').hidden = !open;
  $('#rules').classList.toggle('open', open);
  $('#rules-toggle').setAttribute('aria-expanded', String(open));
}
$('#rules-toggle').onclick = () => setRulesOpen($('#rules-body').hidden);
document.addEventListener('click', (e) => { if (!e.target.closest('#rules') && !$('#rules-body').hidden) setRulesOpen(false); });
$('#start').onclick = () => {
  ac(); // sblocca l'audio con il clic
  const notReady = state.tributes.filter((t) => t.isHuman && !t.ready);
  if (notReady.length && !$('#start').dataset.confirm) {
    $('#start').dataset.confirm = '1';
    $('#start').textContent = `${notReady.length} non pronti: inizia comunque`;
    setTimeout(() => { delete $('#start').dataset.confirm; $('#start').textContent = 'Inizia i Giochi'; }, 4000);
    return;
  }
  send('host:start');
};

// ---------------- partita ----------------
const KIND_ICON = {
  death: 'Caduto', fight: 'Scontro', ally: 'Alleanza', loot: 'Bottino', move: 'Movimento', hazard: 'Arena',
  zone: 'Barriere', sponsor: 'Sponsor', memorial: 'Rintocchi', minor: '', phase: '', winner: '', brutal: 'La più feroce', suspense: 'Ultimi tributi',
};

function renderArena(prevPhase) {
  if (!map) return;
  const s = state;
  if (s.phase === 'narration' && s.narration && s.narration.id !== player.id) {
    playNarration(s.narration);
    return;
  }
  if (player.running) return; // durante il racconto la mappa la guida la narrazione
  document.body.classList.toggle('night', s.time === 'notte');
  map.setNight(s.time === 'notte');
  map.setZones({ closed: s.closed, closing: s.closing });
  map.focusMonolith(!!s.finalCall);
  const aliveSet = new Set(s.tributes.filter((t) => t.alive).map((t) => t.id));
  map.render(s.tributes, { zoneOf: (t) => t.zone, aliveSet, opening: s.bloodbath && s.phase !== 'narration' });
  // fuori dal racconto le posizioni restano segrete: sulla mappa si vedono solo i segni dei caduti
  map.setTokensVisible(s.phase === 'lobby');
  renderHud();
  renderRoster(aliveSet);
  renderOverlay();
  updateSky(s.phase === 'action' ? timerProgress() : 0, s.time === 'notte');
  if (s.phase === 'action' && prevPhase !== 'action') {
    gong();
    map.highlight([]);
  }
}

function phaseLabel(day, time) {
  return `${time === 'giorno' ? 'Giorno' : 'Notte'} ${day}`;
}

function renderHud(over) {
  const s = state;
  const day = over?.day ?? s.day;
  const time = over?.time ?? s.time;
  $('#phase-title').textContent = phaseLabel(day, time);
  const sub = player.running ? 'Cronaca in diretta' : s.phase === 'clash' ? 'Scontro in corso' : s.phase === 'action' ? (s.finalCall ? 'Richiamo finale' : 'Scelte in corso') : (day === 1 && time === 'giorno') ? 'Il bagno di sangue' : '';
  $('#phase-sub').textContent = sub;
  document.body.classList.toggle('live', player.running || s.phase === 'clash');
  const aliveN = over?.alive ?? s.tributes.filter((t) => t.alive).length;
  $('#alive-count').textContent = aliveN;
  $('#dead-count').textContent = s.tributes.length - aliveN;
}

// arco del cielo: il sole (o la luna) avanza da sinistra a destra con il turno o con il racconto
const ARC = { len: 0 };
function updateSky(t, night) {
  const path = $('#arc-path');
  if (!path) return;
  if (!ARC.len) ARC.len = path.getTotalLength();
  const k = Math.min(1, Math.max(0, t || 0));
  const p = path.getPointAtLength(ARC.len * k);
  for (const c of [$('#arc-sun'), $('#arc-halo')]) { c.setAttribute('cx', p.x.toFixed(1)); c.setAttribute('cy', p.y.toFixed(1)); }
  const done = $('#arc-done');
  done.style.strokeDasharray = `${ARC.len}`;
  done.style.strokeDashoffset = `${(ARC.len * (1 - k)).toFixed(1)}`;
  $('#arc-from').textContent = night ? 'Tramonto' : 'Alba';
  $('#arc-to').textContent = night ? 'Alba' : 'Tramonto';
}
function timerProgress() {
  if (!state?.timerEnd) return 0;
  const total = state.phase === 'clash' ? state.settings.clashSeconds : state.settings.actionSeconds;
  return 1 - secondsLeft(state.timerEnd) / total;
}
// orologio dell'arena durante il racconto: il giorno va dalle 6 alle 18, la notte dalle 18 alle 6
function clockAt(i, n, time) {
  const mins = (time === 'notte' ? 18 * 60 : 6 * 60) + Math.round(((i + 0.5) / Math.max(1, n)) * 12 * 60);
  const m = mins % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
const zoneName = (id) => { const z = info?.zones.find((x) => x.id === id); return z ? z.name.replace(/^il /i, '') : ''; };

function renderOverlay() {
  const s = state;
  document.body.classList.remove('clashing');
  const ov = $('#map-overlay');
  const cur = $('#current');
  if (s.phase === 'action') {
    const humans = s.tributes.filter((t) => t.isHuman && (t.alive || t.voting));
    const chips = humans.map((t) => `<span class="chip ${t.hasChosen ? 'done' : ''} ${t.alive ? '' : 'ghost'}" style="--c:${t.color}"><span class="d">${t.alive ? esc(t.name[0]) : '✝'}</span>${esc(t.name)}</span>`).join('');
    const title = s.bloodbath ? 'Sulle piattaforme' : s.finalCall ? 'Richiamo finale' : s.step === 'move' ? 'Turno 1 · Spostamento' : 'Turno 2 · Azione';
    const msg = s.bloodbath ? 'Ventiquattro tributi attendono sulle piattaforme. Quando il gong suonerà, ognuno farà la sua scelta.'
      : s.step === 'move' ? 'Ognuno decide in segreto se restare o spostarsi in una zona vicina. Le posizioni si scopriranno solo nel racconto.'
      : 'Ognuno vede chi ha accanto e sceglie: cercare risorse, riposare, attaccare qualcuno o proporre un\'alleanza.';
    const n = humans.filter((t) => t.hasChosen).length;
    cur.className = 'current k-wait';
    cur.dataset.text = '';
    const key = `${title}|${chips}`;
    if (cur.dataset.key !== key) {
      cur.dataset.key = key;
      cur.innerHTML = `<div class="wait-title">${title}</div><div class="wait-sub">${humans.length ? 'Scegliete in segreto sul telefono' : 'I tributi automatici stanno decidendo'}</div>
        <p class="wait-msg">${msg}</p>
        ${humans.length ? `<div class="chips-head">Hanno scelto <b>${n}</b> / ${humans.length}</div><div class="chips">${chips}</div>` : ''}`;
    }
    ov.innerHTML = '';
  } else if (s.phase === 'clash') {
    document.body.classList.add('clashing');
    const rows = s.clashes.filter((c) => c.human).map((c) => {
      const a = byId(c.a);
      const b = byId(c.b);
      const mid = c.ally ? (c.mode === 'defend' ? '🛡' : '🗡') : '⚔';
      const right = c.ally ? c.ally : b.id;
      const note = c.ally ? (c.mode === 'defend' ? 'difende un alleato?' : 'aiuta un alleato?') : c.mode === 'proposal' ? 'proposta d\'alleanza' : 'attacco · risponde o fugge';
      return `<div class="clash-row ${c.done ? 'done' : ''}"><span class="l">${renderNames(`[[${a.id}]]`, byId)}</span><span class="vs">${mid}</span><span class="r">${renderNames(`[[${right}]]`, byId)}</span>
        <span class="note">${note}</span><span class="st">${c.done ? 'Ha deciso' : 'Sta decidendo…'}</span></div>`;
    }).join('');
    cur.className = 'current k-wait';
    cur.dataset.key = '';
    cur.innerHTML = '<div class="wait-title red">Faccia a faccia</div><p class="wait-msg">Chi è stato attaccato decide se rispondere o scappare, chi riceve una proposta se accettarla, gli alleati se dare man forte. In segreto.</p>';
    ov.innerHTML = `<div class="ov-card"><div class="ov-head"><div><div class="ov-title">Scontri</div><div class="ov-sub">Rispondete sul telefono</div></div><div class="ov-timer" id="ov-timer"></div></div><div class="clash-list">${rows}</div></div>`;
  } else {
    ov.innerHTML = '';
  }
}

// schede in basso a destra: zone in chiusura e giocatori veri
function renderRoster(aliveSet, hideKills = false) {
  const closing = player.running ? player.closingZones || [] : state.closing || [];
  const humans = state.tributes.filter((t) => t.isHuman);
  const zc = closing.length ? `<div class="scard warn"><div class="sc-h">${state.time === 'notte' && !player.running ? 'Sigillate all\'alba' : 'Zone in chiusura'}</div><div class="sc-big">${closing.map((z) => esc(zoneName(z))).join(' · ')}</div></div>` : '';
  const hs = humans.length ? `<div class="scard"><div class="sc-h">Giocatori</div><div class="sc-list">${humans.map((t) => {
    const alive = aliveSet.has(t.id);
    return `<span class="sc-p ${alive ? '' : 'dead'}" style="--c:${t.color};--hp:${alive ? t.hp : 0}"><b>${esc(t.name)}</b>${alive ? `<i></i>${t.kills && !hideKills ? `<em>☠${t.kills}</em>` : ''}` : '<em>✝</em>'}</span>`;
  }).join('')}</div></div>` : '';
  const html = zc + hs;
  const box = $('#side-cards');
  if (box.dataset.html !== html) { box.dataset.html = html; box.innerHTML = html; }
}

// timer
setInterval(() => {
  if (!state) return;
  const el = $('#timer');
  const active = state.phase === 'action' || state.phase === 'clash';
  el.classList.toggle('on', active && !player.running);
  if (!active || player.running) { $('#timer-text').textContent = '--'; return; }
  const left = secondsLeft(state.timerEnd);
  const total = state.phase === 'action' ? state.settings.actionSeconds : state.settings.clashSeconds;
  $('#timer-text').textContent = left;
  const ovt = $('#ov-timer');
  if (ovt) { ovt.textContent = `0:${String(left).padStart(2, '0')}`; ovt.classList.toggle('urgent', left <= 10); }
  if (state.phase === 'action') updateSky(timerProgress(), state.time === 'notte');
  $('#timer-bar').style.strokeDashoffset = String(327 * (1 - left / total));
  el.classList.toggle('urgent', left <= 10);
  if (left <= 5 && left > 0 && left !== tick.last) { tick.last = left; tick(); }
}, 250);

// ---------------- narrazione ----------------
const sleep = (ms) => new Promise((r) => { const t = setTimeout(r, ms); player.wake = () => { clearTimeout(t); r(); }; });

// velocità della cronaca (si cambia dal pulsante in alto, viene ricordata dal browser)
const SPEEDS = [['lenta', 1.5, '0.7×'], ['normale', 1, '1×'], ['veloce', 0.6, '1.5×']];
let speedIdx = 1;
try { const v = Number(localStorage.getItem('arena-speed')); if (v >= 0 && v < SPEEDS.length) speedIdx = v; } catch { /* niente */ }
function updateSpeedButton() { $('#btn-speed').textContent = SPEEDS[speedIdx][2]; $('#btn-speed').title = `Velocità della cronaca: ${SPEEDS[speedIdx][0]}`; }
updateSpeedButton();
$('#btn-speed').onclick = () => {
  speedIdx = (speedIdx + 1) % SPEEDS.length;
  try { localStorage.setItem('arena-speed', String(speedIdx)); } catch { /* niente */ }
  updateSpeedButton();
};

function durationFor(e) {
  const words = e.text.split(/\s+/).length;
  let ms;
  if (e.kind === 'memorial') ms = 4500 + e.ids.length * 1200;
  else if (e.kind === 'winner') ms = 7000;
  else if (e.kind === 'phase') ms = 5000 + words * 60;
  else if (e.kind === 'suspense') ms = 7000 + words * 120;
  else if (e.important || e.kind === 'death') ms = 4500 + words * 170;
  else ms = 2200 + words * 70; // movimenti, riposi e ricerche scorrono veloci: il tempo va a scontri ed eventi
  return ms * SPEEDS[speedIdx][1];
}

// velocità della voce per ogni velocità della cronaca
const SPEECH_RATE = [0.92, 1, 1.12];

// attende finché la voce ha finito (o finché qualcuno preme avanti); risolve true se interrotto
function speak(text) {
  return new Promise((resolve) => {
    player.wake = () => { narrator.stop(); resolve(true); };
    narrator.say(text, { rate: SPEECH_RATE[speedIdx] }).then(() => resolve(false));
  });
}

// mostra un evento per il tempo giusto: con la voce attiva aspetta la fine della lettura più una pausa
async function narrate(e) {
  const base = durationFor(e);
  if (!narrator.active) return sleep(base);
  const t0 = performance.now();
  if (await speak(spoken(e.text, byId))) return;
  const pause = 700 * SPEEDS[speedIdx][1];
  await sleep(Math.max(pause, base * 0.5 - (performance.now() - t0)));
}

async function playNarration(n) {
  player.id = n.id;
  player.running = true;
  player.skip = false;
  player.zones = { ...n.startZones };
  player.alive = new Set(n.startAlive);
  player.opening = n.day === 1 && n.time === 'giorno';
  if (player.opening) player.suspense = false;
  player.nDay = n.day;
  player.nTime = n.time;
  updateMood();
  document.body.dataset.phase = 'narration';
  document.body.classList.remove('clashing');
  document.body.classList.toggle('night', n.time === 'notte');
  map.setNight(n.time === 'notte');
  map.focusMonolith(!!state.finalCall);
  map.setTokensVisible(true);
  if (n.day === 1 && n.time === 'giorno') map.clearMarkers();
  map.highlight([]);
  $('#map-overlay').innerHTML = '';
  $('#feed').innerHTML = '';
  $('#current').innerHTML = '';
  const sealed = new Set(state.closed);
  // all'inizio del racconto le zone appena chiuse non sono ancora sigillate
  n.events.forEach((e) => { if (e.kind === 'zone') (e.zones || []).forEach((z) => sealed.delete(z)); });
  player.closingZones = n.events.filter((e) => e.kind === 'zone').flatMap((e) => e.zones || []);
  map.setZones({ closed: [...sealed], closing: player.closingZones });
  player.nEvents = n.events.length;
  updateSky(0, n.time === 'notte');
  const draw = () => {
    map.render(state.tributes, { zoneOf: (t) => player.zones[t.id] || t.zone, aliveSet: player.alive, opening: player.opening });
    renderRoster(player.alive, true);
    renderHud({ day: n.day, time: n.time, alive: player.alive.size });
  };
  if (n.events[0]) narrator.prefetch(spoken(n.events[0].text, byId), { rate: SPEECH_RATE[speedIdx] });
  draw();
  await sleep(600);
  player.opening = false;

  for (const [i, e] of n.events.entries()) {
    // prepara in anticipo l'audio della frase successiva (voce Fish Audio)
    const nx = n.events[i + 1];
    if (nx && !player.skip && nx.kind !== 'memorial') narrator.prefetch(spoken(nx.text, byId), { rate: SPEECH_RATE[speedIdx] });
    if (player.skip) {
      player.idx = i;
      applyEvent(e, sealed, true);
      continue;
    }
    // da questo momento i telefoni di chi muore qui lo scoprono (insieme al racconto)
    socket.emit('host:narration-progress', { id: n.id, index: i });
    if (e.kind === 'brutal' && e.cam) {
      // l'uccisione più feroce non si racconta a parole: si vede
      applyEvent(e, sealed, true);
      await showBrutalCam(e.cam);
      continue;
    }
    player.idx = i;
    applyEvent(e, sealed, false);
    draw();
    showEvent(e);
    updateSky((i + 1) / n.events.length, n.time === 'notte');
    if (e.kind === 'winner') { player.winner = true; updateMood(); }
    if (e.kind === 'suspense') { player.suspense = true; updateMood(); document.body.classList.add('suspense'); await sleep(900); }
    await narrate(e);
    if (e.kind === 'suspense') document.body.classList.remove('suspense');
  }
  socket.emit('host:narration-progress', { id: n.id, index: n.events.length - 1 });
  draw();
  map.highlight([]);
  if (!player.skip) await showKillcam(n);
  $('#memorial').classList.remove('show');
  await showSummary(n);
  player.running = false;
  socket.emit('host:narration-done', n.id);
  // se il server è già passato oltre, ridisegna
  if (state.phase === 'ended') { document.body.dataset.phase = 'ended'; renderEnded(); }
}

// filmato a schermo intero dell'uccisione più feroce: la versione 3D si carica a parte,
// così se three.js mancasse il resto dello schermo funziona lo stesso (ripiego 2D)
const brutalCam = () => import('./brutalcam.js').catch(() => import('./brutalcam2d.js'));
setTimeout(() => brutalCam().then((m) => m.preloadBrutalCam?.()), 3000);

async function showBrutalCam(cam) {
  const k = byId(cam.killer);
  const v = byId(cam.victim);
  if (!k || !v) return;
  const col = (t) => (t.isHuman ? t.color : '#9aa0aa');
  document.body.classList.add('kc-on');
  music.duck(true);
  // il filmato 3D ha il suo sonoro sintetizzato (colpi, ossa, sangue): gli passiamo il contesto audio
  const { playBrutalCam } = await brutalCam();
  await playBrutalCam($('#brutalcam'), { killer: esc(fullName(k)), victim: esc(fullName(v)), ...(cam.scene ? { weapon: cam.scene === 'dirupo' ? 'mani' : cam.scene, scene: cam.scene === 'dirupo' ? 'dirupo' : undefined } : { weapon: cam.weapon, place: info.zones.find((z) => z.id === cam.zone)?.biome }), killerColor: col(k), victimColor: col(v), audio: audio.on ? ac() : null });
  music.duck(false);
  document.body.classList.remove('kc-on');
}

function applyEvent(e, sealed, silent) {
  Object.assign(player.zones, e.moves || {});
  if (e.kind === 'zone') {
    (e.zones || []).forEach((z) => sealed.add(z));
    player.closingZones = (player.closingZones || []).filter((z) => !sealed.has(z));
    map.setZones({ closed: [...sealed], closing: [] });
  }
  if (e.kind === 'hazard' && e.zones && !silent) map.setZones({ closed: [...sealed], closing: [], hazard: e.zones });
  for (const id of e.deaths || []) {
    player.alive.delete(id);
    if (!silent) { map.kill(id); boom(); }
  }
  if (!silent) map.highlight(e.ids.filter((id) => player.alive.has(id)));
  if (silent) showFeed(e);
}

const KIND_EMOJI = { death: '☠', fight: '⚔', ally: '🤝', loot: '🎒', move: '👣', hazard: '⚡', zone: '⛔', sponsor: '🎁', brutal: '🩸', suspense: '⏳', memorial: '🔔' };
function eventZone(e) {
  if (e.zones?.length) return zoneName(e.zones[0]);
  const id = (e.ids || [])[0];
  return id ? zoneName(player.zones[id] || byId(id)?.zone) : '';
}
function showEvent(e) {
  const cur = $('#current');
  cur.className = `current k-${e.kind}`;
  cur.dataset.text = '1';
  cur.dataset.key = '';
  const people = (e.ids || []).map(byId).filter(Boolean).sort((a, b) => (b.isHuman ? 1 : 0) - (a.isHuman ? 1 : 0)); // prima i giocatori veri
  const showFaces = people.length && !['memorial', 'phase', 'winner'].includes(e.kind) && people.some((t) => t.isHuman);
  const faces = showFaces
    ? `<div class="faces">${people.slice(0, 3).map((t) => face(t, `big ${(e.deaths || []).includes(t.id) ? 'fallen-face' : ''}`)).join('')}${KIND_EMOJI[e.kind] ? `<span class="kemoji">${KIND_EMOJI[e.kind]}</span>` : ''}</div>` : '';
  const zone = eventZone(e);
  const label = KIND_ICON[e.kind];
  const tag = label || zone ? `<div class="etag"><span class="k">${esc(label || 'Cronaca')}</span>${zone ? `<b>${esc(zone)}</b>` : ''}<span class="t">${clockAt(player.idx || 0, player.nEvents || 1, player.nTime)}</span></div>` : '';
  const long = e.text.length > 150;
  cur.innerHTML = `${faces}<div class="txt ${long ? 'long' : ''}">${renderNames(e.text, byId)}</div>${tag}`;
  showFeed(e);
}

function showFeed(e) {
  const feed = $('#feed');
  const div = document.createElement('div');
  div.className = `item ${e.deaths?.length ? 'death' : ''} ${e.important ? 'imp' : ''}`;
  div.innerHTML = `<span class="t">${clockAt(player.idx || 0, player.nEvents || 1, player.nTime)}</span><span class="tx">${renderNames(e.text, byId)}</span><span class="dia">◆</span>`;
  feed.append(div);
  while (feed.children.length > 12) feed.firstChild.remove();
}

// kill cam: un caduto alla volta, con l'animazione della sua fine
async function showKillcam(n) {
  const deaths = n.events.filter((e) => e.deaths?.length).flatMap((e) => e.deaths.map((id) => ({ id, cause: e.cause })));
  if (!deaths.length) return;
  const box = $('#killcam');
  player.memorial = true;
  updateMood();
  box.classList.add('show');
  document.body.classList.add('kc-on');
  for (const [i, d] of deaths.entries()) {
    if (player.skip) break;
    const t = byId(d.id);
    if (!t) continue;
    const killer = d.cause?.killer ? byId(d.cause.killer) : null;
    const anim = animFor(d.cause);
    const sec = info.sectors.find((x) => x.id === t.sector);
    box.innerHTML = `<div class="kc-count"><b>Kill cam</b> ${i + 1} / ${deaths.length}</div><div class="kc-skip">Premi » per saltare</div>
      <div class="kc-card kc-${anim} ${t.isHuman ? 'human' : ''}" style="${t.isHuman ? `--c:${t.color}` : ''}">
        <div class="kc-stage">${face(t, 'kc-face')}${animLayer(anim)}<div class="kc-x"></div></div>
        <div class="kc-name">${esc(fullName(t))}</div>
        <div class="kc-sector">Settore ${t.sector} · ${esc(sec?.name || '')} · ${phaseLabel(n.day, n.time)}</div>
        <div class="kc-cause">${causeText(d.cause, killer ? esc(`${fullName(killer)}`) : null)}</div>
      </div>`;
    setTimeout(() => { if (box.classList.contains('show')) boom(); }, 1100);
    const t0 = performance.now();
    const interrupted = narrator.active
      ? await speak(`${fullName(t)}, Settore ${t.sector}.`)
      : false;
    if (interrupted) continue;
    await sleep(Math.max(900, 4200 * SPEEDS[speedIdx][1] - (performance.now() - t0)));
  }
  box.classList.remove('show');
  document.body.classList.remove('kc-on');
  box.innerHTML = '';
  player.memorial = false;
  updateMood();
}

async function showMemorial(e) {
  const m = $('#memorial');
  const cards = e.ids.map((id, i) => {
    const t = byId(id);
    const sec = info.sectors.find((s) => s.id === t.sector);
    return `<div class="card ${t.isHuman ? 'human' : ''}" style="animation-delay:${0.6 + i * 0.7}s;${t.isHuman ? `--c:${t.color}` : ''}">
      ${face(t, 'portrait')}<div class="name">${esc(fullName(t))}</div>
      <div class="sector">Settore ${t.sector} · ${esc(sec?.name || '')}</div></div>`;
  }).join('');
  m.innerHTML = `<div class="lead">${e.ids.length} ${e.ids.length === 1 ? 'rintocco' : 'rintocchi'} nel cielo</div><h2>I Caduti</h2><div class="fallen">${cards}</div>`;
  m.classList.add('show');
  for (let i = 0; i < e.ids.length && !player.skip; i++) {
    await sleep(700);
    boom();
  }
  if (narrator.active && !player.skip) {
    const names = e.ids.map((id) => spoken(`[[${id}]]`, byId));
    const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : names[0];
    const interrupted = await speak(`${e.ids.length === 1 ? 'Un rintocco' : `${e.ids.length} rintocchi`} nel cielo. Ricordiamo ${who}.`);
    if (!interrupted) await sleep(1500 * SPEEDS[speedIdx][1]);
  } else {
    await sleep(durationFor(e) - e.ids.length * 700);
  }
  m.classList.remove('show');
}

// resoconto di fine fase: resta aperto finché qualcuno preme Continua
function showSummary(n) {
  const box = $('#summary');
  const deaths = n.events.filter((e) => e.deaths && e.deaths.length).flatMap((e) => e.deaths);
  // patti stretti prima, poi protezioni, aiuti e oggetti passati (al massimo 5 righe)
  const allies = n.events.filter((e) => e.kind === 'ally').sort((a, b) => (b.formed ? 1 : 0) - (a.formed ? 1 : 0)).slice(0, 5);
  const aliveAfter = player.alive.size;
  const next = n.events.some((e) => e.kind === 'winner') ? 'Vai al vincitore'
    : n.time === 'giorno' ? `Continua · Notte ${n.day}` : `Continua · Giorno ${n.day + 1}`;
  const list = n.events.filter((e) => e.kind !== 'memorial').map((e) => {
    const cls = e.deaths?.length ? 'death' : e.kind === 'phase' || e.kind === 'winner' ? 'phase' : e.important ? 'imp' : '';
    return `<li class="${cls}">${renderNames(e.text, byId)}</li>`;
  }).join('');
  const fallen = deaths.map((id) => {
    const t = byId(id);
    return `<div class="sum-fallen ${t.isHuman ? 'human' : ''}" style="${t.isHuman ? `--c:${t.color}` : ''}">${face(t, 'd')}
      <span><b>${esc(fullName(t))}</b><small>Settore ${t.sector}</small></span></div>`;
  }).join('') || '<p class="sum-empty">Nessun caduto in questa fase.</p>';
  const al = allies.map((e) => `<div class="sum-line">${renderNames(e.text, byId)}</div>`).join('');
  const brutal = n.events.find((e) => e.kind === 'brutal');
  const recap = phaseRecap(n, byId, aliveAfter);
  box.innerHTML = `<div class="sum-panel">
    <header class="sum-head"><div><div class="sum-eyebrow">Resoconto</div><h2>${phaseLabel(n.day, n.time)}</h2>
      <p class="sum-recap">${esc(recap)}</p></div>
      <div class="sum-stats"><span><b>${deaths.length}</b> ${deaths.length === 1 ? 'caduto' : 'caduti'}</span><span><b>${aliveAfter}</b> in vita</span></div></header>
    <div class="sum-body">
      <ol class="sum-events">${list}</ol>
      <aside class="sum-side"><h3>Caduti</h3>${fallen}${brutal ? `<h3>L'uccisione più feroce</h3><div class="sum-line brutal">${renderNames(brutal.text.replace(/^L'uccisione più feroce: /, ''), byId)}</div>` : ''}${al ? `<h3>Alleanze</h3>${al}` : ''}</aside>
    </div>
    <footer class="sum-foot"><div class="sum-ready" id="sum-ready"><span class="muted">Rileggete con calma. Si prosegue quando tutti premono <b>PRONTO</b> sul telefono.</span></div>
      <button class="btn ghost" id="sum-continue" title="Per chi gioca senza telefoni">${next}</button></footer>
  </div>`;
  box.classList.add('show');
  return new Promise((resolve) => {
    const done = () => {
      narrator.stop();
      box.classList.remove('show');
      player.summaryDone = null;
      resolve();
    };
    player.summaryDone = done;
    player.summaryId = n.id;
    $('#sum-continue').onclick = done;
    send('host:recap', n.id); // i telefoni mostrano PRONTO
    updateRecap(state);
    // breve stacco parlato: il riassunto della fase, letto con calma
    setTimeout(() => { if (player.summaryDone === done) narrator.say(recap, { rate: SPEECH_RATE[speedIdx] * 0.96 }); }, 700);
  });
}

// chi ha già premuto PRONTO; quando ci sono tutti il resoconto si chiude da solo
function updateRecap(s) {
  const r = s?.recap;
  if (!player.summaryDone || !r || r.id !== player.summaryId) return;
  if (r.done) { player.summaryDone(); return; }
  const el = $('#sum-ready');
  if (!el) return;
  const chip = (id, ok) => { const t = byId(id); return t ? `<span class="rchip ${ok ? 'ok' : ''}" style="--c:${t.color}">${ok ? '✓ ' : ''}${esc(t.name)}</span>` : ''; };
  const total = r.ready.length + r.waiting.length;
  el.innerHTML = total
    ? `<span class="muted">Pronti <b>${r.ready.length}</b> su ${total} · premete <b>PRONTO</b> sul telefono</span><div class="rchips">${r.ready.map((id) => chip(id, true)).join('')}${r.waiting.map((id) => chip(id, false)).join('')}</div>`
    : '<span class="muted">Nessun telefono collegato: premi Continua per andare avanti.</span>';
}

// vai alla fine della partita: due passaggi (pulsante, poi conferma), niente finestre del browser
$('#btn-end').onclick = () => { $('#endgame').hidden = false; };
$('#end-no').onclick = () => { $('#endgame').hidden = true; };
$('#end-yes').onclick = async () => {
  $('#endgame').hidden = true;
  const r = await send('host:end-game');
  if (r?.ok) location.reload(); // riparte dalla schermata del vincitore, interrompendo racconto e filmati
};

$('#btn-skip').onclick = () => {
  if (player.summaryDone) { player.summaryDone(); return; }
  if (player.running) {
    player.skip = true;
    narrator.stop();
    player.wake?.();
  } else if (state && (state.phase === 'action' || state.phase === 'clash')) {
    send('host:skip');
  }
};
$('#btn-audio').onclick = (e) => {
  audio.on = !audio.on;
  e.target.classList.toggle('off', !audio.on);
  if (audio.on) ac();
  startMusic();
  music.setEnabled(audio.on);
};
// voce narrante: pulsante in alto e scelta della voce nella lobby
function updateVoiceButton() {
  const b = $('#btn-voice');
  b.classList.toggle('off', !narrator.active);
  b.title = !narrator.supported && !narrator.fish ? 'Voce narrante non disponibile in questo browser' : narrator.enabled ? 'Voce narrante: attiva' : 'Voce narrante: spenta';
}
updateVoiceButton();
$('#btn-voice').onclick = () => {
  narrator.setEnabled(!narrator.enabled);
  updateVoiceButton();
  if (narrator.enabled) narrator.say('Voce narrante attiva.');
};
function fillVoices() {
  const sel = $('#voice-pick');
  const list = narrator.voices();
  if (!narrator.fish && (!narrator.supported || !list.length)) { sel.closest('label').style.display = 'none'; return; }
  sel.closest('label').style.display = '';
  sel.innerHTML = `<option value="off">nessuna</option>${narrator.fish ? `<option value="fish">${esc(narrator.serverLabel)}</option>` : ''}${list.map((v) => `<option value="${esc(v.name)}">${esc(v.name.replace(/\s*\(.*\)$/, ''))}</option>`).join('')}`;
  sel.value = !narrator.enabled ? 'off' : narrator.useFish ? 'fish' : narrator.voice?.name || 'off';
  updateVoiceButton();
}
fillVoices();
narrator.onChange = fillVoices;
if (narrator.supported) speechSynthesis.addEventListener?.('voiceschanged', fillVoices);
$('#voice-pick').onchange = (e) => {
  const v = e.target.value;
  if (v === 'off') narrator.setEnabled(false);
  else { narrator.setEnabled(true); narrator.setVoice(v); narrator.say('Benvenuti ai Giochi dei Ventiquattro.'); }
  updateVoiceButton();
};

document.addEventListener('keydown', (e) => {
  if (player.summaryDone && (e.key === 'Enter' || e.key === 'ArrowRight')) { player.summaryDone(); return; }
  if (e.key === 'ArrowRight' && player.running) player.wake?.();
});

// ---------------- fine partita ----------------
function renderEnded() {
  const w = byId(state.winnerId);
  if (!w) return;
  const sec = info.sectors.find((s) => s.id === w.sector);
  $('#winner').style.cssText = w.isHuman ? `--c:${w.color}` : '';
  $('#winner').innerHTML = `<div class="crown">Vince i Giochi dei Ventiquattro</div>${face(w, 'wface')}<div class="wname">${esc(fullName(w))}</div>
    <div class="wsub">Settore ${w.sector} · ${esc(sec?.name || '')} · ${w.kills} ${w.kills === 1 ? 'eliminazione' : 'eliminazioni'} · ${state.day} giorni nell'arena</div>`;
  const ranked = [...state.tributes].sort((a, b) => (b.alive ? 1e9 : b.deathOrder) - (a.alive ? 1e9 : a.deathOrder));
  $('#ranking').innerHTML = ranked.map((t, i) => `<div class="rank ${t.isHuman ? 'human' : ''}" style="${t.isHuman ? `--c:${t.color}` : ''}">
    <b>${i + 1}</b>${face(t, 'rd')}<span class="n">${esc(fullName(t))}</span><span class="k">${t.kills ? `×${t.kills}` : ''}</span></div>`).join('');
}
$('#new-game').onclick = () => { player.id = null; send('host:new-game'); };
