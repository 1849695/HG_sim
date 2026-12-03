// Motore di gioco: stato della partita, fasi, risoluzione delle azioni e degli scontri.
// Non dipende da socket o rete: il server chiama i metodi e legge publicState()/playerView().

import crypto from 'node:crypto';
import {
  ZONES, ZONE_BY_ID, ADJACENCY, SECTORS, WEAPONS, WEAPON_BY_ID, SUPPLIES,
  PLAYER_COLORS, MAX_HUMANS, TOTAL_TRIBUTES, STAT_KEYS, STAT_POINTS, STAT_MIN, STAT_MAX,
  FIRST_NAMES_M, FIRST_NAMES_F, SURNAMES,
} from './data.js';
import { chooseAction, chooseClash, weaponOf } from './bot.js';
import * as N from './narrative.js';

export const DEFAULT_SETTINGS = {
  actionSeconds: 120,
  clashSeconds: 30,
};

const ACTION_LABELS = {
  monolite: { label: 'Corri al Monolite', desc: 'Armi e provviste migliori, ma lì si combatte.' },
  margini: { label: 'Arraffa ai margini', desc: 'Qualcosa di piccolo, poi via. Rischio basso.' },
  fuga: { label: 'Fuggi subito', desc: 'Nessun bottino, nessun rischio. Scegli dove andare.' },
  muovi: { label: 'Spostati', desc: 'Raggiungi una zona vicina.' },
  cerca: { label: 'Cerca risorse', desc: 'Cibo e oggetti. Conta l\'Ingegno.' },
  nascondi: { label: 'Nasconditi e riposa', desc: 'Recuperi salute e sei più difficile da trovare.' },
  caccia: { label: 'Vai a caccia', desc: 'Cerchi altri tributi nella tua zona.' },
};

export class Game {
  constructor({ rng = Math.random, settings = {}, now = () => Date.now() } = {}) {
    this.rng = rng;
    this.now = now;
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    this.reset();
  }

  reset() {
    this.phase = 'lobby'; // lobby | action | clash | narration | ended
    this.day = 1;
    this.time = 'giorno';
    this.tributes = [];
    this.choices = new Map();
    this.clashes = [];
    this.pending = null; // dati della fase in corso tra azione e scontri
    this.timerEnd = null;
    this.closed = new Set();
    this.closing = [];
    this.closureOrder = null;
    this.finalCall = false;
    this.narration = null;
    this.reports = new Map(); // id -> righe dell'ultimo turno che lo riguardano
    this.sponsorQueue = [];
    this.deathCounter = 0;
    this.fallenSinceMemorial = [];
    this.winnerId = null;
    this.version = 0;
  }

  // ---------- utilità ----------
  r() { return this.rng(); }
  pickOne(arr) { return arr[Math.floor(this.r() * arr.length)]; }
  shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.r() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  byId(id) { return this.tributes.find((t) => t.id === id); }
  alive() { return this.tributes.filter((t) => t.alive); }
  aliveCount() { return this.alive().length; }
  humans() { return this.tributes.filter((t) => t.isHuman); }
  isBloodbath() { return this.day === 1 && this.time === 'giorno'; }
  isZoneSafe(z) { return !this.closed.has(z) && !this.closing.includes(z); }
  touch() { this.version++; }

  // ---------- lobby ----------
  usedNames() { return new Set(this.tributes.map((t) => `${t.name} ${t.surname}`)); }

  randomName() {
    const used = this.usedNames();
    for (let i = 0; i < 200; i++) {
      const pool = this.r() < 0.5 ? FIRST_NAMES_M : FIRST_NAMES_F;
      const name = this.pickOne(pool);
      const surname = this.pickOne(SURNAMES);
      if (!used.has(`${name} ${surname}`)) return { name, surname };
    }
    return { name: 'Tributo', surname: String(this.tributes.length + 1) };
  }

  randomStats() {
    const s = Object.fromEntries(STAT_KEYS.map((k) => [k, STAT_MIN]));
    let left = STAT_POINTS - STAT_MIN * STAT_KEYS.length;
    while (left > 0) {
      const k = this.pickOne(STAT_KEYS);
      if (s[k] < STAT_MAX) { s[k]++; left--; }
    }
    return s;
  }

  freeSector() {
    const counts = Object.fromEntries(SECTORS.map((s) => [s.id, 0]));
    this.tributes.forEach((t) => counts[t.sector]++);
    const free = SECTORS.filter((s) => counts[s.id] < 2).map((s) => s.id);
    return free.length ? this.pickOne(free) : null;
  }

  makeTribute({ name, surname, isHuman }) {
    const t = {
      id: crypto.randomUUID().slice(0, 8),
      token: isHuman ? crypto.randomUUID() : null,
      name: String(name).trim().slice(0, 20),
      surname: String(surname).trim().slice(0, 24),
      isHuman,
      color: null,
      sector: this.freeSector(),
      stats: isHuman ? { forza: 3, agilita: 3, ingegno: 2, furtivita: 2 } : this.randomStats(),
      ready: !isHuman,
      hp: 100,
      energy: 100,
      zone: 'centro',
      alive: true,
      items: [],
      allies: [],
      kills: 0,
      connected: false,
      diedAt: null,
      deathOrder: null,
      cause: null,
      lastGiftDay: 0,
    };
    if (isHuman) {
      const used = new Set(this.humans().map((h) => h.color));
      t.color = PLAYER_COLORS.find((c) => !used.has(c));
    }
    return t;
  }

