// Schermo principale: lobby, mappa, cronaca, memoriale e fine partita.
import { esc, renderNames, initials, syncClock, secondsLeft, $, $$ } from '/shared/common.js';
import { ArenaMap } from './map.js';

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
  $('#action-seconds').value = state.settings.actionSeconds;
  $('#clash-seconds').value = state.settings.clashSeconds;
  const html = info.sectors.map((sec) => {
    const members = state.tributes.filter((t) => t.sector === sec.id);
    const slots = [0, 1].map((i) => {
      const t = members[i];
      if (!t) return '<div class="slot empty">libero</div>';
      const opts = info.sectors.map((s) => `<option value="${s.id}"${s.id === t.sector ? ' selected' : ''}>S${s.id}</option>`).join('');
      const tag = t.isHuman ? (t.ready ? '<span class="tag ready">pronto</span>' : '<span class="tag">sceglie</span>') : '';
      return `<div class="slot ${t.isHuman ? 'human' : 'bot'}" style="${t.isHuman ? `--c:${t.color}` : ''}">
        <span class="dot">${esc(initials(t))}</span>
        <span class="nm">${esc(t.name)} ${esc(t.surname)}</span>${tag}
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
  const surname = f.surname.value.trim();
  send('host:add-bot', name && surname ? { name, surname } : {});
  f.reset();
  f.name.focus();
});
$('#fill').onclick = () => send('host:fill');
$('#random-sectors').onclick = () => send('host:random-sectors');
$('#action-seconds').onchange = (e) => send('host:settings', { actionSeconds: e.target.value });
$('#clash-seconds').onchange = (e) => send('host:settings', { clashSeconds: e.target.value });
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
  zone: 'Barriere', sponsor: 'Sponsor', memorial: 'Rintocchi', minor: '', phase: '', winner: '',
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
  const aliveSet = new Set(s.tributes.filter((t) => t.alive).map((t) => t.id));
  map.render(s.tributes, { zoneOf: (t) => t.zone, aliveSet, opening: s.bloodbath && s.phase !== 'narration' });
  renderHud();
  renderRoster(aliveSet);
  renderOverlay();
  if (s.phase === 'action' || s.phase === 'clash') {
    const cur = $('#current');
    const msg = s.phase === 'clash' ? 'Alcuni tributi si sono trovati faccia a faccia. Le loro scelte decideranno chi resta in piedi.'
      : s.bloodbath ? 'Ventiquattro tributi attendono sulle piattaforme. Quando il gong suonerà, ognuno farà la sua scelta.'
      : 'Le scelte sono segrete. La cronaca riprenderà quando tutti avranno deciso.';
    cur.className = 'current k-phase';
    cur.dataset.text = '';
    cur.innerHTML = `<div class="txt waiting">${msg}</div>`;
  }
  if (s.phase === 'action' && prevPhase !== 'action') {
    gong();
    map.clearMarkers();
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
  const sub = s.finalCall ? 'Richiamo finale' : (day === 1 && time === 'giorno') ? 'Il bagno di sangue' : time === 'giorno' ? 'Il sole è alto' : 'Il buio protegge e inganna';
  $('#phase-sub').textContent = sub;
  const aliveN = over?.alive ?? s.tributes.filter((t) => t.alive).length;
  $('#alive-count').textContent = aliveN;
  let status = '';
  if (s.phase === 'action') status = '<span class="pill">I tributi scelgono</span>';
  else if (s.phase === 'clash') status = '<span class="pill red">Scontro</span>';
  else if (player.running) status = '<span class="pill">Cronaca</span>';
  $('#hud-status').innerHTML = status;
}

function renderOverlay() {
  const s = state;
  const ov = $('#map-overlay');
  if (s.phase === 'action') {
    const humans = s.tributes.filter((t) => t.isHuman && t.alive);
    const chips = humans.map((t) => `<span class="chip ${t.hasChosen ? 'done' : ''}" style="--c:${t.color}"><span class="d">${esc(t.name[0])}</span>${esc(t.name)}</span>`).join('');
    const closing = s.closing.length ? `<div class="ov-sub" style="color:#ffb4a6">Al tramonto si sigilleranno: ${s.closing.map((z) => esc(info.zones.find((x) => x.id === z).name)).join(', ')}</div>` : '';
    ov.innerHTML = `<div class="ov-card"><div class="ov-title">${s.bloodbath ? 'Sulle piattaforme' : 'Fase decisionale'}</div>
      <div class="ov-sub">${humans.length ? 'Scegliete in segreto sul telefono' : 'I tributi automatici stanno decidendo'}</div>${closing}
      ${humans.length ? `<div class="chips">${chips}</div>` : ''}</div>`;
  } else if (s.phase === 'clash') {
    const rows = s.clashes.filter((c) => c.human).map((c) => {
      const a = byId(c.a);
      const b = byId(c.b);
      return `<div class="clash-row ${c.done ? 'done' : ''}"><span>${renderNames(`[[${a.id}]]`, byId)}</span><span class="vs">⚔</span><span>${renderNames(`[[${b.id}]]`, byId)}</span></div>`;
    }).join('');
    ov.innerHTML = `<div class="ov-card"><div class="ov-title" style="color:#ffb4a6">Faccia a faccia</div>
      <div class="ov-sub">Attaccare, fuggire o proporre un'alleanza? Si decide insieme, in segreto.</div><div class="clash-list">${rows}</div></div>`;
  } else {
    ov.innerHTML = '';
  }
  // evidenzia sulla mappa chi è coinvolto negli scontri
  if (s.phase === 'clash') map.highlight(s.clashes.filter((c) => c.human).flatMap((c) => [c.a, c.b]));
}

function renderRoster(aliveSet, hideKills = false) {
  const list = [...state.tributes].sort((a, b) => a.sector - b.sector);
  $('#roster').innerHTML = list.map((t) => {
    const alive = aliveSet.has(t.id);
    const hp = alive ? t.hp : 0;
    const hpc = hp > 60 ? '#8fd18a' : hp > 30 ? '#e6c25a' : '#e2533b';
    return `<div class="rt ${t.isHuman ? 'human' : ''} ${alive ? '' : 'dead'}" style="--hp:${hp};--hpc:${hpc};${t.isHuman ? `--c:${t.color}` : ''}" title="${esc(t.name)} ${esc(t.surname)}">
      <span class="sec">${t.sector}</span>${t.kills && !hideKills ? `<span class="kills">${t.kills}</span>` : ''}
      <div class="av"><i>${esc(initials(t))}</i></div><div class="nm">${esc(t.name)}</div></div>`;
  }).join('');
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
  $('#timer-bar').style.strokeDashoffset = String(327 * (1 - left / total));
  el.classList.toggle('urgent', left <= 10);
  if (left <= 5 && left > 0 && left !== tick.last) { tick.last = left; tick(); }
}, 250);

// ---------------- narrazione ----------------
const sleep = (ms) => new Promise((r) => { const t = setTimeout(r, ms); player.wake = () => { clearTimeout(t); r(); }; });

function durationFor(e) {
  const words = e.text.split(/\s+/).length;
  if (e.kind === 'memorial') return 3500 + e.ids.length * 900;
  if (e.kind === 'winner') return 6000;
  if (e.kind === 'phase') return 3800;
  if (e.important || e.kind === 'death') return 2600 + words * 140;
  return 1300 + words * 70;
}

async function playNarration(n) {
  player.id = n.id;
  player.running = true;
  player.skip = false;
  player.zones = { ...n.startZones };
  player.alive = new Set(n.startAlive);
  player.opening = n.day === 1 && n.time === 'giorno';
  document.body.dataset.phase = 'narration';
  document.body.classList.toggle('night', n.time === 'notte');
  map.setNight(n.time === 'notte');
  map.highlight([]);
  $('#map-overlay').innerHTML = '';
  $('#feed').innerHTML = '';
  $('#current').innerHTML = '';
  const sealed = new Set(state.closed);
  // all'inizio del racconto le zone appena chiuse non sono ancora sigillate
  n.events.forEach((e) => { if (e.kind === 'zone') (e.zones || []).forEach((z) => sealed.delete(z)); });
  map.setZones({ closed: [...sealed], closing: n.events.filter((e) => e.kind === 'zone').flatMap((e) => e.zones || []) });
  const draw = () => {
    map.render(state.tributes, { zoneOf: (t) => player.zones[t.id] || t.zone, aliveSet: player.alive, opening: player.opening });
    renderRoster(player.alive, true);
    renderHud({ day: n.day, time: n.time, alive: player.alive.size });
  };
  draw();
  await sleep(600);
  player.opening = false;

  for (const e of n.events) {
    if (player.skip) {
      applyEvent(e, sealed, true);
      continue;
    }
    applyEvent(e, sealed, false);
    draw();
    showEvent(e);
    if (e.kind === 'memorial') await showMemorial(e);
    else await sleep(durationFor(e));
  }
  draw();
  map.highlight([]);
  $('#memorial').classList.remove('show');
  player.running = false;
  socket.emit('host:narration-done', n.id);
  // se il server è già passato oltre, ridisegna
  if (state.phase === 'ended') { document.body.dataset.phase = 'ended'; renderEnded(); }
}

function applyEvent(e, sealed, silent) {
  Object.assign(player.zones, e.moves || {});
  if (e.kind === 'zone') {
    (e.zones || []).forEach((z) => sealed.add(z));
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

function showEvent(e) {
  const cur = $('#current');
  if (cur.dataset.text) showFeed(JSON.parse(cur.dataset.ev));
  cur.className = `current k-${e.kind}`;
  cur.dataset.text = '1';
  cur.dataset.ev = JSON.stringify(e);
  const icon = KIND_ICON[e.kind] ? `<span class="icon">${KIND_ICON[e.kind]}</span>` : '';
  cur.innerHTML = `${icon}<div class="txt">${renderNames(e.text, byId)}</div>`;
}

function showFeed(e) {
  const feed = $('#feed');
  const div = document.createElement('div');
  div.className = `item ${e.kind === 'death' ? 'death' : ''} ${e.important ? 'imp' : ''}`;
  div.innerHTML = renderNames(e.text, byId);
  feed.prepend(div);
  while (feed.children.length > 30) feed.lastChild.remove();
}

async function showMemorial(e) {
  const m = $('#memorial');
  const cards = e.ids.map((id, i) => {
    const t = byId(id);
    const sec = info.sectors.find((s) => s.id === t.sector);
    return `<div class="card ${t.isHuman ? 'human' : ''}" style="animation-delay:${0.6 + i * 0.7}s;${t.isHuman ? `--c:${t.color}` : ''}">
      <div class="portrait">${esc(initials(t))}</div><div class="name">${esc(t.name)} ${esc(t.surname)}</div>
      <div class="sector">Settore ${t.sector} · ${esc(sec?.name || '')}</div></div>`;
  }).join('');
  m.innerHTML = `<div class="lead">${e.ids.length} ${e.ids.length === 1 ? 'rintocco' : 'rintocchi'} nel cielo</div><h2>I Caduti</h2><div class="fallen">${cards}</div>`;
  m.classList.add('show');
  for (let i = 0; i < e.ids.length && !player.skip; i++) {
    await sleep(700);
    boom();
  }
  await sleep(durationFor(e) - e.ids.length * 700);
  m.classList.remove('show');
}

$('#btn-skip').onclick = () => {
  if (player.running) {
    player.skip = true;
    player.wake?.();
  } else if (state && (state.phase === 'action' || state.phase === 'clash')) {
    send('host:skip');
  }
};
$('#btn-audio').onclick = (e) => {
  audio.on = !audio.on;
  e.target.classList.toggle('off', !audio.on);
  if (audio.on) ac();
};
document.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight' && player.running) player.wake?.();
});

// ---------------- fine partita ----------------
function renderEnded() {
  const w = byId(state.winnerId);
  if (!w) return;
  const sec = info.sectors.find((s) => s.id === w.sector);
  $('#winner').style.cssText = w.isHuman ? `--c:${w.color}` : '';
  $('#winner').innerHTML = `<div class="crown">Vincitore dei Giochi</div><div class="wname">${esc(w.name)} ${esc(w.surname)}</div>
    <div class="wsub">Settore ${w.sector} · ${esc(sec?.name || '')} · ${w.kills} ${w.kills === 1 ? 'eliminazione' : 'eliminazioni'}</div>`;
  const ranked = [...state.tributes].sort((a, b) => (b.alive ? 1e9 : b.deathOrder) - (a.alive ? 1e9 : a.deathOrder));
  $('#ranking').innerHTML = ranked.map((t, i) => `<div class="rank ${t.isHuman ? 'human' : ''}" style="${t.isHuman ? `--c:${t.color}` : ''}">
    <b>${i + 1}</b><span class="n">${esc(t.name)} ${esc(t.surname)}</span><span class="k">${t.kills ? `${t.kills} ⚔` : ''}</span></div>`).join('');
}
$('#new-game').onclick = () => { player.id = null; send('host:new-game'); };
