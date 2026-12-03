// Telefono del giocatore: ingresso, doti, scelte segrete, scontri, sponsor.
import { esc, syncClock, secondsLeft, $, $$ } from '/shared/common.js';

const socket = io();
const TOKEN_KEY = 'arena-token';
let info = null;
let view = null;
let draftStats = null;
let pendingAction = null; // azione con destinazione da scegliere
let sponsorTarget = null;
let lastPhaseKey = '';

function getToken() { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } }
function setToken(t) { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* niente */ } }

function show(id) {
  $$('.screen').forEach((s) => s.classList.toggle('on', s.id === id));
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2800);
}
function send(ev, data) {
  return new Promise((res) => socket.emit(ev, data, (r) => {
    if (r && !r.ok) toast(r.error);
    res(r || {});
  }));
}
function avatarStyle(t) {
  return t.avatar ? `style="background-image:url('${esc(t.avatar)}')"` : '';
}
function avatarDiv(t, cls = 'avatar') {
  return `<div class="${cls} ${t.avatar ? 'has-img' : ''}" ${avatarStyle(t)}>${t.avatar ? '' : esc(t.name[0])}</div>`;
}
function vibrate(p) { try { navigator.vibrate?.(p); } catch { /* niente */ } }

socket.on('static', (s) => { info = s; });
socket.on('connect', async () => {
  const token = getToken();
  if (token) {
    const r = await send('player:resume', token);
    if (r.found) return;
    setToken(null);
  }
  show('s-join');
});
socket.on('disconnect', () => show('s-loading'));

$('#join-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const r = await send('player:join', { name: f.name.value.trim(), surname: f.surname.value.trim() });
  if (r.ok) setToken(r.token);
});

socket.on('player:state', (v) => {
  const prev = view;
  view = v;
  if (!v) { setToken(null); show('s-join'); return; }
  syncClock(v.serverNow);
  document.documentElement.style.setProperty('--me', v.me.color || '#d8b45a');
  const key = `${v.phase}-${v.day}-${v.time}`;
  if (key !== lastPhaseKey) {
    lastPhaseKey = key;
    pendingAction = null;
    if (v.phase === 'clash' && v.clash) vibrate([200, 100, 200]);
    else if (v.phase === 'action' && v.me.alive) vibrate(120);
  }
  render(prev);
});

function render() {
  const v = view;
  if (v.phase === 'lobby') return renderStats();
  if (v.phase === 'ended') return renderEnded();
  if (!v.me.alive) return renderDead();
  if (v.phase === 'clash' && v.clash) return renderClash();
  renderGame();
}

// ---------- doti ----------
function renderStats() {
  const v = view;
  if (!draftStats || !v.me.ready) draftStats = draftStats || { ...v.me.stats };
  show('s-stats');
  const fp = $('#face-preview');
  if ($('#emoji-maker').hidden) {
    fp.style.backgroundImage = v.me.avatar ? `url('${v.me.avatar}')` : '';
    fp.textContent = v.me.avatar ? '' : v.me.name[0];
  }
  $('#stats-head').innerHTML = `${avatarDiv(v.me)}<div><div class="me-name">${esc(v.me.name)} ${esc(v.me.surname)}</div>
    <div class="muted small">Settore ${v.me.sector ?? '?'} · ${esc(info?.sectors.find((s) => s.id === v.me.sector)?.name || '')}</div></div>`;
  $('#s-stats').classList.toggle('ready', v.me.ready);
  drawStats();
}
function drawStats() {
  if (!info) return;
  const used = Object.values(draftStats).reduce((a, b) => a + b, 0);
  const left = info.statPoints - used;
  $('#points-total').textContent = info.statPoints;
  $('#points-left').textContent = left;
  $('#stat-rows').innerHTML = info.statKeys.map((k) => {
    const val = draftStats[k];
    const pips = Array.from({ length: info.statMax }, (_, i) => `<span class="pip ${i < val ? 'on' : ''}"></span>`).join('');
    return `<div class="stat-row"><div><div class="stat-name">${info.statLabels[k]}</div><div class="pips">${pips}</div></div>
      <div class="steppers"><button class="step" data-k="${k}" data-d="-1" ${val <= info.statMin ? 'disabled' : ''}>−</button>
      <button class="step" data-k="${k}" data-d="1" ${val >= info.statMax || left <= 0 ? 'disabled' : ''}>+</button></div></div>`;
  }).join('');
  $('#stats-confirm').disabled = left !== 0;
  $('#stats-confirm').textContent = left === 0 ? (view.me.ready ? 'Aggiorna doti' : 'Conferma') : `Distribuisci ancora ${left} punti`;
}
$('#stat-rows').addEventListener('click', (e) => {
  const b = e.target.closest('.step');
  if (!b) return;
  draftStats[b.dataset.k] += Number(b.dataset.d);
  drawStats();
});
$('#stats-confirm').onclick = () => send('player:stats', draftStats);