  addHuman({ name, surname }) {
    if (this.phase !== 'lobby') throw new Error('La partita è già iniziata.');
    if (!name || !surname) throw new Error('Inserisci nome e cognome.');
    if (this.humans().length >= MAX_HUMANS) throw new Error(`Massimo ${MAX_HUMANS} giocatori.`);
    if (this.tributes.length >= TOTAL_TRIBUTES) {
      // fa posto togliendo un tributo automatico
      const bot = [...this.tributes].reverse().find((t) => !t.isHuman);
      if (!bot) throw new Error('Arena piena.');
      this.removeTribute(bot.id);
    }
    const t = this.makeTribute({ name, surname, isHuman: true });
    this.tributes.push(t);
    this.touch();
    return t;
  }

  addBot(data = {}) {
    if (this.phase !== 'lobby') throw new Error('La partita è già iniziata.');
    if (this.tributes.length >= TOTAL_TRIBUTES) throw new Error('Arena piena.');
    const n = data.name && data.surname ? data : this.randomName();
    const t = this.makeTribute({ ...n, isHuman: false });
    this.tributes.push(t);
    this.touch();
    return t;
  }

  fillBots() {
    while (this.tributes.length < TOTAL_TRIBUTES) this.addBot();
  }

  removeTribute(id) {
    if (this.phase !== 'lobby') return;
    this.tributes = this.tributes.filter((t) => t.id !== id);
    this.touch();
  }

  findByToken(token) {
    return token ? this.tributes.find((t) => t.token === token) : null;
  }

  setStats(id, stats) {
    const t = this.byId(id);
    if (!t || this.phase !== 'lobby') return false;
    const clean = {};
    let sum = 0;
    for (const k of STAT_KEYS) {
      const v = Math.round(Number(stats[k]));
      if (!(v >= STAT_MIN && v <= STAT_MAX)) return false;
      clean[k] = v;
      sum += v;
    }
    if (sum !== STAT_POINTS) return false;
    t.stats = clean;
    t.ready = true;
    this.touch();
    return true;
  }

  setAvatar(id) {
    const t = this.byId(id);
    if (!t || !t.isHuman) return;
    t.avatarV = (t.avatarV || 0) + 1;
    this.touch();
  }

  setSector(id, sector) {
    const t = this.byId(id);
    sector = Number(sector);
    if (!t || !SECTORS.find((s) => s.id === sector) || this.phase !== 'lobby') return;
    const occupants = this.tributes.filter((o) => o.sector === sector && o.id !== id);
    if (occupants.length >= 2) occupants[occupants.length - 1].sector = t.sector; // scambio
    t.sector = sector;
    this.touch();
  }

  randomizeSectors() {
    if (this.phase !== 'lobby') return;
    const slots = this.shuffle(SECTORS.flatMap((s) => [s.id, s.id]));
    this.tributes.forEach((t, i) => { t.sector = slots[i]; });
    this.touch();
  }

  setSettings(s) {
    const a = Number(s.actionSeconds);
    const c = Number(s.clashSeconds);
    if (a >= 15 && a <= 300) this.settings.actionSeconds = Math.round(a);
    if (c >= 10 && c <= 120) this.settings.clashSeconds = Math.round(c);
    this.touch();
  }

  start() {
    if (this.phase !== 'lobby') return;
    this.fillBots();
    // settori mancanti
    this.tributes.forEach((t) => { if (!t.sector) t.sector = this.freeSector(); });
    // ordine dei settori sigillati: prima l'anello esterno, poi quello interno
    this.closureOrder = [
      ...this.shuffle(ZONES.filter((z) => z.ring === 2).map((z) => z.id)),
      ...this.shuffle(ZONES.filter((z) => z.ring === 1).map((z) => z.id)),
    ];
    this.tributes.forEach((t) => { t.zone = 'centro'; });
    this.beginAction();
  }

  // ---------- fase decisionale ----------
  beginAction() {
    this.phase = 'action';
    this.choices = new Map();
    // annuncio delle zone che si sigilleranno al tramonto
    this.closing = [];
    if (this.time === 'giorno' && this.day >= 2 && !this.finalCall) {
      this.closing = this.closureOrder.filter((z) => !this.closed.has(z)).slice(0, 2);
    }
    if (!this.finalCall && (this.aliveCount() <= 5 || this.day >= 6)) {
      this.finalCall = true;
      this.closing = [];
    }
    this.timerEnd = this.now() + this.settings.actionSeconds * 1000;
    this.touch();
    if (!this.alive().some((t) => t.isHuman)) this.endAction();
  }

  optionsFor(t) {
    if (!t.alive || this.phase !== 'action') return [];
    const opt = (action, extra = {}) => ({ action, ...ACTION_LABELS[action], ...extra });
    if (this.isBloodbath()) {
      return [
        opt('monolite'),
        opt('margini'),
        opt('fuga', { targets: ADJACENCY.centro.map((z) => this.zoneTarget(z)) }),
      ];
    }
    if (this.finalCall) return [opt('caccia'), opt('nascondi')];
    const targets = ADJACENCY[t.zone].filter((z) => !this.closed.has(z)).map((z) => this.zoneTarget(z));
    const list = [opt('cerca'), opt('nascondi'), opt('caccia')];
    if (targets.length) list.unshift(opt('muovi', { targets }));
    return list;
  }

