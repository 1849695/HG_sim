// Telefono del giocatore: ingresso, doti, scelte segrete, scontri, sponsor.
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
  const r = await send('player:join', { name: f.name.value.trim() });
  if (r.ok) setToken(r.token);
});

socket.on('player:state', (v) => {
  const prev = view;
  view = v;
  if (!v) { setToken(null); show('s-join'); return; }
  syncClock(v.serverNow);
  document.documentElement.style.setProperty('--me', v.me.color || '#d8b45a');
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
  const b = $('#recap-ready');
  b.disabled = r.ready;
  b.textContent = r.ready ? '✓ Pronto' : 'PRONTO';
  $('#recap-text').textContent = r.ready ? 'Aspettiamo gli altri giocatori.' : 'Leggi con calma. Quando hai finito premi PRONTO: si va avanti quando sono pronti tutti.';
}
$('#recap-ready').addEventListener('click', async () => {
  $('#recap-ready').disabled = true;
  vibrate(40);
  const r = await send('player:recap-ready');
  if (!r?.ok) $('#recap-ready').disabled = false;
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
  $('#stats-head').innerHTML = `${avatarDiv(v.me)}<div><div class="me-name">${esc(fullName(v.me))}</div>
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
    return `<div class="stat-row"><div><div class="stat-name">${info.statLabels[k]}</div><div class="stat-desc">${STAT_DESC[k] || ''}</div><div class="pips">${pips}</div></div>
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
  if (v.alliance?.open) tags.push('<button class="tag ally chat-jump" id="chat-jump">💬 Chat e oggetti</button>');
  if (me.zoneClosing) tags.push('<span class="tag warn">La tua zona si sigilla al tramonto!</span>');
  if (me.kills) tags.push(`<span class="tag">${me.kills} eliminazioni</span>`);
  return `<div class="status-top">${avatarDiv(me)}<div><b>${esc(fullName(me))}</b>
      <div class="muted small">Settore ${me.sector}</div></div></div>
    <div class="bars"><span>Salute</span><div class="bar hp"><i style="width:${me.hp}%;background-position:${100 - me.hp}% 0"></i></div><span>${me.hp}</span>
      <span>Energia</span><div class="bar en"><i style="width:${me.energy}%"></i></div><span>${me.energy}</span></div>
    ${tags.length ? `<div class="tags">${tags.join('')}</div>` : ''}`;
}

function mapFor(v, extra = {}) {
  if (!info) return '';
  return miniMap(info.zones, { me: v.me, near: v.near || [], closed: v.map?.closed || [], closing: v.map?.closing || [], ...extra });
}

function personCard(p, sel) {
  return `<button class="person ${sel ? 'sel' : ''} ${p.ally ? 'ally' : ''}" data-person="${p.id}" style="${p.isHuman ? `--pc:${p.color}` : ''}">
    <span class="d ${p.avatar ? 'has-img' : ''}" style="${p.isHuman ? `background-color:${p.color};` : ''}${p.avatar ? `background-image:url('${esc(p.avatar)}')` : ''}">${p.avatar ? '' : esc(p.name[0])}</span>
    <span class="pn"><b>${esc(p.name)}</b><small>Settore ${p.sector}${p.weapon ? ` · ${esc(p.weapon)}` : ''}${p.ally ? ' · alleanza' : ''}</small></span></button>`;
}

// turno di spostamento: resti o tocchi una zona vicina sulla mappa
function renderMove(v) {
  const move = v.options.find((o) => o.action === 'muovi');
  const targets = move ? move.targets : [];
  const sel = targets.find((t) => t.id === pickZone);
  return `<div class="card step-card"><div class="step-eyebrow">Turno 1 di 2 · Spostamento</div>
    <h2>Ti sposti?</h2><p class="muted small">Tocca una zona illuminata sulla mappa, oppure resta dove sei.</p>
    <div class="map-box">${mapFor(v, { near: [], selectable: targets.map((t) => t.id), selected: pickZone })}</div>
    <div class="zone-chips">${targets.map((t) => `<button class="chip ${t.id === pickZone ? 'sel' : ''} ${t.closing ? 'closing' : ''}" data-zone="${t.id}">${esc(t.name)}${t.closing ? ' ⚠' : ''}</button>`).join('')}</div>
    ${sel ? `<button class="btn gold" id="go-zone">Vai a ${esc(sel.name)}</button>` : ''}
    <button class="btn ${sel ? '' : 'gold'}" id="stay">Resta: ${esc(v.me.zoneName)}</button></div>`;
}

// turno di azione: ambiente oppure una persona della tua zona
function renderAct(v) {
  const has = (a) => v.options.find((o) => o.action === a);
  const people = has('attacca')?.people || [];
  const allyable = new Set((has('alleanza')?.people || []).map((p) => p.id));
  const sel = people.find((p) => p.id === pickPerson);
  const where = v.me.zone === 'centro' ? 'al Monolite' : `in ${v.me.zoneName}`;
  const env = ['cerca', 'nascondi'].filter(has).map((a) => {
    const o = has(a);
    return `<button class="opt" data-action="${a}"><b>${a === 'cerca' ? '🍃 ' : '🌙 '}${esc(o.label)}</b><small>${esc(o.desc)}</small></button>`;
  }).join('');
  const who = people.length
    ? `<div class="people">${people.map((p) => personCard(p, p.id === pickPerson)).join('')}</div>
      ${sel ? `<div class="person-actions"><button class="cbtn attack small" data-act="attacca"><span>⚔ Attacca</span><small>Potrà rispondere o scappare</small></button>
        ${allyable.has(sel.id) ? '<button class="cbtn ally small" data-act="alleanza"><span>🤝 Proponi alleanza</span><small>Deciderà se accettare</small></button>' : ''}
</div>` : '<p class="muted small">Tocca una persona per scegliere cosa fare. Hai una sola scelta.</p>'}`
    : '<p class="muted small">Non c\'è nessuno qui con te. Almeno per ora.</p>';
  return `<div class="card step-card"><div class="step-eyebrow">${v.finalCall ? 'Richiamo finale' : 'Turno 2 di 2 · Azione'}</div>
    <h2>Sei ${esc(where)}</h2><p class="muted small">${people.length ? `Qui con te: ${people.length} ${people.length === 1 ? 'persona' : 'persone'}.` : ''}</p>
    <div class="map-box">${mapFor(v)}</div>
    <h3>L'ambiente</h3><div class="options">${env}</div>
    <h3>Le persone</h3>${who}</div>`;
}

function renderGame() {
  const v = view;
  show('s-game');
  $('#g-phase').textContent = `${v.time === 'giorno' ? 'Giorno' : 'Notte'} ${v.day}`;
  $('#g-zone').textContent = v.finalCall ? 'Richiamo finale al Monolite' : ZONE_WORD(v);
  $('#g-status').innerHTML = statusCard(v);
  const main = $('#g-main');
  if (v.phase === 'action' && v.options.length && !v.bloodbath) {
    main.innerHTML = v.step === 'move' ? renderMove(v) : renderAct(v);
  } else if (v.phase === 'action' && v.options.length) {
    if (pendingAction) {
      const opt = v.options.find((o) => o.action === pendingAction);
      main.innerHTML = `<div class="card"><button class="back" id="back">‹ Indietro</button><h2>${esc(opt.label)}: dove?</h2>
        <div class="map-box">${mapFor(v, { near: [], selectable: opt.targets.map((t) => t.id) })}</div>
        <div class="targets">${opt.targets.map((t) => `<button class="target ${t.closing ? 'closing' : ''}" data-target="${t.id}">${esc(t.name)}</button>`).join('')}</div></div>`;
    } else {
      main.innerHTML = `<div class="options"><div class="muted small">Il gong sta per suonare. Cosa fai?</div>${v.options.map((o) => `<button class="opt" data-action="${o.action}"><b>${esc(o.label)}</b><small>${esc(o.desc)}</small></button>`).join('')}</div>`;
    }
  } else if (v.phase === 'action' && v.chosen) {
    main.innerHTML = `<div class="card chosen"><div class="muted small caps">Scelta inviata</div><div class="big">${esc(v.chosen.label)}${v.chosen.target ? ` → ${esc(v.chosen.target)}` : ''}</div>
      <div class="muted small">${v.step === 'move' ? 'Quando tutti hanno scelto, vedrai dove ti trovi e chi c\'è con te.' : 'Aspetta gli altri tributi.'}</div>
      <div class="map-box">${mapFor(v)}</div></div>`;
  } else if (v.phase === 'clash') {
    main.innerHTML = '<div class="card watch"><div class="eye">⚔</div><p>Altri tributi si stanno affrontando.<br>Guarda lo schermo grande.</p></div>';
  } else {
    main.innerHTML = '<div class="card watch"><div class="eye">👁</div><p>Guarda lo schermo grande:<br>la cronaca è in corso.</p></div>';
  }
  renderAlliance(v);
  const rep = v.report || [];
  $('#g-report').style.display = rep.length && v.phase !== 'narration' ? '' : 'none';
  $('#g-report-body').innerHTML = rep.map((l) => `<p>${esc(l)}</p>`).join('');
}

$('#g-main').addEventListener('click', (e) => {
  const opt = e.target.closest('[data-action]');
  const tgt = e.target.closest('[data-target]');
  const zone = e.target.closest('[data-zone]');
  const person = e.target.closest('[data-person]');
  const act = e.target.closest('[data-act]');
  if (e.target.id === 'back') { pendingAction = null; renderGame(); return; }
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
  if (person) { pickPerson = pickPerson === person.dataset.person ? null : person.dataset.person; renderGame(); return; }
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
function renderAlliance(v) {
  const box = $('#g-ally');
  const a = v.alliance;
  if (!a || !a.open) { box.hidden = true; box.innerHTML = ''; giveSel = null; return; }
  box.hidden = false;
  if (!$('#ally-input')) {
    box.innerHTML = `<h2>La tua alleanza</h2><div id="ally-list" class="ally-list"></div>
      <div id="ally-give"></div>
      <h3>Chat segreta</h3><div id="ally-msgs" class="ally-msgs"></div>
      <form id="ally-form" class="ally-form" autocomplete="off"><input id="ally-input" maxlength="${a.max}" placeholder="Scrivi ai tuoi alleati…" enterkeyhint="send"><button class="btn gold" type="submit">Invia</button></form>
      <p class="muted small">La vedono solo i tuoi alleati, e solo mentre si sceglie.</p>`;
  }
  $('#ally-list').innerHTML = a.allies.map((x) => `<div class="ally-row" style="${x.isHuman ? `--pc:${x.color}` : ''}">
      <span class="d ${x.avatar ? 'has-img' : ''}" style="${x.isHuman ? `background-color:${x.color};` : ''}${x.avatar ? `background-image:url('${esc(x.avatar)}')` : ''}">${x.avatar ? '' : esc(x.name[0])}</span>
      <span class="pn"><b>${esc(x.name)}</b><small>${x.here ? 'Nella tua zona' : `In ${esc(x.zoneName)}`} · salute ${x.hp}${x.items.length ? ` · ${x.items.map(esc).join(', ')}` : ''}</small></span></div>`).join('');
  const here = a.allies.filter((x) => x.here);
  if (giveSel && !a.myItems.some((i) => i.id === giveSel)) giveSel = null;
  let give = '';
  if (!a.myItems.length) give = '';
  else if (!here.length) give = '<p class="muted small">Per passare un oggetto devi essere nella stessa zona di un alleato.</p>';
  else {
    const seen = new Set();
    const items = a.myItems.filter((i) => !seen.has(i.id) && seen.add(i.id));
    give = `<h3>Passa un oggetto</h3><div class="zone-chips">${items.map((i) => `<button class="chip ${giveSel === i.id ? 'sel' : ''}" data-give="${i.id}">${esc(i.label)}</button>`).join('')}</div>
      ${giveSel ? `<div class="give-to">${here.map((x) => `<button class="btn" data-give-to="${x.id}">Dai ${esc(a.myItems.find((i) => i.id === giveSel).label)} a ${esc(x.name)}</button>`).join('')}</div>` : '<p class="muted small">Il passaggio è immediato e non ti costa la scelta del turno.</p>'}`;
  }
  $('#ally-give').innerHTML = give;
  const msgs = $('#ally-msgs');
  const atBottom = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 40;
  msgs.innerHTML = a.chat.length ? a.chat.map((m) => m.sys
    ? `<div class="msg sys">${esc(m.text)}</div>`
    : `<div class="msg ${m.mine ? 'mine' : ''}">${m.mine ? '' : `<b style="${m.color ? `color:${m.color}` : ''}">${esc(m.from)}</b>`}${esc(m.text)}</div>`).join('')
    : '<p class="muted small">Ancora nessun messaggio.</p>';
  const newest = a.chat.length ? a.chat[a.chat.length - 1] : null;
  if (newest && newest.n > lastChatN) {
    if (lastChatN && !newest.mine) vibrate(40);
    lastChatN = newest.n;
    msgs.scrollTop = msgs.scrollHeight;
  } else if (atBottom) msgs.scrollTop = msgs.scrollHeight;
}
$('#g-status').addEventListener('click', (e) => {
  if (e.target.closest('#chat-jump')) $('#g-ally').scrollIntoView({ behavior: 'smooth', block: 'start' });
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
function renderClash() {
  const c = view.clash;
  show('s-clash');
  const T = CLASH_TEXT[c.mode] || CLASH_TEXT.free;
  const o = c.opponent;
  const desc = [`Settore ${o.sector}`, o.weapon ? `impugna: ${o.weapon}` : 'sembra disarmato', o.hp < 50 ? 'ha delle ferite' : 'sembra in forze'];
  $('.clash-eyebrow').textContent = c.ally ? (c.mode === 'defend' ? `Attaccano ${fullName(c.ally)}!` : `${fullName(c.ally)} va all'attacco`) : T.eyebrow;
  $('#s-clash').dataset.mode = c.mode;
  $('#c-opp').innerHTML = `${o.avatar ? `<div class="opp-face" style="background-image:url('${esc(o.avatar)}')"></div>` : ''}<div class="oname" style="${o.isHuman ? `color:${o.color}` : ''}">${esc(fullName(o))}</div><div class="odesc">${desc.join(' · ')}</div>${c.ally ? `<div class="oally">${c.mode === 'defend' ? 'Attacca' : 'Bersaglio di'} <b style="${c.ally.color ? `color:${c.ally.color}` : ''}">${esc(fullName(c.ally))}</b>, tuo alleato</div>` : ''}${c.left > 1 ? `<div class="oally">Hai ancora ${c.left} decisioni da prendere</div>` : ''}`;
  $('#c-buttons').innerHTML = (c.options || Object.keys(T.buttons)).map((k) => `<button class="cbtn ${CLASH_CLS[k]}" data-c="${k}"><span>${T.buttons[k][0]}</span><small>${T.buttons[k][1]}</small></button>`).join('');
  $('#s-clash').classList.toggle('picked', !!c.chosen);
  $('#c-wait').innerHTML = c.chosen ? `<div class="muted small caps">Hai scelto</div><div class="big">${T.buttons[c.chosen]?.[0] || c.chosen}</div><p>Il destino si deciderà sullo schermo grande.</p>` : '';
}
$('#c-buttons').addEventListener('click', (e) => {
  const b = e.target.closest('[data-c]');
  if (b) send('player:clash', b.dataset.c);
});

// ---------- eliminato / sponsor ----------
function renderDead() {
  const v = view;
  show('s-dead');
  $('#d-place').innerHTML = `${v.killedBy ? `Per mano di <b>${esc(v.killedBy)}</b>.<br>` : ''}${v.placement ? `Posizione finale: ${v.placement}ª su 24.` : ''}`;
  renderSummon(v);
  const sp = v.sponsor;
  if (!sp) { $('#d-sponsor').innerHTML = ''; return; }
  if (!sp.canGift) {
    $('#d-sponsor').innerHTML = '<h2>Sponsor</h2><p class="muted">Hai già mandato il tuo regalo oggi. Domani potrai aiutare ancora qualcuno.</p>';
    return;
  }
  if (!sp.open) {
    $('#d-sponsor').innerHTML = `<h2>Sponsor</h2><p class="muted">${sp.skipped ? 'Nessun regalo in questo turno.' : 'Una volta al giorno puoi mandare un regalo a un tributo ancora in vita.'} Si sceglie all'inizio del turno, insieme ai tributi.</p>`;
    return;
  }
  if (sponsorTarget && !sp.targets.find((t) => t.id === sponsorTarget)) sponsorTarget = null;
  $('#d-sponsor').innerHTML = `<h2>Diventa sponsor</h2><p class="muted small">Tocca a te, insieme ai tributi: manda un regalo a chi è ancora in vita (uno al giorno). Arriva prima delle azioni di questo turno.</p>
    <div class="sponsor-list">${sp.targets.map((t) => `<div class="sp ${sponsorTarget === t.id ? 'sel' : ''}" data-sp="${t.id}"><span class="d ${t.avatar ? 'has-img' : ''}" style="${t.color ? `background-color:${t.color};` : ''}${t.avatar ? `background-image:url('${esc(t.avatar)}')` : ''}">${t.avatar ? '' : esc(t.name[0])}</span>
      <span>${esc(t.name)}</span><span class="hp">S${t.sector} · ${t.hp}♥</span></div>`).join('')}</div>
    ${sponsorTarget ? `<div class="gifts"><button class="gift" data-gift="kit">Kit medico</button><button class="gift" data-gift="razioni">Razioni</button><button class="gift" data-gift="arma">Arma</button></div>` : ''}
    <button class="btn" id="sponsor-skip">Nessun regalo questo turno</button>`;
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
    <button class="btn" id="summon-skip">Nessun evento questo turno</button>`;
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
