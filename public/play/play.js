// Telefono del giocatore: ingresso, doti, scelte segrete, scontri, sponsor.
// Grafica dal prototipo "Arena · Telefono v2": giorno dorato, notte blu, scontro rosso.
import { esc, fullName, syncClock, secondsLeft, $, $$ } from '/shared/common.js';
import { miniMap } from './minimap.js';

const socket = io();
const TOKEN_KEY = 'arena-token';
let info = null;
let view = null;
let draftStats = null;
let pendingAction = null; // azione con destinazione da scegliere (bagno di sangue)
let pickZone = null; // zona toccata sulla mappa nel turno di spostamento
let pickPerson = null; // persona scelta nel turno di azione
let sponsorTarget = null;
// a cosa serve ogni dote: compare sotto la dote corrispondente
const STAT_DESC = {
  forza: 'Vinci gli scontri corpo a corpo.',
  agilita: 'Fuggi, insegui, schivi i pericoli.',
  ingegno: 'Trovi cibo e oggetti, scampi alle trappole.',
  furtivita: 'Ti nascondi e passi senza farti notare.',
};
let summonZone = null; // evento dei caduti: zona e tipo scelti
let summonKey = null;
let summonOpen = []; // zone che si possono colpire adesso
let lastPhaseKey = '';
let allyOpen = false; // schermata dell'alleanza aperta
let lastScreenKey = ''; // per rifare l'animazione d'ingresso solo quando cambia davvero la schermata
const timerSpan = { end: null, total: 1 }; // durata del timer in corso, per il sole sull'arco

function getToken() { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } }
function setToken(t) { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* niente */ } }

function show(id) {
  $$('.screen').forEach((s) => {
    const on = s.id === id;
    if (on && !s.classList.contains('on')) s.classList.add('on');
    else if (!on) s.classList.remove('on');
  });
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
function avatarDiv(t, cls = 'avatar', extra = '') {
  return `<div class="${cls} ${t.avatar ? 'has-img' : ''}" ${t.avatar ? `style="background-image:url('${esc(t.avatar)}');${extra}"` : extra ? `style="${extra}"` : ''}>${t.avatar ? '' : esc(t.name[0])}</div>`;
}
// volto tondo di un altro tributo: colore acceso per i giocatori veri, grigio per i bot
function faceSpan(p, cls = 'd') {
  const bg = `${p.isHuman ? `background-color:${p.color};` : ''}${p.avatar ? `background-image:url('${esc(p.avatar)}')` : ''}`;
  return `<span class="${cls} ${p.avatar ? 'has-img' : ''}" style="${bg}">${p.avatar ? '' : esc(p.name[0])}</span>`;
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
  const r = await send('player:join', { name: f.name.value.trim() });
  if (r.ok) setToken(r.token);
});

socket.on('player:state', (v) => {
  const prev = view;
  view = v;
  if (!v) { setToken(null); show('s-join'); return; }
  syncClock(v.serverNow);
  document.documentElement.style.setProperty('--me', v.me.color || '#d8b45a');
  document.body.classList.toggle('night', v.time === 'notte');
  if (v.timerEnd !== timerSpan.end) {
    timerSpan.end = v.timerEnd;
    timerSpan.total = v.timerEnd ? Math.max(1, secondsLeft(v.timerEnd)) : 1;
  }
  const key = `${v.phase}-${v.step}-${v.day}-${v.time}`;
  if (key !== lastPhaseKey) {
    lastPhaseKey = key;
    pendingAction = null;
    pickZone = null;
    pickPerson = null;
    if (prev && prev.me.alive && !v.me.alive) vibrate([400, 150, 400, 150, 800]);
    if (v.phase === 'clash' && v.clash) vibrate([200, 100, 200]);
    else if (v.phase === 'action' && v.me.alive) vibrate(120);
  }
  render(prev);
  renderRecap();
});