  zoneTarget(z) {
    return { id: z, name: ZONE_BY_ID[z].name, closing: this.closing.includes(z) };
  }

  validChoice(t, c) {
    if (!c || typeof c.action !== 'string') return false;
    const opt = this.optionsFor(t).find((o) => o.action === c.action);
    if (!opt) return false;
    if (opt.targets) return opt.targets.some((z) => z.id === c.target);
    return true;
  }

  submitAction(id, choice) {
    const t = this.byId(id);
    if (this.phase !== 'action' || !t || !t.alive || !t.isHuman) return false;
    if (!this.validChoice(t, choice)) return false;
    this.choices.set(id, { action: choice.action, target: choice.target });
    this.touch();
    if (this.alive().filter((x) => x.isHuman).every((x) => this.choices.has(x.id))) this.endAction();
    return true;
  }

  endAction() {
    if (this.phase !== 'action') return;
    for (const t of this.alive()) {
      if (!this.choices.has(t.id)) {
        this.choices.set(t.id, { ...chooseAction(this, t, this.rng), auto: t.isHuman });
      }
    }
    this.resolveFirstHalf();
  }

  // ---------- risoluzione ----------
  ev(text, opts = {}) {
    const e = { text, ids: opts.ids || [], kind: opts.kind || 'minor', deaths: opts.deaths || [], moves: opts.moves || {}, important: !!opts.important };
    if (opts.formed) e.formed = true;
    this.pending.events.push(e);
    return e;
  }

  moveTo(t, z) {
    t.zone = z;
    return { [t.id]: z };
  }

  safeExitFrom(z) {
    const exits = ADJACENCY[z].filter((x) => !this.closed.has(x));
    if (!exits.length) return 'centro';
    exits.sort((a, b) => ZONE_BY_ID[a].ring - ZONE_BY_ID[b].ring);
    const best = exits.filter((x) => ZONE_BY_ID[x].ring === ZONE_BY_ID[exits[0]].ring);
    return this.pickOne(best);
  }

  kill(t, cause, killer = null) {
    if (!t.alive) return;
    t.alive = false;
    t.hp = 0;
    t.cause = cause;
    t.diedAt = { day: this.day, time: this.time };
    t.deathOrder = ++this.deathCounter;
    t.allies.forEach((aid) => {
      const a = this.byId(aid);
      if (a) a.allies = a.allies.filter((x) => x !== t.id);
    });
    t.allies = [];
    if (killer) killer.kills++;
    this.fallenSinceMemorial.push(t.id);
  }

  hurt(t, dmg) {
    t.hp = Math.max(0, Math.round(t.hp - dmg));
    return t.hp <= 0;
  }

  giveItem(t, id) {
    if (WEAPON_BY_ID[id]) {
      const cur = weaponOf(t);
      if (cur && cur.power >= WEAPON_BY_ID[id].power) return false;
      if (cur) t.items = t.items.filter((x) => x !== cur.id);
    } else if (t.items.filter((x) => x === id).length >= 2) {
      return false;
    }
    t.items.push(id);
    return true;
  }

  itemName(id) {
    return WEAPON_BY_ID[id]?.name || SUPPLIES[id]?.name || id;
  }

  randomWeapon(light = false) {
    const pool = light ? WEAPONS.filter((w) => w.power <= 2) : WEAPONS;
    return this.pickOne(pool).id;
  }