// ---------- partita ----------
const ZONE_WORD = (v) => (v.me.zone === 'centro' ? 'Al Monolite' : `Zona: ${v.me.zoneName}`);

function statusCard(v) {
  const me = v.me;
  const tags = [];
  if (me.weapon) tags.push(`<span class="tag weapon">⚔ ${esc(me.weapon)}</span>`);
  me.items.filter((i) => i !== me.weapon).forEach((i) => tags.push(`<span class="tag">${esc(i)}</span>`));
  me.allyNames.forEach((n) => tags.push(`<span class="tag ally">🤝 ${esc(n)}</span>`));
  if (me.zoneClosing) tags.push('<span class="tag warn">La tua zona si sigilla al tramonto!</span>');
  if (me.kills) tags.push(`<span class="tag">${me.kills} eliminazioni</span>`);
  return `<div class="status-top">${avatarDiv(me)}<div><b>${esc(me.name)} ${esc(me.surname)}</b>
      <div class="muted small">Settore ${me.sector}</div></div></div>
    <div class="bars"><span>Salute</span><div class="bar hp"><i style="width:${me.hp}%;background-position:${100 - me.hp}% 0"></i></div><span>${me.hp}</span>
      <span>Energia</span><div class="bar en"><i style="width:${me.energy}%"></i></div><span>${me.energy}</span></div>
    ${tags.length ? `<div class="tags">${tags.join('')}</div>` : ''}`;
}

function renderGame() {
  const v = view;
  show('s-game');
  $('#g-phase').textContent = `${v.time === 'giorno' ? 'Giorno' : 'Notte'} ${v.day}`;
  $('#g-zone').textContent = v.finalCall ? 'Richiamo finale al Monolite' : ZONE_WORD(v);
  $('#g-status').innerHTML = statusCard(v);
  const main = $('#g-main');
  if (v.phase === 'action' && v.options.length) {
    if (pendingAction) {
      const opt = v.options.find((o) => o.action === pendingAction);
      main.innerHTML = `<div class="card"><button class="back" id="back">‹ Indietro</button><h2>${esc(opt.label)}: dove?</h2>
        <div class="targets">${opt.targets.map((t) => `<button class="target ${t.closing ? 'closing' : ''}" data-target="${t.id}">${esc(t.name)}</button>`).join('')}</div></div>`;
    } else {
      const title = v.bloodbath ? 'Il gong sta per suonare. Cosa fai?' : 'Cosa fai?';
      main.innerHTML = `<div class="options"><div class="muted small">${title}</div>${v.options.map((o) => `<button class="opt" data-action="${o.action}"><b>${esc(o.label)}</b><small>${esc(o.desc)}</small></button>`).join('')}</div>`;
    }
  } else if (v.phase === 'action' && v.chosen) {
    main.innerHTML = `<div class="card chosen"><div class="muted small caps">Scelta inviata</div><div class="big">${esc(v.chosen.label)}${v.chosen.target ? ` → ${esc(v.chosen.target)}` : ''}</div>
      <div class="muted small">Aspetta gli altri tributi.</div></div>`;
  } else if (v.phase === 'clash') {
    main.innerHTML = '<div class="card watch"><div class="eye">⚔</div><p>Altri tributi si stanno affrontando.<br>Guarda lo schermo grande.</p></div>';
  } else {
    main.innerHTML = '<div class="card watch"><div class="eye">👁</div><p>Guarda lo schermo grande:<br>la cronaca è in corso.</p></div>';
  }
  const rep = v.report || [];
  $('#g-report').style.display = rep.length && v.phase !== 'narration' ? '' : 'none';
  $('#g-report-body').innerHTML = rep.map((l) => `<p>${esc(l)}</p>`).join('');
}