// resoconto di fine fase: si va avanti quando tutti premono PRONTO
function renderRecap() {
  const r = view?.recap;
  const box = $('#recap');
  box.hidden = !r;
  if (!r) return;
  const v = view;
  const rep = v.report || [];
  const when = `Fine ${v.time === 'notte' ? 'della Notte' : 'del Giorno'} ${v.day}`;
  $('#recap-in').innerHTML = `<div><div class="label">Resoconto</div><h2>${when}</h2></div>
    <div class="recap-tiles"><div><b class="red">${r.fallen}</b><span>${r.fallen === 1 ? 'caduto' : 'caduti'} in questa fase</span></div><div><b>${r.alive}</b><span>ancora in vita</span></div></div>
    <div class="recap-day"><h3>${v.me.alive ? 'La tua giornata' : 'Dal tuo posto da spettatore'}</h3>
      ${rep.length ? `<ul>${rep.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : `<p class="muted">${v.me.alive ? 'Una fase tranquilla, per te. Sei ancora in piedi.' : 'Il resoconto completo è sullo schermo grande.'}</p>`}</div>
    <p class="muted small center-text">Leggi con calma il resoconto sullo schermo grande. Si va avanti quando sono pronti tutti.</p>
    <div class="grow"></div>
    <button id="recap-ready" ${r.ready ? 'disabled' : ''}>${r.ready ? '✓ PRONTO' : 'PRONTO'}</button>
    <div class="recap-count">${r.readyN} su ${r.total} pronti</div>`;
}
$('#recap').addEventListener('click', async (e) => {
  const b = e.target.closest('#recap-ready');
  if (!b) return;
  b.disabled = true;
  vibrate(40);
  const r = await send('player:recap-ready');
  if (!r?.ok) b.disabled = false;
});

function render() {
  const v = view;
  document.body.classList.toggle('duel', v.phase === 'clash' && !!v.clash && v.me.alive);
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
  $('#stats-head').innerHTML = `${avatarDiv(v.me)}<div><div class="eyebrow">Il tuo tributo</div><div class="me-name">${esc(fullName(v.me))}</div>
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
  $('#points-box').classList.toggle('ok', left === 0);
  $('#stat-rows').innerHTML = info.statKeys.map((k) => {
    const val = draftStats[k];
    const pips = Array.from({ length: info.statMax }, (_, i) => `<span class="pip ${i < val ? 'on' : ''}"></span>`).join('');
    return `<div class="stat-row"><div class="stat-top"><div class="grow"><div class="stat-name">${info.statLabels[k]}</div><div class="stat-desc">${STAT_DESC[k] || ''}</div></div>
      <button class="step" data-k="${k}" data-d="-1" ${val <= info.statMin ? 'disabled' : ''}>−</button>
      <div class="stat-val">${val}</div>
      <button class="step" data-k="${k}" data-d="1" ${val >= info.statMax || left <= 0 ? 'disabled' : ''}>+</button></div>
      <div class="pips">${pips}</div></div>`;
  }).join('');
  $('#stats-confirm').disabled = left !== 0;
  $('#stats-confirm').textContent = left === 0 ? (view.me.ready ? 'Aggiorna doti' : 'Sono pronto') : `Distribuisci ancora ${left} punti`;
}
$('#stat-rows').addEventListener('click', (e) => {
  const b = e.target.closest('.step');
  if (!b) return;
  draftStats[b.dataset.k] += Number(b.dataset.d);
  drawStats();
});
$('#stats-confirm').onclick = () => send('player:stats', draftStats);

// ---------- partita ----------
const where = (v) => (v.me.zone === 'centro' ? 'al Monolite' : `in ${v.me.zoneName}`);

// intestazione: volto con l'anello della salute, nome, zona, barre, chat dell'alleanza
function statusCard(v) {
  const me = v.me;
  const low = me.hp < 30;
  const tags = [];
  if (me.weapon) tags.push(`<span class="tag weapon">⚔ ${esc(me.weapon)}</span>`);
  me.items.filter((i) => i !== me.weapon).forEach((i) => tags.push(`<span class="tag">${esc(i)}</span>`));
  me.allyNames.forEach((n) => tags.push(`<span class="tag ally">🤝 ${esc(n)}</span>`));
  if (me.kills) tags.push(`<span class="tag">☠ ${me.kills}</span>`);
  const chat = v.alliance?.open ? `<button class="chat-btn ${chatUnread(v) ? 'new' : ''}" id="chat-jump" aria-label="Chat dell'alleanza">💬</button>` : '';
  return `<div class="status-row">${avatarDiv(me, 'avatar', `--ring:${low ? '#e2533b' : 'var(--gold)'}`)}
      <div class="status-main"><div class="status-name"><b>${esc(fullName(me))}</b><span>Settore ${me.sector} · 📍 ${esc(me.zoneName)}</span></div>
        <div class="bars"><div class="bar-wrap"><div class="bar hp ${low ? 'low' : ''}"><i style="width:${me.hp}%"></i></div><span class="${low ? 'low' : ''}">${me.hp}</span></div>
          <div class="bar-wrap"><div class="bar en"><i style="width:${me.energy}%"></i></div><span>${me.energy}</span></div></div></div>${chat}</div>
    ${tags.length ? `<div class="tags">${tags.join('')}</div>` : ''}
    ${me.zoneClosing && v.phase === 'action' ? '<div class="danger">⚠ La tua zona si sigilla al tramonto!</div>' : ''}`;
}

function mapFor(v, extra = {}) {
  if (!info) return '';
  return miniMap(info.zones, { me: v.me, near: v.near || [], closed: v.map?.closed || [], closing: v.map?.closing || [], ...extra });
}

function personCard(p, i) {
  return `<button class="person ${p.isHuman ? '' : 'bot'}" data-person="${p.id}" style="animation-delay:${i * 0.06}s;${p.isHuman ? `--pc:${p.color}` : ''}">
    ${faceSpan(p)}<span class="pn"><b>${esc(p.name)}</b><small>Settore ${p.sector} · ${p.weapon ? esc(p.weapon) : 'disarmato'}</small></span>
    ${p.ally ? '<span class="ptag">🤝 ALLEATO</span>' : ''}<span class="chev">›</span></button>`;
}

// turno di spostamento: resti o tocchi una zona vicina sulla mappa
function renderMove(v) {
  const move = v.options.find((o) => o.action === 'muovi');
  const targets = move ? move.targets : [];
  const sel = targets.find((t) => t.id === pickZone);
  return `<div><div class="eyebrow">Turno 1 di 2 · Spostamento</div><h1 class="title">Ti sposti?</h1>
    <div class="sub">Sei ${esc(where(v))}. Tocca una zona vicina oppure resta.</div></div>
    <div class="map-box">${mapFor(v, { near: [], selectable: targets.map((t) => t.id), selected: pickZone })}</div>
    <div class="zone-chips">${targets.map((t) => `<button class="chip ${t.id === pickZone ? 'sel' : ''} ${t.closing ? 'closing' : ''}" data-zone="${t.id}">${t.closing ? '⚠ ' : ''}${esc(t.name)}</button>`).join('')}</div>
    <div class="grow"></div>
    ${sel ? `<button class="btn gold" id="go-zone">Vai ${sel.id === 'centro' ? 'al Monolite' : `a ${esc(sel.name)}`}</button>` : ''}
    <button class="btn ${sel ? 'quiet' : 'gold'}" id="stay">Resta ${esc(where(v))}</button>`;
}