  resolveFirstHalf() {
    const rng = this.rng;
    const startZones = Object.fromEntries(this.tributes.map((t) => [t.id, t.zone]));
    const startAlive = this.tributes.filter((t) => t.alive).map((t) => t.id);
    this.pending = { events: [], encounters: [], startZones, startAlive, hunters: new Set(), hiders: new Set(), foundSomeone: new Set() };
    const P = this.pending;
    const alive = this.alive();

    this.ev(N.phaseIntro(rng, this.day, this.time, alive.length), { kind: 'phase', important: true });

    if (this.finalCall && !this.finalAnnounced) {
      this.finalAnnounced = true;
      this.ev('Una voce rimbomba nell\'arena: «Tributi, il Monolite vi attende». Le barriere avanzano da ogni lato. È il richiamo finale.', { kind: 'phase', important: true });
      // le alleanze si spezzano
      const broken = new Set();
      for (const t of alive) {
        for (const aid of t.allies) {
          const key = [t.id, aid].sort().join('-');
          if (broken.has(key)) continue;
          broken.add(key);
          this.ev(N.line(rng, 'allianceBroken', t, this.byId(aid)), { ids: [t.id, aid], kind: 'ally', important: true });
        }
      }
      alive.forEach((t) => { t.allies = []; });
    }

    // regali degli sponsor
    for (const g of this.sponsorQueue) {
      const to = this.byId(g.to);
      if (!to || !to.alive) continue;
      const item = g.gift === 'arma' ? this.randomWeapon() : g.gift;
      if (this.giveItem(to, item)) {
        this.ev(N.line(rng, 'sponsor', to, null, { item: this.itemName(item) }), { ids: [to.id, g.from], kind: 'sponsor', important: true });
      }
    }
    this.sponsorQueue = [];

    // movimenti e azioni iniziali
    const order = this.shuffle(alive);
    const bloodbath = this.isBloodbath();
    for (const t of order) {
      const c = this.choices.get(t.id);
      if (bloodbath) {
        if (c.action === 'monolite') {
          P.hunters.add(t.id);
          t.monolite = true;
        } else if (c.action === 'margini') {
          t.margini = true;
        } else if (c.action === 'fuga') {
          const moves = this.moveTo(t, c.target);
          this.ev(N.line(rng, 'fuga', t, null, { zona: ZONE_BY_ID[c.target].name }), { ids: [t.id], moves, kind: t.isHuman ? 'move' : 'minor', important: t.isHuman });
        }
        continue;
      }
      if (this.finalCall) {
        if (t.zone !== 'centro') this.moveTo(t, 'centro');
        if (c.action === 'caccia') P.hunters.add(t.id);
        if (c.action === 'nascondi') P.hiders.add(t.id);
        continue;
      }
      if (c.action === 'muovi' && c.target) {
        const moves = this.moveTo(t, c.target);
        const kind = this.time === 'notte' ? 'moveNight' : 'move';
        this.ev(N.line(rng, kind, t, null, { zona: ZONE_BY_ID[c.target].name }), { ids: [t.id], moves, kind: t.isHuman ? 'move' : 'minor', important: t.isHuman });
      } else if (c.action === 'caccia') {
        P.hunters.add(t.id);
      } else if (c.action === 'nascondi') {
        P.hiders.add(t.id);
      }
    }
    if (this.finalCall) {
      const moves = Object.fromEntries(alive.map((t) => [t.id, 'centro']));
      this.ev('Gli ultimi tributi si ritrovano faccia a faccia ai piedi del Monolite.', { ids: alive.map((t) => t.id), moves, kind: 'phase', important: true });
    }

    // bagno di sangue: bottino al Monolite e ai margini
    if (bloodbath) {
      for (const t of order) {
        if (t.monolite) {
          const r = this.r();
          const item = r < 0.6 ? this.randomWeapon() : r < 0.75 ? 'kit' : r < 0.9 ? 'razioni' : null;
          if (item && this.giveItem(t, item)) {
            this.ev(N.line(rng, 'monoliteLoot', t, null, { item: this.itemName(item) }), { ids: [t.id], kind: 'loot', important: t.isHuman });
          } else {
            this.ev(N.line(rng, 'monoliteEmpty', t), { ids: [t.id], kind: 'minor', important: t.isHuman });
          }
        }
      }
    }

    // zone sigillate (si chiudono dopo i movimenti)
    if (this.closing.length) {
      for (const z of this.closing) this.closed.add(z);
      this.ev(`Al tramonto le barriere si chiudono su ${this.closing.map((z) => ZONE_BY_ID[z].name).join(' e ')}.`, { kind: 'zone', important: true, zones: [...this.closing] });
      this.pending.events[this.pending.events.length - 1].zones = [...this.closing];
      for (const t of this.alive()) {
        if (this.closed.has(t.zone)) {
          const zname = ZONE_BY_ID[t.zone].name;
          const dead = this.hurt(t, 30 + this.r() * 20);
          if (dead) {
            this.kill(t, 'gas');
            this.ev(N.line(rng, 'zoneSealedDeath', t, null, { zona: zname }), { ids: [t.id], deaths: [t.id], kind: 'death', important: true });
          } else {
            const moves = this.moveTo(t, this.safeExitFrom(t.zone));
            this.ev(N.line(rng, 'zoneSealedHit', t, null, { zona: zname }), { ids: [t.id], moves, kind: 'hazard', important: t.isHuman });
          }
        }
      }
      this.closing = [];
    }

    // ricerca risorse e riposo
    for (const t of this.shuffle(this.alive())) {
      const c = this.choices.get(t.id);
      if (c.action === 'cerca') this.forage(t);
      if (c.action === 'nascondi' && !this.finalCall) {
        t.hp = Math.min(100, t.hp + (this.time === 'notte' ? 15 : 10));
        this.ev(N.line(rng, this.time === 'notte' ? 'hideNight' : 'hide', t), { ids: [t.id], kind: 'minor', important: false });
      }
    }

    // eventi dell'arena
    if (this.day >= 2 && !this.finalCall && this.r() < 0.35) this.hazard();

    // incontri
    P.encounters = this.findEncounters();
    this.clashes = [];
    for (const [a, b] of P.encounters) {
      const clash = { a: a.id, b: b.id, choices: {} };
      if (!a.isHuman) clash.choices[a.id] = chooseClash(this, a, b, rng);
      if (!b.isHuman) clash.choices[b.id] = chooseClash(this, b, a, rng);
      clash.human = a.isHuman || b.isHuman;
      this.clashes.push(clash);
    }
    if (this.clashes.some((c) => c.human)) {
      this.phase = 'clash';
      this.timerEnd = this.now() + this.settings.clashSeconds * 1000;
      this.touch();
    } else {
      this.resolveSecondHalf();
    }
  }