$('#g-main').addEventListener('click', (e) => {
  const opt = e.target.closest('[data-action]');
  const tgt = e.target.closest('[data-target]');
  if (e.target.id === 'back') { pendingAction = null; renderGame(); return; }
  if (opt) {
    const o = view.options.find((x) => x.action === opt.dataset.action);
    if (o.targets) { pendingAction = o.action; renderGame(); return; }
    send('player:choose', { action: o.action });
  }
  if (tgt) {
    send('player:choose', { action: pendingAction, target: tgt.dataset.target });
    pendingAction = null;
  }
});

// ---------- scontro ----------
function renderClash() {
  const c = view.clash;
  show('s-clash');
  const o = c.opponent;
  const desc = [`Settore ${o.sector}`, o.weapon ? `impugna: ${o.weapon}` : 'sembra disarmato', o.hp < 50 ? 'è ferito' : 'sembra in forze'];
  $('#c-opp').innerHTML = `${o.avatar ? `<div class="opp-face" style="background-image:url('${esc(o.avatar)}')"></div>` : ''}<div class="oname" style="${o.isHuman ? `color:${o.color}` : ''}">${esc(o.name)} ${esc(o.surname)}</div><div class="odesc">${desc.join(' · ')}</div>`;
  $('#s-clash').classList.toggle('picked', !!c.chosen);
  const labels = { attacca: 'Attacca', fuggi: 'Fuggi', alleanza: 'Proponi alleanza' };
  $('#c-wait').innerHTML = c.chosen ? `<div class="muted small caps">Hai scelto</div><div class="big">${labels[c.chosen]}</div><p>Il destino si deciderà sullo schermo grande.</p>` : '';
}
$('#c-buttons').addEventListener('click', (e) => {
  const b = e.target.closest('[data-c]');
  if (b) send('player:clash', b.dataset.c);
});

// ---------- eliminato / sponsor ----------
function renderDead() {
  const v = view;
  show('s-dead');
  $('#d-place').textContent = v.placement ? `Posizione finale: ${v.placement}ª su 24.` : '';
  const sp = v.sponsor;
  if (!sp) { $('#d-sponsor').innerHTML = ''; return; }
  if (!sp.canGift) {
    $('#d-sponsor').innerHTML = '<h2>Sponsor</h2><p class="muted">Hai già mandato il tuo regalo oggi. Domani potrai aiutare ancora qualcuno.</p>';
    return;
  }
  if (sponsorTarget && !sp.targets.find((t) => t.id === sponsorTarget)) sponsorTarget = null;
  $('#d-sponsor').innerHTML = `<h2>Diventa sponsor</h2><p class="muted small">Una volta al giorno puoi inviare un regalo a un tributo ancora in vita.</p>
    <div class="sponsor-list">${sp.targets.map((t) => `<div class="sp ${sponsorTarget === t.id ? 'sel' : ''}" data-sp="${t.id}"><span class="d ${t.avatar ? 'has-img' : ''}" style="${t.color ? `background-color:${t.color};` : ''}${t.avatar ? `background-image:url('${esc(t.avatar)}')` : ''}">${t.avatar ? '' : esc(t.name[0])}</span>
      <span>${esc(t.name)}</span><span class="hp">S${t.sector} · ${t.hp}♥</span></div>`).join('')}</div>
    ${sponsorTarget ? `<div class="gifts"><button class="gift" data-gift="kit">Kit medico</button><button class="gift" data-gift="razioni">Razioni</button><button class="gift" data-gift="arma">Arma</button></div>` : ''}`;
}
$('#d-sponsor').addEventListener('click', async (e) => {
  const s = e.target.closest('[data-sp]');
  const g = e.target.closest('[data-gift]');
  if (s) { sponsorTarget = s.dataset.sp; renderDead(); }
  if (g && sponsorTarget) {
    const r = await send('player:sponsor', { to: sponsorTarget, gift: g.dataset.gift });
    if (r.ok) { toast('Regalo inviato: arriverà nel prossimo turno.'); sponsorTarget = null; }
  }
});

// ---------- fine ----------
function renderEnded() {
  const v = view;
  show('s-ended');
  $('#e-winner').textContent = v.winner ? v.winner.name : '';
  $('#e-me').textContent = v.winner && v.winner.id === v.me.id ? 'Sei tu. Hai vinto i Giochi!' : v.placement ? `Posizione finale: ${v.placement}ª su 24.` : '';
}