// turno di azione: ambiente oppure una persona della tua zona
function renderAct(v) {
  const has = (a) => v.options.find((o) => o.action === a);
  const people = has('attacca')?.people || [];
  const allyable = new Set((has('alleanza')?.people || []).map((p) => p.id));
  const sel = people.find((p) => p.id === pickPerson);
  if (sel) return renderPerson(v, sel, allyable.has(sel.id));
  const lowHp = v.me.hp < 40;
  const env = ['cerca', 'nascondi'].filter(has).map((a) => {
    const o = has(a);
    const hint = a === 'nascondi' && lowHp;
    return `<button class="opt ${hint ? 'hint' : ''}" data-action="${a}"><span class="ic">${a === 'cerca' ? '🍃' : '🌙'}</span>
      <span><b>${esc(o.label)}</b><small>${hint ? 'Consigliato: salute bassa' : esc(o.desc)}</small></span></button>`;
  }).join('');
  const who = people.length
    ? `<div class="people">${people.map(personCard).join('')}</div>`
    : '<div class="empty"><b>Nessuno in vista</b><span>Non c\'è nessuno qui con te. Almeno per ora.</span></div>';
  return `<div><div class="eyebrow">${v.finalCall ? 'Richiamo finale' : 'Turno 2 di 2 · Azione'}</div><h1 class="title">Cosa fai qui?</h1>
    <div class="sub">Sei ${esc(where(v))}. Hai una sola scelta.</div></div>
    <div class="label">Le persone · ${people.length}</div>${who}
    <div class="label">L'ambiente</div><div class="env">${env}</div>`;
}

// una persona scelta: volto grande e le due azioni possibili
function renderPerson(v, p, canAlly) {
  const chips = [`Settore ${p.sector}`, p.weapon ? `⚔ ${esc(p.weapon)}` : 'disarmato'];
  if (p.ally) chips.push('🤝 tuo alleato');
  return `<div class="row"><button class="back" id="back-person" aria-label="Indietro">‹</button><div class="eyebrow">Scegli cosa fare</div></div>
    <div class="focus">${faceSpan(p, 'big-face')}
      <div class="big-name" style="color:${p.isHuman ? p.color : '#a7abb3'}">${esc(p.name)}</div>
      <div class="pills">${chips.map((c) => `<span>${c}</span>`).join('')}</div></div>
    <button class="cbtn attack" data-act="attacca"><span>⚔ Attacca</span><small>${p.ally ? 'Romperai l\'alleanza. ' : ''}Potrà rispondere o scappare</small></button>
    ${canAlly ? '<button class="cbtn ally" data-act="alleanza"><span>🤝 Proponi alleanza</span><small>Deciderà se accettare</small></button>' : ''}`;
}

// bagno di sangue: tre scelte con il rischio a vista
const RISK = { monolite: 3, margini: 2, fuga: 1 };
const RISK_WORD = { 3: 'Rischio alto', 2: 'Rischio medio', 1: 'Rischio basso' };
function renderBloodbath(v) {
  if (pendingAction) {
    const opt = v.options.find((o) => o.action === pendingAction);
    return `<div class="row"><button class="back" id="back" aria-label="Indietro">‹</button><div><div class="eyebrow">${esc(opt.label)}</div><h1 class="title">Dove?</h1></div></div>
      <div class="map-box">${mapFor(v, { near: [], selectable: opt.targets.map((t) => t.id) })}</div>
      <div class="zone-chips">${opt.targets.map((t) => `<button class="chip ${t.closing ? 'closing' : ''}" data-target="${t.id}">${t.closing ? '⚠ ' : ''}${esc(t.name)}</button>`).join('')}</div>`;
  }
  return `<div><div class="eyebrow">Il gong sta per suonare</div><h1 class="title">Cosa fai?</h1><div class="sub">Sei sulla piattaforma attorno al Monolite.</div></div>
    <div class="options">${v.options.map((o) => {
      const r = RISK[o.action] || 2;
      return `<button class="opt r${r}" data-action="${o.action}"><span class="ot"><b>${esc(o.label)}</b><small>${esc(o.desc)}</small></span>
        <span class="risk r${r}"><span><i></i><i></i><i></i></span><em>${RISK_WORD[r].toUpperCase()}</em></span></button>`;
    }).join('')}</div>`;
}