  forage(t) {
    const rng = this.rng;
    const z = ZONE_BY_ID[t.zone];
    const chance = 0.3 + t.stats.ingegno * 0.08 + z.food * 0.08 - (this.time === 'notte' ? 0.1 : 0);
    if (this.r() > chance) {
      this.ev(N.line(rng, 'forageNothing', t), { ids: [t.id], kind: 'minor' });
      return;
    }
    if (this.r() < 0.55) {
      t.energy = Math.min(100, t.energy + 35);
      this.ev(N.line(rng, 'forageFood', t), { ids: [t.id], kind: 'minor', important: t.isHuman });
      return;
    }
    const item = !weaponOf(t) && this.r() < 0.45 ? this.randomWeapon(true) : this.r() < 0.5 ? 'kit' : 'razioni';
    if (this.giveItem(t, item)) {
      this.ev(N.line(rng, 'forageItem', t, null, { item: this.itemName(item) }), { ids: [t.id], kind: 'loot', important: t.isHuman });
    } else {
      t.energy = Math.min(100, t.energy + 25);
      this.ev(N.line(rng, 'forageFood', t), { ids: [t.id], kind: 'minor' });
    }
  }

  hazard() {
    const rng = this.rng;
    const occupied = [...new Set(this.alive().map((t) => t.zone))].filter((z) => z !== 'centro');
    if (!occupied.length) return;
    const zone = this.pickOne(occupied);
    const key = this.pickOne(N.HAZARD_KEYS);
    const zname = ZONE_BY_ID[zone].name;
    this.ev(N.hazardLine(rng, key, 'intro', null, { zona: zname }), { kind: 'hazard', important: true, zones: [zone] });
    this.pending.events[this.pending.events.length - 1].zones = [zone];
    for (const t of this.alive().filter((x) => x.zone === zone)) {
      const escape = 0.15 + t.stats.agilita * 0.09 + t.stats.ingegno * 0.04 + (this.pending.hiders.has(t.id) ? t.stats.furtivita * 0.03 : 0);
      if (this.r() < escape) {
        this.ev(N.hazardLine(rng, key, 'escape', t), { ids: [t.id], kind: 'hazard', important: t.isHuman });
      } else if (this.hurt(t, 25 + this.r() * 25)) {
        this.kill(t, key);
        this.ev(N.hazardLine(rng, key, 'death', t), { ids: [t.id], deaths: [t.id], kind: 'death', important: true });
      } else {
        this.ev(N.hazardLine(rng, key, 'hit', t), { ids: [t.id], kind: 'hazard', important: t.isHuman });
      }
    }
  }

  findEncounters() {
    const P = this.pending;
    const used = new Set();
    const result = [];
    const aliveN = this.aliveCount();
    const byZone = {};
    for (const t of this.alive()) (byZone[t.zone] ||= []).push(t);
    for (const list of Object.values(byZone)) {
      const people = this.shuffle(list);
      for (let i = 0; i < people.length; i++) {
        for (let j = i + 1; j < people.length; j++) {
          const a = people[i];
          const b = people[j];
          if (used.has(a.id) || used.has(b.id)) continue;
          if (a.allies.includes(b.id)) continue;
          let p;
          if (this.finalCall) p = 0.95;
          else if (this.isBloodbath()) {
            if (a.monolite && b.monolite) p = 0.9;
            else if ((a.monolite || a.margini) && (b.monolite || b.margini)) p = 0.25;
            else p = 0;
          } else {
            p = this.time === 'notte' ? 0.32 : 0.5;
            if (P.hunters.has(a.id) || P.hunters.has(b.id)) p += 0.35;
            for (const h of [a, b]) {
              if (P.hiders.has(h.id)) p -= 0.08 + h.stats.furtivita * 0.04 + ZONE_BY_ID[h.zone].cover * 0.03;
            }
            if (aliveN <= 10) p += 0.25;
          }
          p = Math.max(0, Math.min(0.97, p));
          if (this.r() < p) {
            used.add(a.id);
            used.add(b.id);
            result.push([a, b]);
            P.foundSomeone.add(a.id);
            P.foundSomeone.add(b.id);
          } else if (p > 0.05 && (P.hiders.has(a.id) || P.hiders.has(b.id)) && this.r() < 0.12) {
            const [x, y] = P.hiders.has(a.id) ? [a, b] : [b, a];
            this.ev(N.line(this.rng, 'sneakPast', x, y), { ids: [x.id, y.id], kind: 'minor', important: x.isHuman || y.isHuman });
          }
        }
      }
    }
    return result;
  }

  submitClash(id, choice) {
    if (this.phase !== 'clash') return false;
    if (!['attacca', 'fuggi', 'alleanza'].includes(choice)) return false;
    const clash = this.clashes.find((c) => (c.a === id || c.b === id) && !c.choices[id]);
    if (!clash) return false;
    clash.choices[id] = choice;
    this.touch();
    if (this.clashes.every((c) => c.choices[c.a] && c.choices[c.b])) this.resolveSecondHalf();
    return true;
  }

  endClash() {
    if (this.phase !== 'clash') return;
    this.resolveSecondHalf();
  }