// ---------- timer ----------
setInterval(() => {
  if (!view) return;
  const active = view.phase === 'action' || view.phase === 'clash';
  const left = active ? secondsLeft(view.timerEnd) : null;
  for (const el of [$('#g-timer'), $('#c-timer')]) {
    el.textContent = active ? left : '--';
    el.classList.toggle('urgent', active && left <= 10);
    el.classList.toggle('idle', !active);
  }
}, 250);

// ---------- volto: selfie, galleria o avatar emoji ----------
const SIZE = 320;
function squareCanvas() {
  const c = document.createElement('canvas');
  c.width = SIZE;
  c.height = SIZE;
  return c;
}
async function uploadCanvas(c) {
  const data = c.toDataURL('image/jpeg', 0.85);
  const r = await send('player:avatar', data);
  if (r.ok) toast('Volto salvato!');
}
async function fromFile(file) {
  if (!file) return;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = squareCanvas();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) / 2;
    c.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, SIZE, SIZE);
    await uploadCanvas(c);
  } catch {
    toast('Non riesco a leggere questa immagine.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
for (const id of ['#face-camera', '#face-gallery']) {
  $(id).addEventListener('change', (e) => { fromFile(e.target.files[0]); e.target.value = ''; });
}

const PEOPLE = ['🧑', '👩', '👨', '🧔', '👱', '👩‍🦰', '👨‍🦰', '👩‍🦱', '👨‍🦱', '👩‍🦳', '👨‍🦲', '🧕', '👸', '🤴', '🥷', '🧙', '🧝', '🦸'];
const OTHERS = ['😎', '🤠', '🤓', '😈', '💀', '👽', '🤖', '🦊', '🐺', '🦁', '🐯', '🐻', '🐼', '🐸', '🦅', '🐉', '🔥', '⚡'];
const TONES = ['', '🏻', '🏼', '🏽', '🏾', '🏿'];
const BGS = ['#ff4d4d', '#ffb020', '#6be05b', '#2fe0c2', '#38b6ff', '#6c7bff', '#b05cff', '#ff5cc8', '#1d222c', '#f3e7c9'];
const maker = { emoji: PEOPLE[0], tone: 0, bg: null };

function withTone(e, tone) {
  if (!PEOPLE.includes(e) || !TONES[tone]) return e;
  const chars = [...e];
  chars.splice(1, 0, TONES[tone]);
  return chars.join('');
}
function drawMaker() {
  const bg = maker.bg || view?.me.color || '#d8b45a';
  $('#emoji-grid').innerHTML = [...PEOPLE, ...OTHERS].map((e) => `<button type="button" data-emoji="${e}" class="${e === maker.emoji ? 'sel' : ''}">${withTone(e, maker.tone)}</button>`).join('');
  const tones = TONES.map((t, i) => `<button type="button" data-tone="${i}" class="${i === maker.tone ? 'sel' : ''}" style="background:${['#ffcc4d', '#f7dece', '#f3d2a2', '#d5ab88', '#af7e57', '#7c533e'][i]}"></button>`).join('');
  const bgs = BGS.map((c) => `<button type="button" data-bg="${c}" class="${c === bg ? 'sel' : ''}" style="background:${c}"></button>`).join('');
  $('#swatches').innerHTML = `${tones}<span style="width:100%"></span>${bgs}`;
  const fp = $('#face-preview');
  fp.style.backgroundImage = '';
  fp.style.background = bg;
  fp.style.fontSize = '3.4rem';
  fp.textContent = withTone(maker.emoji, maker.tone);
}
$('#face-emoji-btn').onclick = () => {
  const m = $('#emoji-maker');
  m.hidden = !m.hidden;
  if (!m.hidden) drawMaker();
  else { $('#face-preview').style.cssText = ''; renderStats(); }
};
$('#emoji-maker').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.emoji) maker.emoji = b.dataset.emoji;
  if (b.dataset.tone) maker.tone = Number(b.dataset.tone);
  if (b.dataset.bg) maker.bg = b.dataset.bg;
  if (b.id === 'emoji-save') {
    const c = squareCanvas();
    const ctx = c.getContext('2d');
    ctx.fillStyle = maker.bg || view?.me.color || '#d8b45a';
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.font = `${SIZE * 0.68}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(withTone(maker.emoji, maker.tone), SIZE / 2, SIZE * 0.55);
    $('#emoji-maker').hidden = true;
    $('#face-preview').style.cssText = '';
    await uploadCanvas(c);
    return;
  }
  drawMaker();
});