function renderGame() {
  const v = view;
  show('s-game');
  $('#g-phase').textContent = `${v.time === 'giorno' ? 'Giorno' : 'Notte'} ${v.day}`;
  $('#g-turn').textContent = v.finalCall ? 'Richiamo finale' : v.bloodbath ? 'Bagno di sangue' : v.phase === 'action' ? (v.step === 'move' ? 'Spostamento' : 'Azione') : v.phase === 'clash' ? 'Scontri' : 'Cronaca';
  $('#g-status').innerHTML = statusCard(v);
  const main = $('#g-main');
  let html;
  let sk;
  if (v.phase === 'action' && v.options.length && !v.bloodbath) {
    html = v.step === 'move' ? renderMove(v) : renderAct(v);
    sk = `${v.step}-${pickPerson || ''}`;
  } else if (v.phase === 'action' && v.options.length) {
    html = renderBloodbath(v);
    sk = `bb-${pendingAction || ''}`;
  } else if (v.phase === 'action' && v.chosen) {
    html = `<div class="chosen-box"><svg width="96" height="96" viewBox="0 0 96 96"><circle cx="48" cy="48" r="44" fill="none" stroke="#8fd18a" stroke-width="3" opacity=".35"/><path d="M30 49 L43 62 L67 36" fill="none" stroke="#8fd18a" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <div class="h">Scelta inviata</div><div class="big">${esc(v.chosen.label)}${v.chosen.target ? ` → ${esc(v.chosen.target)}` : ''}</div>
      <div class="muted">${v.step === 'move' ? 'Quando tutti hanno scelto vedrai dove ti trovi e chi c\'è con te.' : 'Aspetta gli altri tributi.'}</div>
      <div class="map-box small">${mapFor(v)}</div></div>`;
    sk = `chosen-${v.step}`;
  } else if (v.phase === 'clash') {
    html = '<div class="watch"><div class="eye"><i></i></div><div class="h">Scontri in corso</div><p>Altri tributi si stanno affrontando.<br>Guarda lo schermo grande.</p></div>';
    sk = 'clash';
  } else {
    html = '<div class="watch"><div class="eye"><i></i></div><div class="h">Guarda lo schermo grande</div><p>La cronaca è in corso.</p></div>';
    sk = 'watch';
  }
  // l'animazione d'ingresso riparte solo quando cambia la schermata, non a ogni aggiornamento
  sk = `${v.phase}-${v.day}-${v.time}-${sk}`;
  main.innerHTML = html;
  main.classList.toggle('still', sk === lastScreenKey);
  if (sk !== lastScreenKey) { main.style.animation = 'none'; void main.offsetWidth; main.style.animation = ''; }
  lastScreenKey = sk;
  renderAlliance(v);
  const rep = v.report || [];
  $('#g-report').style.display = rep.length && v.phase !== 'narration' ? '' : 'none';
  $('#g-report-body').innerHTML = rep.map((l) => `<p>${esc(l)}</p>`).join('');
  drawSun();
}