  resolveSecondHalf() {
    const rng = this.rng;
    const P = this.pending;
    // scelte automatiche per chi non ha risposto
    for (const c of this.clashes) {
      for (const [me, other] of [[c.a, c.b], [c.b, c.a]]) {
        if (!c.choices[me]) c.choices[me] = chooseClash(this, this.byId(me), this.byId(other), rng);
      }
    }
    for (const c of this.clashes) {
      const a = this.byId(c.a);
      const b = this.byId(c.b);
      if (!a.alive || !b.alive) continue;
      this.resolveEncounter(a, b, c.choices[a.id], c.choices[b.id]);
    }

    // cacciatori che non hanno trovato nessuno
    for (const id of P.hunters) {
      const t = this.byId(id);
      if (t.alive && !P.foundSomeone.has(id) && !this.isBloodbath()) {
        this.ev(N.line(rng, 'huntNothing', t, null, { zona: ZONE_BY_ID[t.zone].name }), { ids: [t.id], kind: 'minor', important: t.isHuman });
      }
    }

    // fine del bagno di sangue: chi è al Monolite ai margini si disperde
    if (this.isBloodbath()) {
      for (const t of this.alive()) {
        if (t.margini) {
          const z = this.pickOne(ADJACENCY.centro);
          const moves = this.moveTo(t, z);
          const item = this.r() < 0.5 ? 'razioni' : this.r() < 0.5 ? this.randomWeapon(true) : null;
          if (item && this.giveItem(t, item)) {
            this.ev(N.line(rng, 'margini', t, null, { item: this.itemName(item), zona: ZONE_BY_ID[z].name }), { ids: [t.id], moves, kind: t.isHuman ? 'loot' : 'minor', important: t.isHuman });
          } else {
            this.ev(N.line(rng, 'marginiEmpty', t, null, { zona: ZONE_BY_ID[z].name }), { ids: [t.id], moves, kind: 'minor', important: t.isHuman });
          }
        }
        delete t.margini;
        delete t.monolite;
      }
    }

    // mantenimento: fame, cure, razioni
    for (const t of this.alive()) {
      t.energy = Math.max(0, t.energy - (this.time === 'notte' ? 12 : 10));
      if (t.energy < 35 && t.items.includes('razioni')) {
        t.items.splice(t.items.indexOf('razioni'), 1);
        t.energy = Math.min(100, t.energy + 45);
        this.ev(N.line(rng, 'ration', t, null, { item: SUPPLIES.razioni.name }), { ids: [t.id], kind: 'minor' });
      }
      if (t.hp < 50 && t.items.includes('kit')) {
        t.items.splice(t.items.indexOf('kit'), 1);
        t.hp = Math.min(100, t.hp + 40);
        this.ev(N.line(rng, 'medkit', t, null, { item: SUPPLIES.kit.name }), { ids: [t.id], kind: 'minor', important: t.isHuman });
      }
      if (t.energy <= 0 && !this.finalCall) {
        if (this.hurt(t, 15)) {
          this.kill(t, 'fame');
          this.ev(N.line(rng, 'hungerDeath', t), { ids: [t.id], deaths: [t.id], kind: 'death', important: true });
        } else {
          this.ev(N.line(rng, 'hungerHurt', t), { ids: [t.id], kind: 'minor', important: t.isHuman });
        }
      }
    }

    // memoriale a fine notte o a fine partita
    const over = this.aliveCount() <= 1;
    if ((this.time === 'notte' || over) && this.fallenSinceMemorial.length) {
      const ids = [...this.fallenSinceMemorial];
      this.ev(ids.length === 1 ? 'Un rintocco attraversa il cielo. Un tributo è caduto.' : `${ids.length} rintocchi attraversano il cielo. Questi sono i caduti.`, { ids, kind: 'memorial', important: true });
      this.fallenSinceMemorial = [];
    }

    if (over) this.decideWinner();
    this.startNarration();
  }

  resolveEncounter(a, b, ca, cb) {
    const rng = this.rng;
    const imp = a.isHuman || b.isHuman;
    const ids = [a.id, b.id];
    const key = [ca, cb].sort().join('+');
    switch (key) {
      case 'attacca+attacca':
        this.fight(a, b, {});
        break;
      case 'attacca+fuggi': {
        const [att, fug] = ca === 'attacca' ? [a, b] : [b, a];
        this.chase(att, fug);
        break;
      }
      case 'alleanza+attacca': {
        const [att, naive] = ca === 'attacca' ? [a, b] : [b, a];
        this.ev(N.line(rng, 'betray', att, naive), { ids: [att.id, naive.id], kind: 'fight', important: imp });
        this.fight(att, naive, { defPenalty: 4, attNoDamage: true });
        break;
      }
      case 'fuggi+fuggi':
        if (this.finalCall) {
          this.ev('Non c\'è più nessun posto dove scappare: [[' + a.id + ']] e [[' + b.id + ']] sono costretti a battersi.', { ids, kind: 'fight', important: imp });
          this.fight(a, b, {});
          break;
        }
        this.ev(N.line(rng, 'bothFlee', a, b), { ids, kind: 'minor', important: imp });
        break;
      case 'alleanza+fuggi': {
        const [prop, fug] = ca === 'alleanza' ? [a, b] : [b, a];
        this.ev(N.line(rng, 'allyRefused', prop, fug), { ids: [prop.id, fug.id], kind: 'minor', important: imp });
        break;
      }
      case 'alleanza+alleanza':
        a.allies.push(b.id);
        b.allies.push(a.id);
        this.ev(N.line(rng, 'allyFormed', a, b), { ids, kind: 'ally', important: true, formed: true });
        break;
      default:
        break;
    }
  }

  combatPower(t, foe) {
    const w = weaponOf(t);
    const allies = t.allies.map((id) => this.byId(id)).filter((x) => x && x.alive && x.zone === t.zone && x.id !== foe.id);
    return t.stats.forza * 2 + t.stats.agilita + (w ? w.power : 0) + t.hp / 25 + Math.min(4, allies.length * 2) + this.r() * 6;
  }

  weaponPhrase(w) {
    if (!w) return '';
    if (w.id === 'arco') return ' scoccando una freccia dopo l\'altra';
    if (w.id === 'fionda') return ' con la fionda';
    return ` brandendo ${w.name}`;
  }

  fight(att, def, { defPenalty = 0, attNoDamage = false }) {
    const rng = this.rng;
    const pa = this.combatPower(att, def);
    const pb = this.combatPower(def, att) - defPenalty;
    const imp = att.isHuman || def.isHuman;
    const diff = Math.abs(pa - pb);
    if (diff < 1.5 && !attNoDamage && !this.finalCall) {
      this.hurt(att, 10 + this.r() * 10);
      this.hurt(def, 10 + this.r() * 10);
      for (const t of [att, def]) if (t.hp <= 0) t.hp = 5;
      this.ev(N.line(rng, 'fightDraw', att, def), { ids: [att.id, def.id], kind: 'fight', important: imp });
      return;
    }
    const [w, l] = pa >= pb ? [att, def] : [def, att];
    const weapon = weaponOf(w);
    let dmg = 56 + diff * 6 + (weapon ? weapon.dmg * 1.8 : 0);
    if (this.isBloodbath() || this.finalCall) dmg *= 1.35;
    if (diff >= 7) dmg = Math.max(dmg, l.hp); // vittoria schiacciante
    const conArma = this.weaponPhrase(weapon);
    if (!(attNoDamage && w === att)) {
      this.hurt(w, Math.max(0, 14 - diff * 2));
      if (w.hp <= 0) w.hp = 5;
    }
    if (this.hurt(l, dmg)) {
      this.kill(l, 'scontro', w);
      this.ev(N.line(rng, 'fightKill', w, l, { conArma }), { ids: [w.id, l.id], deaths: [l.id], kind: 'death', important: true });
      // bottino dal caduto
      const lw = weaponOf(l);
      if (lw && this.giveItem(w, lw.id)) {
        this.ev(N.line(rng, 'steal', w, l, { item: lw.name }), { ids: [w.id, l.id], kind: 'loot', important: imp });
      }
      for (const s of ['kit', 'razioni']) if (l.items.includes(s)) this.giveItem(w, s);
      l.items = [];
    } else {
      const z = this.safeExitFrom(l.zone);
      const moves = this.moveTo(l, z);
      this.ev(N.line(rng, 'fightWound', w, l, { conArma }), { ids: [w.id, l.id], moves, kind: 'fight', important: imp });
    }
  }

  chase(att, fug) {
    const rng = this.rng;
    const w = weaponOf(att);
    const esc = fug.stats.agilita * 2 + fug.stats.furtivita + ZONE_BY_ID[fug.zone].cover + this.r() * 6 - 2;
    const ch = att.stats.agilita * 2 + att.stats.ingegno + (w?.ranged ? 3 : 0) + this.r() * 6;
    const imp = att.isHuman || fug.isHuman;
    if (esc >= ch + (this.finalCall ? 3 : 0)) {
      if (this.finalCall) {
        this.ev(N.line(rng, 'fleeOkFinal', att, fug), { ids: [att.id, fug.id], kind: 'fight', important: imp });
        return;
      }
      const z = this.safeExitFrom(fug.zone);
      const moves = this.moveTo(fug, z);
      this.ev(N.line(rng, 'fleeOk', att, fug, { zona: ZONE_BY_ID[z].name }), { ids: [att.id, fug.id], moves, kind: 'fight', important: imp });
    } else {
      this.ev(N.line(rng, 'fleeFail', att, fug), { ids: [att.id, fug.id], kind: 'fight', important: imp });
      this.fight(att, fug, { defPenalty: 3, attNoDamage: true });
    }
  }

  decideWinner() {
    const alive = this.alive();
    if (alive.length === 1) {
      this.winnerId = alive[0].id;
    } else if (alive.length === 0) {
      // morti nello stesso istante: vince chi è caduto per ultimo
      const last = [...this.tributes].sort((x, y) => y.deathOrder - x.deathOrder)[0];
      last.alive = true;
      last.hp = 1;
      this.winnerId = last.id;
      this.ev(`Contro ogni previsione, [[${last.id}]] respira ancora. I medici dell'arena lo confermano.`, { ids: [last.id], kind: 'phase', important: true });
    }
    const w = this.byId(this.winnerId);
    this.ev(`[[${w.id}]] del Settore ${w.sector} è l'ultimo tributo in piedi. I Giochi sono finiti.`, { ids: [w.id], kind: 'winner', important: true });
  }

  startNarration() {
    const P = this.pending;
    // resoconto personale per i telefoni
    this.reports = new Map();
    for (const e of P.events) {
      for (const id of e.ids) {
        if (!this.reports.has(id)) this.reports.set(id, []);
        this.reports.get(id).push(e.text);
      }
    }
    this.narration = {
      id: `${this.day}-${this.time}`,
      title: N.phaseTitle(this.day, this.time),
      day: this.day,
      time: this.time,
      events: P.events,
      startZones: P.startZones,
      startAlive: P.startAlive,
    };
    this.phase = 'narration';
    this.clashes = [];
    // margine di sicurezza: se lo schermo principale non risponde, si va avanti da soli
    // (il resoconto aspetta il pulsante Continua, quindi il margine è ampio)
    this.timerEnd = this.now() + 30 * 60 * 1000;
    this.touch();
  }