$('#g-main').addEventListener('click', (e) => {
  const opt = e.target.closest('[data-action]');
  const tgt = e.target.closest('[data-target]');
  const zone = e.target.closest('[data-zone]');
  const person = e.target.closest('[data-person]');
  const act = e.target.closest('[data-act]');
  if (e.target.closest('#back')) { pendingAction = null; renderGame(); return; }
  if (e.target.closest('#back-person')) { pickPerson = null; renderGame(); return; }
  if (e.target.closest('#stay')) { send('player:choose', { action: 'resta' }); return; }
  if (e.target.closest('#go-zone') && pickZone) { send('player:choose', { action: 'muovi', target: pickZone }); return; }
  if (zone && view.step === 'move') {
    const move = view.options.find((o) => o.action === 'muovi');
    if (move && move.targets.some((t) => t.id === zone.dataset.zone)) { pickZone = zone.dataset.zone; renderGame(); }
    return;
  }
  if (zone && pendingAction) {
    const o = view.options.find((x) => x.action === pendingAction);
    if (o.targets.some((t) => t.id === zone.dataset.zone)) { send('player:choose', { action: pendingAction, target: zone.dataset.zone }); pendingAction = null; }
    return;
  }
  if (person) { pickPerson = person.dataset.person; renderGame(); window.scrollTo(0, 0); return; }
  if (act && pickPerson) { send('player:choose', { action: act.dataset.act, target: pickPerson }); return; }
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

// ---------- alleanza: chat, oggetti da passare (solo durante le scelte) ----------
let giveSel = null; // oggetto scelto da passare
let lastChatN = 0;
let seenChatN = 0; // ultimo messaggio visto con la schermata aperta
const QUICK = ['Resto qui', 'Vado al Monolite', 'Attacco io, aiutami', 'Ho bisogno di cure', 'Attenti!'];
function chatUnread(v) {
  const c = v.alliance?.chat || [];
  const last = c.length ? c[c.length - 1] : null;
  return !!last && !last.mine && last.n > seenChatN;
}
function renderAlliance(v) {
  const box = $('#g-ally');
  const a = v.alliance;
  if (!a || !a.open || v.phase !== 'action' || !v.me.alive) { box.hidden = true; box.innerHTML = ''; giveSel = null; allyOpen = false; return; }
  box.hidden = !allyOpen;
  if (!$('#ally-input')) {
    box.innerHTML = `<div class="ally-in"><div class="ally-head"><button class="back" id="ally-close" aria-label="Chiudi">‹</button><div><h2>La tua alleanza</h2><div class="muted small" id="ally-count"></div></div></div>
      <div id="ally-list" class="ally-list"></div>
      <div id="ally-give"></div>
      <h3>Chat segreta</h3><div id="ally-msgs" class="ally-msgs"></div>
      <div class="quick">${QUICK.map((q) => `<button type="button" data-quick="${esc(q)}">${esc(q)}</button>`).join('')}</div>
      <form id="ally-form" class="ally-form" autocomplete="off"><input id="ally-input" maxlength="${a.max}" placeholder="Scrivi ai tuoi alleati…" enterkeyhint="send"><button class="btn" type="submit">Invia</button></form>
      <p class="muted small center-text">La vedono solo i tuoi alleati, e solo mentre si sceglie.</p></div>`;
  }
  $('#ally-count').textContent = `${a.allies.length + 1} su ${info?.maxAlliance || 4} · si spezza al richiamo finale`;
  $('#ally-list').innerHTML = a.allies.map((x) => `<div class="ally-row" style="${x.isHuman ? `--pc:${x.color}` : ''}">${faceSpan(x)}
      <span class="pn"><b>${esc(x.name)}</b><small class="${x.hp < 30 ? 'low' : ''}">${x.here ? 'Nella tua zona' : x.zone === 'centro' || x.zoneName === 'il Monolite' ? 'Al Monolite' : `In ${esc(x.zoneName)}`} · ♥ ${x.hp}</small>${x.items.length ? `<small>${x.items.map(esc).join(', ')}</small>` : ''}</span></div>`).join('');
  const here = a.allies.filter((x) => x.here);
  if (giveSel && !a.myItems.some((i) => i.id === giveSel)) giveSel = null;
  let give = '';
  if (!a.myItems.length) give = '';
  else if (!here.length) give = '<p class="muted small">Per passare un oggetto devi essere nella stessa zona di un alleato.</p>';
  else {
    const seen = new Set();
    const items = a.myItems.filter((i) => !seen.has(i.id) && seen.add(i.id));
    give = `<div class="give-box"><h3>Passa un oggetto</h3><div class="zone-chips">${items.map((i) => `<button class="chip ${giveSel === i.id ? 'sel' : ''}" data-give="${i.id}">${esc(i.label)}</button>`).join('')}</div>
      ${giveSel ? `<div class="give-to">${here.map((x) => `<button class="btn" data-give-to="${x.id}">Dai ${esc(a.myItems.find((i) => i.id === giveSel).label)} a ${esc(x.name)}</button>`).join('')}</div>` : '<p class="muted small">Il passaggio è immediato e non ti costa la scelta del turno.</p>'}</div>`;
  }
  $('#ally-give').innerHTML = give;
  const msgs = $('#ally-msgs');
  const atBottom = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 40;
  msgs.innerHTML = a.chat.length ? a.chat.map((m) => m.sys
    ? `<div class="msg sys"><div>${esc(m.text)}</div></div>`
    : `<div class="msg ${m.mine ? 'mine' : ''}">${m.mine ? '' : `<b style="${m.color ? `color:${m.color}` : ''}">${esc(m.from)}</b>`}<div>${esc(m.text)}</div></div>`).join('')
    : '<p class="muted small center-text">Ancora nessun messaggio.</p>';
  const newest = a.chat.length ? a.chat[a.chat.length - 1] : null;
  if (newest && newest.n > lastChatN) {
    if (lastChatN && !newest.mine) vibrate(40);
    lastChatN = newest.n;
    msgs.scrollTop = msgs.scrollHeight;
  } else if (atBottom) msgs.scrollTop = msgs.scrollHeight;
  if (allyOpen && newest) seenChatN = newest.n;
}
function setAllyOpen(open) {
  allyOpen = open;
  if (view) renderGame();
  if (open) { const m = $('#ally-msgs'); if (m) m.scrollTop = m.scrollHeight; }
}
$('#g-status').addEventListener('click', (e) => {
  if (e.target.closest('#chat-jump')) setAllyOpen(true);
});
$('#g-ally').addEventListener('submit', (e) => {
  e.preventDefault();
  const inp = $('#ally-input');
  const text = inp.value.trim();
  if (!text) return;
  send('player:ally-chat', { text }).then((r) => { if (r.ok) inp.value = ''; });
});
$('#g-ally').addEventListener('click', (e) => {
  const g = e.target.closest('[data-give]');
  const to = e.target.closest('[data-give-to]');
  const q = e.target.closest('[data-quick]');
  if (e.target.closest('#ally-close')) { setAllyOpen(false); return; }
  if (q) { send('player:ally-chat', { text: q.dataset.quick }); return; }
  if (g) { giveSel = giveSel === g.dataset.give ? null : g.dataset.give; renderAlliance(view); return; }
  if (to && giveSel) { send('player:ally-give', { to: to.dataset.giveTo, item: giveSel }); giveSel = null; }
});

// ---------- scontro ----------
const CLASH_TEXT = {
  attacked: { eyebrow: 'Ti attaccano!', buttons: { attacca: ['Rispondi', 'Combatti: conta la Forza e l\'arma'], fuggi: ['Scappa', 'Conta l\'Agilità'] } },
  proposal: { eyebrow: 'Ti propone un\'alleanza', buttons: { alleanza: ['Accetta', 'Vi guarderete le spalle'], fuggi: ['Rifiuta', 'Ognuno per la sua strada'], attacca: ['Tradisci', 'Colpisci mentre abbassa la guardia'] } },
  defend: { eyebrow: 'Attaccano il tuo alleato!', buttons: { difendi: ['Difendi', 'Combatti al suo fianco'], fuggi: ['Fuggi', 'Ti allontani dalla zona'], tradisci: ['Tradisci', 'Ti schieri con chi attacca: l\'alleanza finisce'] } },
  assist: { eyebrow: 'Il tuo alleato va all\'attacco', buttons: { aiuta: ['Aiuta', 'Attaccate insieme'], fuggi: ['Fuggi', 'Ti allontani dalla zona'], tradisci: ['Tradisci', 'Ti schieri con l\'avversario: l\'alleanza finisce'] } },
  free: { eyebrow: 'Faccia a faccia', buttons: { attacca: ['Attacca', 'Conta la Forza e l\'arma'], fuggi: ['Fuggi', 'Conta l\'Agilità'], alleanza: ['Proponi alleanza', 'Solo se lo vuole anche l\'altro'] } },
};
const CLASH_CLS = { attacca: 'attack', fuggi: 'flee', alleanza: 'ally', difendi: 'guard', aiuta: 'help', tradisci: 'attack' };
const PICK_COLOR = { attack: '#ff8a70', flee: '#ece6d6', ally: '#f3dc9a', guard: '#7fd0ff', help: '#c79bff' };
const PICK_LINE = { attack: 'Il destino si deciderà sullo schermo grande.', flee: 'Corri. Speriamo che basti.', ally: 'Ora tocca all\'altra persona decidere.', guard: 'Spalla a spalla.', help: 'In due si colpisce più forte.' };
function renderClash() {
  const c = view.clash;
  show('s-clash');
  const T = CLASH_TEXT[c.mode] || CLASH_TEXT.free;
  const o = c.opponent;
  const desc = [`Settore ${o.sector}`, o.weapon ? `⚔ ${o.weapon}` : 'disarmato', o.hp < 50 ? 'ferito' : 'in forze'];
  $('.clash-eyebrow').textContent = c.ally ? (c.mode === 'defend' ? `Attaccano ${fullName(c.ally)}!` : `${fullName(c.ally)} va all'attacco`) : T.eyebrow;
  $('#s-clash').dataset.mode = c.mode;
  const ring = o.isHuman ? o.color : '#8b9099';
  $('#c-opp').innerHTML = `<div class="opp-face ${o.avatar ? 'has-img' : ''}" style="--ring:${ring};${o.isHuman ? `background-color:${o.color};color:#0b0d12;` : ''}${o.avatar ? `background-image:url('${esc(o.avatar)}')` : ''}">${o.avatar ? '' : esc(o.name[0])}</div>
    <div class="oname" style="${o.isHuman ? `color:${o.color}` : ''}">${esc(fullName(o))}</div><div class="odesc">${esc(desc.join(' · '))}</div>
    ${c.ally ? `<div class="oally">${c.mode === 'defend' ? 'Attacca' : 'Bersaglio di'} <b style="${c.ally.color ? `color:${c.ally.color}` : ''}">${esc(fullName(c.ally))}</b>, tuo alleato</div>` : ''}
    ${c.left > 1 ? `<div class="oally note">Hai ancora ${c.left} decisioni da prendere</div>` : ''}`;
  $('#c-buttons').innerHTML = (c.options || Object.keys(T.buttons)).map((k) => `<button class="cbtn ${CLASH_CLS[k]}" data-c="${k}"><span>${T.buttons[k][0]}</span><small>${T.buttons[k][1]}</small></button>`).join('');
  $('#s-clash').classList.toggle('picked', !!c.chosen);
  const cls = CLASH_CLS[c.chosen] || 'attack';
  $('#c-wait').innerHTML = c.chosen ? `<div class="caps">Hai scelto</div><div class="big" style="--pick:${PICK_COLOR[cls]}">${T.buttons[c.chosen]?.[0] || c.chosen}</div><hr><p>${PICK_LINE[cls]}</p>` : '';
}
$('#c-buttons').addEventListener('click', (e) => {
  const b = e.target.closest('[data-c]');
  if (b) send('player:clash', b.dataset.c);
});

// ---------- eliminato / sponsor ----------
function renderDead() {
  const v = view;
  show('s-dead');
  $('#d-face').innerHTML = avatarDiv(v.me);
  $('#d-by').innerHTML = v.killedBy ? `Per mano di <b>${esc(v.killedBy)}</b>` : '';
  $('#d-place').innerHTML = v.placement ? `Posizione finale <b>${v.placement}ª</b> su 24` : '';
  $('#d-place').hidden = !v.placement;
  renderSummon(v);
  const sp = v.sponsor;
  if (!sp) { $('#d-sponsor').innerHTML = ''; return; }
  if (!sp.canGift) {
    $('#d-sponsor').innerHTML = '<h2>Sponsor</h2><p class="muted">Hai già mandato il tuo regalo oggi. Domani potrai aiutare ancora qualcuno.</p>';
    return;
  }
  if (!sp.open) {
    $('#d-sponsor').innerHTML = `<h2>Diventa sponsor</h2><p class="muted">${sp.skipped ? 'Nessun regalo in questo turno.' : 'Una volta al giorno puoi mandare un regalo a un tributo ancora in vita.'} Si sceglie all'inizio del turno, insieme ai tributi.</p>`;
    return;
  }
  if (sponsorTarget && !sp.targets.find((t) => t.id === sponsorTarget)) sponsorTarget = null;
  $('#d-sponsor').innerHTML = `<h2>Diventa sponsor</h2><p class="muted small">Tocca a te, insieme ai tributi: manda un regalo a chi è ancora in vita (uno al giorno). Arriva prima delle azioni di questo turno.</p>
    <div class="sponsor-list">${sp.targets.map((t) => `<div class="sp ${sponsorTarget === t.id ? 'sel' : ''}" data-sp="${t.id}">${faceSpan({ ...t, isHuman: !!t.color })}
      <span class="n">${esc(t.name)}</span><span class="hpb ${t.hp < 30 ? 'low' : ''}"><i style="width:${t.hp}%"></i></span><span class="hp">${t.hp}</span></div>`).join('')}</div>
    ${sponsorTarget ? `<div class="gifts"><button class="gift" data-gift="kit">🩹 Kit</button><button class="gift" data-gift="razioni">🍞 Razioni</button><button class="gift" data-gift="arma">🗡 Arma</button></div>` : ''}
    <button class="btn quiet" id="sponsor-skip">Nessun regalo questo turno</button>`;
}
// i caduti scatenano un evento dell'arena: una volta al giorno, zona e tipo a scelta
const HAZARD_ICON = { nebbia: '🌫', frana: '🪨', tempesta: '⚡', incendio: '🔥', piena: '🌊', gelo: '❄', branco: '🐺', vespe: '🐝', corvi: '🐦‍⬛', serpi: '🐍' };
function renderSummon(v) {
  const box = $('#d-summon');
  const sm = v.summon;
  if (!sm || !info) { box.innerHTML = ''; box.hidden = true; return; }
  box.hidden = false;
  const left = sm.left;
  const tokens = `<div class="sm-tokens"><span>🌿 Natura: <b>${left.natura}</b></span><span>☠ Ibridi: <b>${left.ibrido}</b></span></div>`;
  const head = '<h2>Vendetta dei caduti</h2>';
  if (left.natura + left.ibrido === 0) { box.innerHTML = `${head}<p class="muted">Hai usato tutti i tuoi eventi. Ora puoi solo guardare… e aiutare come sponsor.</p>`; return; }
  if (sm.chosen) {
    box.innerHTML = `${head}${tokens}<div class="big">${sm.chosen.none ? 'Nessun evento questo turno' : `${esc(sm.chosen.title)} → ${esc(sm.chosen.zone)}`}</div><p class="muted small">Aspetta che i tributi finiscano di scegliere.</p>`;
    return;
  }
  if (!sm.open) {
    box.innerHTML = sm.over
      ? `${head}${tokens}<p class="muted small">Dal Giorno 4 i caduti non possono più scatenare eventi. Ora puoi solo guardare… e aiutare come sponsor.</p>`
      : `${head}${tokens}<p class="muted small">Hai in tutto ${sm.total ?? 2} ${(sm.total ?? 2) === 1 ? 'evento naturale' : 'eventi naturali'} e ${sm.total ?? 2} ${(sm.total ?? 2) === 1 ? 'ibrido' : 'ibridi'}. Potrai sceglierne uno nel turno di azione, insieme ai tributi ancora in vita.</p>`;
    return;
  }
  const closed = v.map?.closed || [];
  const open = info.zones.filter((z) => !closed.includes(z.id)); // anche il Monolite
  summonOpen = open.map((z) => z.id);
  if (summonZone && !summonOpen.includes(summonZone)) summonZone = null;
  if (summonKey && !sm.events.find((e) => e.key === summonKey && left[e.kind] > 0)) summonKey = null;
  const zone = open.find((z) => z.id === summonZone);
  const ev = sm.events.find((e) => e.key === summonKey);
  const chips = (kind) => (left[kind] > 0
    ? sm.events.filter((e) => e.kind === kind).map((e) => `<button class="chip ${e.key === summonKey ? 'sel' : ''}" data-hz="${e.key}">${HAZARD_ICON[e.key] || '✦'} ${esc(e.title)}</button>`).join('')
    : '<span class="muted small">Esauriti</span>');
  box.innerHTML = `${head}<p class="muted small">Tocca a te, insieme ai tributi: scegli una zona e un evento da scatenare. Uno solo per turno.</p>${tokens}
    <div class="map-box">${miniMap(info.zones, { closed, closing: v.map?.closing || [], selectable: summonOpen, selected: summonZone })}</div>
    <div class="zone-chips">${open.map((z) => `<button class="chip ${z.id === summonZone ? 'sel' : ''}" data-zone="${z.id}">${esc(z.name)}</button>`).join('')}</div>
    <h3 class="sm-h">La natura</h3><div class="zone-chips">${chips('natura')}</div>
    <h3 class="sm-h">Gli ibridi</h3><div class="zone-chips">${chips('ibrido')}</div>
    ${zone && ev ? `<button class="btn gold" id="summon-go">Scatena ${esc(ev.title.toLowerCase())} su ${esc(zone.name)}</button>` : `<p class="muted small center-text">${zone ? 'Ora scegli cosa scatenare.' : 'Tocca una zona sulla mappa.'}</p>`}
    <button class="btn quiet" id="summon-skip">Nessun evento questo turno</button>`;
}
$('#d-summon').addEventListener('click', async (e) => {
  const z = e.target.closest('[data-zone]');
  const h = e.target.closest('[data-hz]');
  if (z && summonOpen.includes(z.dataset.zone)) { summonZone = z.dataset.zone; renderDead(); return; }
  if (h) { summonKey = h.dataset.hz; renderDead(); return; }
  if (e.target.closest('#summon-go') && summonZone && summonKey) {
    const r = await send('player:summon', { zone: summonZone, key: summonKey });
    if (r.ok) { toast('Fatto: l\'arena colpirà nel prossimo racconto.'); summonZone = null; summonKey = null; }
  }
  if (e.target.closest('#summon-skip')) send('player:summon', {});
});

$('#d-sponsor').addEventListener('click', async (e) => {
  const s = e.target.closest('[data-sp]');
  const g = e.target.closest('[data-gift]');
  if (e.target.closest('#sponsor-skip')) { sponsorTarget = null; send('player:sponsor-skip'); return; }
  if (s) { sponsorTarget = s.dataset.sp; renderDead(); }
  if (g && sponsorTarget) {
    const r = await send('player:sponsor', { to: sponsorTarget, gift: g.dataset.gift });
    if (r.ok) { toast('Regalo inviato: arriva in questo turno.'); sponsorTarget = null; }
  }
});

// ---------- fine ----------
function renderEnded() {
  const v = view;
  show('s-ended');
  const w = v.winner;
  const mine = w && w.id === v.me.id;
  $('#e-face').outerHTML = w && mine ? avatarDiv(v.me, 'win-face').replace('class="win-face', 'id="e-face" class="win-face') : `<div class="win-face" id="e-face">${w ? esc(w.name[0]) : '?'}</div>`;
  $('#e-winner').textContent = w ? w.name : '';
  $('#e-me').textContent = mine ? 'Sei tu. Hai vinto i Giochi!' : w ? `Settore ${w.sector}, unico superstite` : '';
  $('#e-stats').innerHTML = `<div><b>${v.me.kills || 0}</b><span>eliminazioni</span></div><hr><div><b>${mine ? '1ª' : v.placement ? `${v.placement}ª` : '–'}</b><span>posizione</span></div><hr><div><b>${v.day}</b><span>giorni</span></div>`;
}

// ---------- timer e sole sull'arco ----------
function drawSun() {
  const sun = $('#g-sun');
  if (!sun || !view) return;
  const active = view.phase === 'action' && view.timerEnd;
  const t = active ? Math.min(1, Math.max(0, 1 - secondsLeft(view.timerEnd) / timerSpan.total)) : view.phase === 'action' ? 0 : 1;
  // punto sulla curva M6 34 Q65 -14 124 34
  const u = 1 - t;
  const x = u * u * 6 + 2 * u * t * 65 + t * t * 124;
  const y = u * u * 34 + 2 * u * t * -14 + t * t * 34;
  for (const c of [sun, $('#g-glow')]) { c.setAttribute('cx', x.toFixed(1)); c.setAttribute('cy', y.toFixed(1)); }
}
setInterval(() => {
  if (!view) return;
  const active = view.phase === 'action' || view.phase === 'clash';
  const left = active ? secondsLeft(view.timerEnd) : null;
  for (const el of [$('#g-timer'), $('#c-timer')]) {
    el.textContent = active ? left : '--';
    el.classList.toggle('urgent', active && left <= 10);
    el.classList.toggle('idle', !active);
  }
  const ring = $('#c-ring');
  if (ring) ring.style.strokeDashoffset = active ? (263.9 * (1 - Math.min(1, left / timerSpan.total))).toFixed(1) : 0;
  drawSun();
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

// avatar illustrati generati dal server (stili DiceBear con licenza libera)
const STYLES = [
  ['adventurer', 'Avventura'], ['lorelei', 'Ritratto'], ['avataaars', 'Cartoon'], ['notionists', 'Schizzo'], ['micah', 'Pastello'],
  ['personas', 'Persona'], ['big-smile', 'Sorriso'], ['toon-head', 'Toon'], ['fun-emoji', 'Faccina'],
];
const BGS = ['ff4d4d', 'ffb020', 'ffe23d', '6be05b', '2fe0c2', '38b6ff', '6c7bff', 'b05cff', 'ff5cc8', 'f3e7c9', '2a2f3a'];
const maker = { style: 'adventurer', seeds: [], seed: null, bg: null };
const rnd = () => Math.random().toString(36).slice(2, 9);
function reroll() { maker.seeds = Array.from({ length: 9 }, rnd); maker.seed = maker.seeds[0]; }
function bgHex() { return maker.bg || (view?.me.color || '#d8b45a').replace('#', ''); }
function avUrl(seed) { return `/api/avatar/${maker.style}/${encodeURIComponent(seed)}?bg=${bgHex()}`; }

function drawMaker() {
  $('#style-tabs').innerHTML = STYLES.map(([id, label]) => `<button type="button" data-style="${id}" class="${id === maker.style ? 'sel' : ''}">${label}</button>`).join('');
  $('#av-grid').innerHTML = maker.seeds.map((sd) => `<button type="button" data-seed="${sd}" class="${sd === maker.seed ? 'sel' : ''}"><img src="${avUrl(sd)}" alt="" loading="lazy"></button>`).join('');
  $('#swatches').innerHTML = BGS.map((c) => `<button type="button" data-bg="${c}" class="${c === bgHex() ? 'sel' : ''}" style="background:#${c}"></button>`).join('');
  const fp = $('#face-preview');
  fp.textContent = '';
  fp.style.backgroundImage = `url('${avUrl(maker.seed)}')`;
}
$('#face-emoji-btn').onclick = () => {
  const m = $('#emoji-maker');
  m.hidden = !m.hidden;
  if (!m.hidden) { if (!maker.seeds.length) reroll(); drawMaker(); }
  else renderStats();
};
$('#av-reroll').onclick = () => { reroll(); drawMaker(); };
$('#emoji-maker').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || b.id === 'av-reroll') return;
  if (b.dataset.style) { maker.style = b.dataset.style; reroll(); }
  if (b.dataset.seed) maker.seed = b.dataset.seed;
  if (b.dataset.bg) maker.bg = b.dataset.bg;
  if (b.id === 'emoji-save') {
    try {
      const img = new Image();
      img.src = avUrl(maker.seed);
      await img.decode();
      const c = squareCanvas();
      c.getContext('2d').drawImage(img, 0, 0, SIZE, SIZE);
      $('#emoji-maker').hidden = true;
      await uploadCanvas(c);
    } catch {
      toast('Avatar non disponibile, riprova.');
    }
    return;
  }
  drawMaker();
});