  narrationDone() {
    if (this.phase !== 'narration') return;
    if (this.winnerId) {
      this.phase = 'ended';
      this.timerEnd = null;
      this.touch();
      return;
    }
    if (this.time === 'giorno') {
      this.time = 'notte';
    } else {
      this.time = 'giorno';
      this.day++;
    }
    this.beginAction();
  }

  // chiamato periodicamente dal server
  tick() {
    if (!this.timerEnd || this.now() < this.timerEnd) return;
    if (this.phase === 'action') this.endAction();
    else if (this.phase === 'clash') this.endClash();
    else if (this.phase === 'narration') this.narrationDone();
  }

  // ---------- sponsor (tributi eliminati) ----------
  sponsor(fromId, toId, gift) {
    const from = this.byId(fromId);
    const to = this.byId(toId);
    if (!from || from.alive || !from.isHuman || !to || !to.alive) return false;
    if (!['kit', 'razioni', 'arma'].includes(gift)) return false;
    if (from.lastGiftDay >= this.day || this.phase === 'ended' || this.phase === 'lobby') return false;
    from.lastGiftDay = this.day;
    this.sponsorQueue.push({ from: fromId, to: toId, gift });
    this.touch();
    return true;
  }

  // ---------- viste ----------
  publicTribute(t) {
    const w = weaponOf(t);
    return {
      id: t.id,
      name: t.name,
      surname: t.surname,
      sector: t.sector,
      isHuman: t.isHuman,
      color: t.color,
      stats: t.stats,
      ready: t.ready,
      hp: t.hp,
      energy: t.energy,
      zone: t.zone,
      alive: t.alive,
      kills: t.kills,
      allies: t.allies,
      weapon: w ? w.label : null,
      items: t.items.map((i) => WEAPON_BY_ID[i]?.label || SUPPLIES[i]?.label || i),
      connected: t.connected,
      avatar: t.avatarV ? `/avatar/${t.id}?v=${t.avatarV}` : null,
      diedAt: t.diedAt,
      deathOrder: t.deathOrder,
      cause: t.cause,
      hasChosen: this.phase === 'action' && this.choices.has(t.id),
    };
  }

  publicState() {
    return {
      phase: this.phase,
      day: this.day,
      time: this.time,
      timerEnd: this.timerEnd,
      serverNow: this.now(),
      settings: this.settings,
      tributes: this.tributes.map((t) => this.publicTribute(t)),
      closed: [...this.closed],
      closing: this.closing,
      finalCall: this.finalCall,
      bloodbath: this.isBloodbath(),
      clashes: this.clashes.map((c) => ({ a: c.a, b: c.b, human: c.human, done: !!(c.choices[c.a] && c.choices[c.b]) })),
      narration: this.phase === 'narration' ? this.narration : null,
      winnerId: this.winnerId,
      version: this.version,
    };
  }

  playerView(id) {
    const t = this.byId(id);
    if (!t) return null;
    const clash = this.phase === 'clash' ? this.clashes.find((c) => c.a === id || c.b === id) : null;
    let clashView = null;
    if (clash) {
      const opp = this.byId(clash.a === id ? clash.b : clash.a);
      clashView = {
        opponent: { avatar: this.publicTribute(opp).avatar, name: opp.name, surname: opp.surname, sector: opp.sector, isHuman: opp.isHuman, color: opp.color, weapon: weaponOf(opp)?.label || null, hp: opp.hp },
        chosen: clash.choices[id] || null,
      };
    }
    const choice = this.choices.get(id);
    return {
      phase: this.phase,
      day: this.day,
      time: this.time,
      timerEnd: this.timerEnd,
      serverNow: this.now(),
      bloodbath: this.isBloodbath(),
      finalCall: this.finalCall,
      me: {
        ...this.publicTribute(t),
        stats: t.stats,
        zoneName: ZONE_BY_ID[t.zone].name,
        zoneClosing: this.closing.includes(t.zone),
        allyNames: t.allies.map((a) => { const x = this.byId(a); return `${x.name} ${x.surname}`; }),
      },
      options: this.phase === 'action' && !this.choices.has(id) ? this.optionsFor(t) : [],
      chosen: this.phase === 'action' && choice ? { action: choice.action, label: ACTION_LABELS[choice.action]?.label, target: choice.target ? ZONE_BY_ID[choice.target].name : null } : null,
      clash: clashView,
      waitingClash: this.phase === 'clash' && !clash,
      report: (this.reports.get(id) || []).map((s) => this.resolveNames(s)),
      sponsor: !t.alive && this.phase !== 'ended'
        ? { canGift: t.lastGiftDay < this.day, targets: this.alive().map((x) => ({ avatar: this.publicTribute(x).avatar, id: x.id, name: `${x.name} ${x.surname}`, sector: x.sector, hp: x.hp, color: x.color })) }
        : null,
      winner: this.winnerId ? (() => { const w = this.byId(this.winnerId); return { id: w.id, name: `${w.name} ${w.surname}`, sector: w.sector }; })() : null,
      placement: !t.alive && t.deathOrder ? TOTAL_TRIBUTES - t.deathOrder + 1 : null,
    };
  }

  resolveNames(s) {
    return s.replace(/\[\[(\w+)\]\]/g, (_, id) => {
      const t = this.byId(id);
      return t ? `${t.name} ${t.surname}` : '???';
    });
  }
}
