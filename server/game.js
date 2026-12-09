// Motore di gioco: stato della partita, fasi, risoluzione delle azioni e degli scontri.
// Non dipende da socket o rete: il server chiama i metodi e legge publicState()/playerView().

import crypto from 'node:crypto';
import {
  ZONES, ZONE_BY_ID, ADJACENCY, SECTORS, WEAPONS, WEAPON_BY_ID, SUPPLIES,
  PLAYER_COLORS, MAX_HUMANS, TOTAL_TRIBUTES, STAT_KEYS, STAT_POINTS, STAT_MIN, STAT_MAX,
  FIRST_NAMES_M, FIRST_NAMES_F, SURNAMES,
} from './data.js';
import { chooseAction, chooseMove, chooseClash, chooseSupport, weaponOf } from './bot.js';
import * as N from './narrative.js';

// durata: la partita deve chiudersi entro il Giorno 5
const CLOSURES_PER_DAY = 3; // zone sigillate ogni giorno dal Giorno 2
const FINAL_CALL_ALIVE = 6; // richiamo finale quando restano così pochi tributi…
const FINAL_CALL_DAY = 4; // …o al più tardi all'alba del Giorno 4
const HAZARD_CHANCE = { first: 0.35, later: 0.55, final: 0.5 }; // probabilità di un evento casuale per fase
const SUMMON_TOKENS = { natura: 2, ibrido: 2 }; // eventi a disposizione di ogni giocatore eliminato (con eventi "medi")
const SUMMON_LAST_DAY = 3; // i caduti scatenano eventi fino alla notte di questo giorno, anche sul Monolite
const SUSPENSE_ALIVE = 5; // da qui il racconto rallenta e alza la tensione
const LAST_DAY = 5; // alla notte del Giorno 5 resta per forza un solo vincitore

// nome mostrato: il nickname dei giocatori, nome e cognome dei tributi automatici
const fullName = (t) => [t.name, t.surname].filter(Boolean).join(' ');

export const DEFAULT_SETTINGS = {
  actionSeconds: 120,
  clashSeconds: 30,
  difficulty: 'normale',
  events: 'medi',
};

// personalizzazione dalla lobby
// difficoltà: quanto fanno male ai giocatori veri scontri, eventi e fame, e quanto recuperano riposando
export const DIFFICULTY = {
  facile: { humanDmg: 0.75, humanHeal: 1.3 },
  normale: { humanDmg: 1, humanHeal: 1 },
  difficile: { humanDmg: 1.25, humanHeal: 0.75 },
};
// quantità di eventi dell'arena: probabilità per fase e eventi a disposizione di ogni eliminato
export const EVENT_LEVELS = {
  bassi: { hazard: 0.5, tokens: 1 },
  medi: { hazard: 1, tokens: 2 },
  alti: { hazard: 1.6, tokens: 3 },
};

const ACTION_LABELS = {
  monolite: { label: 'Corri al Monolite', desc: 'Armi e provviste migliori, ma lì si combatte.' },
  margini: { label: 'Arraffa ai margini', desc: 'Qualcosa di piccolo, poi via. Rischio basso.' },
  fuga: { label: 'Fuggi subito', desc: 'Nessun bottino, nessun rischio. Scegli dove andare.' },
  muovi: { label: 'Spostati', desc: 'Raggiungi una zona vicina.' },
  cerca: { label: 'Cerca risorse', desc: 'Cibo e oggetti. Conta l\'Ingegno.' },
  nascondi: { label: 'Riposa e nasconditi', desc: 'Recuperi salute e chi ti cerca fa più fatica a trovarti.' },
  resta: { label: 'Resta qui', desc: 'Non ti sposti: rimani nella zona in cui sei.' },
  attacca: { label: 'Attacca', desc: 'Assali questa persona. Potrà rispondere o scappare.' },
  alleanza: { label: 'Proponi un\'alleanza', desc: 'Le chiedi di guardarvi le spalle a vicenda.' },
};

export const MAX_ALLIANCE = 4; // persone al massimo in un'alleanza

const CHAT_MAX = 200; // caratteri per messaggio nella chat tra alleati

export class Game {
  constructor({ rng = Math.random, settings = {}, now = () => Date.now() } = {}) {
    this.rng = rng;
    this.now = now;
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    this.reset();
  }

  reset() {
    this.phase = 'lobby'; // lobby | action | clash | narration | ended
    this.step = null; // durante 'action': 'move' (spostamento) poi 'act' (azione)
    this.suspense = false;
    this.hazards = 0; // eventi dell'arena capitati in questa partita (almeno uno è garantito)
    this.revealed = new Set(); // morti già annunciati dal narratore (prima restano segreti)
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
    this.recap = null; // resoconto aperto: chi ha premuto PRONTO
    this.reports = new Map(); // id -> righe dell'ultimo turno che lo riguardano
    this.sponsorQueue = [];
    this.summonQueue = []; // eventi dei caduti da scatenare nel racconto di questo turno
    this.summonChoices = new Map(); // scelte dei caduti nel turno di azione (id -> scelta, null = nessun evento)
    this.deathCounter = 0;
    this.fallenSinceMemorial = [];
    this.winnerId = null;
    this.version = 0;
    this.allyChat = []; // chat tra alleati: { n, from, to: [id], text, sys }
    this.chatSeq = 0;
    this.gifts = []; // oggetti passati tra alleati nel turno in corso (raccontati nella cronaca)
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
  usedNames() { return new Set(this.tributes.map((t) => `${fullName(t)}`)); }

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
      surname: String(surname || '').trim().slice(0, 24),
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
      summons: { ...SUMMON_TOKENS }, // eventi che potrà scatenare da eliminato, in tutta la partita
    };
    if (isHuman) {
      const used = new Set(this.humans().map((h) => h.color));
      t.color = PLAYER_COLORS.find((c) => !used.has(c));
    }
    return t;
  }

  addHuman({ name }) {
    if (this.phase !== 'lobby') throw new Error('La partita è già iniziata.');
    name = String(name || '').trim().replace(/\s+/g, ' ');
    if (!name) throw new Error('Scegli un nickname.');
    if (this.humans().some((h) => h.name.toLowerCase() === name.toLowerCase())) throw new Error('Questo nickname è già preso.');
    if (this.humans().length >= MAX_HUMANS) throw new Error(`Massimo ${MAX_HUMANS} giocatori.`);
    if (this.tributes.length >= TOTAL_TRIBUTES) {
      // fa posto togliendo un tributo automatico
      const bot = [...this.tributes].reverse().find((t) => !t.isHuman);
      if (!bot) throw new Error('Arena piena.');
      this.removeTribute(bot.id);
    }
    const t = this.makeTribute({ name, surname: '', isHuman: true });
    this.tributes.push(t);
    this.touch();
    return t;
  }

  addBot(data = {}) {
    if (this.phase !== 'lobby') throw new Error('La partita è già iniziata.');
    if (this.tributes.length >= TOTAL_TRIBUTES) throw new Error('Arena piena.');
    // nome scelto dal computer (un nickname) oppure nome e cognome casuali
    const name = String(data.name || '').trim().replace(/\s+/g, ' ');
    const n = name ? { name, surname: '' } : this.randomName();
    const t = this.makeTribute({ ...n, isHuman: false });
    if (name) t.custom = true; // inserito a mano: viene ricordato per la partita successiva
    this.tributes.push(t);
    this.touch();
    return t;
  }

  // tributi automatici con il nome inserito dal computer, con il loro settore
  customNames() {
    return this.tributes.filter((t) => t.custom && !t.isHuman).map((t) => ({ name: t.name, sector: t.sector }));
  }

  // toglie dalla lobby tutti i tributi automatici (i giocatori veri restano)
  clearBots() {
    if (this.phase !== 'lobby') throw new Error('La partita è già iniziata.');
    this.tributes = this.tributes.filter((t) => t.isHuman);
    this.touch();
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
    if (DIFFICULTY[s.difficulty]) this.settings.difficulty = s.difficulty;
    if (EVENT_LEVELS[s.events]) this.settings.events = s.events;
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
    const tokens = this.eventLevel().tokens;
    this.tributes.forEach((t) => { t.zone = 'centro'; t.summons = { natura: tokens, ibrido: tokens }; });
    this.beginAction();
  }

  difficulty() { return DIFFICULTY[this.settings.difficulty] || DIFFICULTY.normale; }
  eventLevel() { return EVENT_LEVELS[this.settings.events] || EVENT_LEVELS.medi; }
  hazardChance(base) { return Math.min(0.95, base * this.eventLevel().hazard);
  }

  // ---------- fase decisionale ----------
  beginAction() {
    this.phase = 'action';
    this.choices = new Map();
    this.summonChoices = new Map(); // scelte dei caduti in questo turno
    this.sponsorDecided = new Set(); // caduti che hanno già deciso il regalo di questo turno
    this.gifts = [];
    this.pending = null;
    // annuncio delle zone che si sigilleranno al tramonto
    this.closing = [];
    if (this.time === 'giorno' && this.day >= 2 && !this.finalCall) {
      this.closing = this.closureOrder.filter((z) => !this.closed.has(z)).slice(0, CLOSURES_PER_DAY);
    }
    if (!this.finalCall && (this.aliveCount() <= FINAL_CALL_ALIVE || this.day >= FINAL_CALL_DAY)) {
      this.finalCall = true;
      this.closing = [];
      // tutta l'arena si sigilla: resta aperto solo il cerchio del Monolite
      for (const z of ZONES) if (z.id !== 'centro') this.closed.add(z.id);
      // tutti i superstiti sono subito dentro il cerchio del Monolite, senza eccezioni:
      // le scelte di questo turno (attaccare, nascondersi) riguardano già solo chi è lì.
      // La zona di partenza resta per animare sulla mappa la marcia verso il centro.
      this.finalFrom = {};
      for (const t of this.alive()) { this.finalFrom[t.id] = t.zone; t.zone = 'centro'; }
    }
    // turno di spostamento, poi turno di azione (tranne bagno di sangue e richiamo finale)
    this.step = this.isBloodbath() || this.finalCall ? 'act' : 'move';
    this.timerEnd = this.now() + this.stepSeconds() * 1000;
    this.touch();
    if (!this.voters().length) {
      if (this.step === 'move') this.endMove();
      else this.endAction();
    }
  }

  stepSeconds() {
    return this.step === 'move' ? Math.max(20, Math.round(this.settings.actionSeconds / 2)) : this.settings.actionSeconds;
  }

  // persone nella stessa zona (bersagli per attacco o alleanza)
  peopleNear(t) {
    return this.alive().filter((o) => o.id !== t.id && o.zone === t.zone).map((o) => ({
      id: o.id,
      name: `${fullName(o)}`,
      sector: o.sector,
      isHuman: o.isHuman,
      color: o.color,
      avatar: o.avatarV ? `/avatar/${o.id}?v=${o.avatarV}` : null,
      ally: t.allies.includes(o.id),
      weapon: weaponOf(o)?.label || null,
    }));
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
    if (this.step === 'move') {
      const targets = ADJACENCY[t.zone].filter((z) => !this.closed.has(z)).map((z) => this.zoneTarget(z));
      const list = [opt('resta')];
      if (targets.length) list.push(opt('muovi', { targets }));
      return list;
    }
    const people = this.peopleNear(t);
    const list = this.finalCall ? [opt('nascondi')] : [opt('cerca'), opt('nascondi')];
    if (people.length) list.push(opt('attacca', { people }));
    // alleanza solo se i due gruppi insieme non superano MAX_ALLIANCE persone
    const allyable = people.filter((p) => !p.ally && this.groupOf(t).length + this.groupOf(this.byId(p.id)).length <= MAX_ALLIANCE);
    if (allyable.length && !this.finalCall) list.push(opt('alleanza', { people: allyable }));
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
    if (opt.people) return opt.people.some((p) => p.id === c.target);
    return true;
  }

  submitAction(id, choice) {
    const t = this.byId(id);
    if (this.phase !== 'action' || !t || !t.alive || !t.isHuman) return false;
    if (!this.validChoice(t, choice)) return false;
    this.choices.set(id, { action: choice.action, target: choice.target });
    this.touch();
    this.checkAllChosen();
    return true;
  }

  // ---------- alleanze: chat e passaggio di oggetti (solo nella fase decisionale) ----------
  livingAllies(t) {
    return t.allies.map((a) => this.byId(a)).filter((x) => x && x.alive);
  }

  // l'alleanza di t (t compreso): le alleanze sono gruppi in cui ognuno è alleato di tutti
  groupOf(t) {
    return [t, ...this.livingAllies(t)];
  }

  // unisce i gruppi di a e b; false se insieme supererebbero MAX_ALLIANCE persone
  mergeAlliance(a, b) {
    const group = [...new Set([...this.groupOf(a), ...this.groupOf(b)])];
    if (group.length > MAX_ALLIANCE) return false;
    for (const m of group) m.allies = group.filter((x) => x !== m).map((x) => x.id);
    return group;
  }

  // t esce dalla propria alleanza (tradimento o attacco a un alleato)
  leaveAlliance(t) {
    for (const aid of t.allies) {
      const a = this.byId(aid);
      if (a) a.allies = a.allies.filter((x) => x !== t.id);
    }
    t.allies = [];
  }

  allianceOpen(t) {
    return this.phase === 'action' && t && t.alive && t.isHuman && this.livingAllies(t).length > 0;
  }

  pushChat(from, to, text, sys = false) {
    this.allyChat.push({ n: ++this.chatSeq, from, to: [...new Set(to)], text, sys });
    if (this.allyChat.length > 400) this.allyChat.splice(0, this.allyChat.length - 400);
  }

  sendAllyChat(id, text) {
    const t = this.byId(id);
    if (!this.allianceOpen(t)) throw new Error('La chat tra alleati è aperta solo durante le scelte.');
    const msg = String(text || '').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);
    if (!msg) throw new Error('Messaggio vuoto.');
    const now = this.now();
    if (t.lastChat && now - t.lastChat < 400) throw new Error('Piano, uno alla volta.');
    t.lastChat = now;
    this.pushChat(t.id, [t.id, ...this.livingAllies(t).map((x) => x.id)], msg);
    this.touch();
  }

  // passa subito un oggetto a un alleato nella stessa zona; la cronaca lo racconta a inizio risoluzione
  giveToAlly(id, toId, item) {
    const t = this.byId(id);
    if (!this.allianceOpen(t)) throw new Error('Puoi passare oggetti solo durante le scelte.');
    const to = this.livingAllies(t).find((x) => x.id === toId);
    if (!to) throw new Error('Puoi passare oggetti solo a un alleato vivo.');
    if (to.zone !== t.zone) throw new Error(`${fullName(to)} non è nella tua zona.`);
    if (!t.items.includes(item)) throw new Error('Non hai questo oggetto.');
    if (!this.giveItem(to, item)) {
      throw new Error(WEAPON_BY_ID[item] ? `${fullName(to)} ha già un'arma uguale o migliore.` : `${fullName(to)} ne ha già abbastanza.`);
    }
    t.items.splice(t.items.indexOf(item), 1);
    this.gifts.push({ from: t.id, to: to.id, item });
    this.pushChat(t.id, [t.id, ...this.livingAllies(t).map((x) => x.id)], `${fullName(t)} passa ${this.itemName(item)} a ${fullName(to)}.`, true);
    this.touch();
  }

  // vista dell'alleanza per il telefono
  allianceView(t) {
    if (!t.alive || !t.allies.length) return null;
    const open = this.allianceOpen(t);
    return {
      open,
      allies: this.livingAllies(t).map((x) => ({
        id: x.id,
        name: fullName(x),
        color: x.color,
        isHuman: x.isHuman,
        avatar: this.publicTribute(x).avatar,
        here: x.zone === t.zone,
        zoneName: ZONE_BY_ID[x.zone].name,
        hp: this.shown(x, 'hp'),
        weapon: weaponOf(x)?.label || null,
        items: x.items.map((i) => WEAPON_BY_ID[i]?.label || SUPPLIES[i]?.label || i),
      })),
      myItems: t.items.map((i) => ({ id: i, label: WEAPON_BY_ID[i]?.label || SUPPLIES[i]?.label || i })),
      chat: open ? this.allyChat.filter((m) => m.to.includes(t.id)).slice(-30).map((m) => ({
        n: m.n,
        mine: m.from === t.id,
        sys: m.sys,
        from: (() => { const x = this.byId(m.from); return x ? x.name : '?'; })(),
        color: this.byId(m.from)?.color || null,
        text: m.text,
      })) : [],
      max: CHAT_MAX,
    };
  }

  // caduti che votano nel turno di azione: giocatori veri eliminati con ancora eventi a disposizione
  // (nel richiamo finale i caduti non possono più scatenare eventi)
  deadVoters() {
    return this.humans().filter((t) => this.needsSummon(t) || this.needsSponsor(t));
  }

  // i caduti scatenano eventi fino alla notte del Giorno 3 (anche sul Monolite); dal Giorno 4 più nulla
  summonOpen() { return this.phase === 'action' && this.step === 'act' && !this.isBloodbath() && this.day <= SUMMON_LAST_DAY; }
  needsSummon(t) {
    return this.summonOpen() && t.isHuman && !t.alive && !this.hiddenDeath(t) && (t.summons.natura + t.summons.ibrido) > 0;
  }

  // gli sponsor scelgono il regalo all'inizio del turno (primo passo della fase decisionale),
  // così arriva prima delle azioni di quel turno
  sponsorOpen() {
    return this.phase === 'action' && (this.step === 'move' || this.finalCall) && this.alive().length > 1;
  }
  needsSponsor(t) {
    return this.sponsorOpen() && t.isHuman && !t.alive && !this.hiddenDeath(t) && t.lastGiftDay < this.day;
  }

  // chi deve ancora decidere perché il turno possa chiudersi prima del timer
  voters() {
    return [...this.alive().filter((t) => t.isHuman), ...this.deadVoters()];
  }

  hasDecided(t) {
    if (t.alive) return this.choices.has(t.id);
    return (!this.needsSummon(t) || this.summonChoices.has(t.id)) && (!this.needsSponsor(t) || this.sponsorDecided?.has(t.id));
  }

  checkAllChosen() {
    const v = this.voters();
    if (v.length && v.every((t) => this.hasDecided(t))) {
      if (this.step === 'move') this.endMove();
      else this.endAction();
    }
  }

  // apre il racconto della fase: introduzione, richiamo finale, regali degli sponsor
  startPending() {
    const rng = this.rng;
    const startZones = Object.fromEntries(this.tributes.map((t) => [t.id, (!this.finalAnnounced && this.finalFrom?.[t.id]) || t.zone]));
    const startAlive = this.tributes.filter((t) => t.alive).map((t) => t.id);
    this.pending = { events: [], encounters: [], startZones, startAlive, hunters: new Set(), hiders: new Set(), foundSomeone: new Set() };
    const alive = this.alive();
    this.ev(N.phaseIntro(rng, this.day, this.time, alive.length), { kind: 'phase', important: true });
    if (this.finalCall && !this.finalAnnounced) {
      this.finalAnnounced = true;
      this.ev('Una voce rimbomba nell\'arena: «Tributi, il Monolite vi attende». Le barriere avanzano da ogni lato. È il richiamo finale.', { kind: 'phase', important: true });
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
      const moves = {};
      for (const t of alive) Object.assign(moves, this.moveTo(t, 'centro'));
      this.finalFrom = null;
      this.ev('Gli ultimi tributi si ritrovano faccia a faccia ai piedi del Monolite.', { ids: alive.map((t) => t.id), moves, kind: 'phase', important: true });
    }
    for (const g of this.sponsorQueue) {
      const to = this.byId(g.to);
      if (!to || !to.alive) continue;
      const item = g.gift === 'arma' ? this.randomWeapon() : g.gift;
      if (this.giveItem(to, item)) {
        this.ev(N.line(rng, 'sponsor', to, null, { item: this.itemName(item) }), { ids: [to.id, g.from], kind: 'sponsor', important: true });
      }
    }
    this.sponsorQueue = [];
  }

  // fine del turno di spostamento: tutti si muovono insieme, poi si sceglie cosa fare
  endMove() {
    if (this.phase !== 'action' || this.step !== 'move') return;
    for (const t of this.alive()) {
      if (!this.choices.has(t.id)) this.choices.set(t.id, { ...chooseMove(this, t, this.rng), auto: t.isHuman });
    }
    this.startPending();
    const kind = this.time === 'notte' ? 'moveNight' : 'move';
    for (const t of this.shuffle(this.alive())) {
      const c = this.choices.get(t.id);
      if (c.action !== 'muovi' || !c.target) continue;
      const moves = this.moveTo(t, c.target);
      this.ev(N.line(this.rng, kind, t, null, { zona: ZONE_BY_ID[c.target].name }), { ids: [t.id], moves, kind: t.isHuman ? 'move' : 'minor', important: t.isHuman, group: 'move' });
    }
    this.step = 'act';
    this.choices = new Map();
    this.timerEnd = this.now() + this.stepSeconds() * 1000;
    this.touch();
    if (!this.voters().length) this.endAction();
  }

  endAction() {
    if (this.phase !== 'action') return;
    if (this.step === 'move') { this.endMove(); return; }
    // eventi scelti dai caduti in questo turno: si scalano dalla loro scorta
    this.summonQueue = [];
    for (const [id, s] of this.summonChoices || []) {
      if (!s) continue;
      const from = this.byId(id);
      from.summons[s.kind]--;
      this.summonQueue.push({ from: id, zone: s.zone, key: s.key });
    }
    this.summonChoices = new Map();
    // i tributi automatici condividono le scorte doppie con un alleato ferito o affamato nella stessa zona
    if (!this.isBloodbath() && !this.finalCall) {
      for (const t of this.alive().filter((x) => !x.isHuman)) {
        for (const f of this.livingAllies(t).filter((x) => x.zone === t.zone)) {
          const need = f.hp < 50 ? 'kit' : f.energy < 40 ? 'razioni' : null;
          if (need && t.items.filter((i) => i === need).length >= 2 && !f.items.includes(need) && this.giveItem(f, need)) {
            t.items.splice(t.items.indexOf(need), 1);
            this.gifts.push({ from: t.id, to: f.id, item: need });
          }
        }
      }
    }
    for (const t of this.alive()) {
      if (!this.choices.has(t.id)) {
        this.choices.set(t.id, { ...chooseAction(this, t, this.rng), auto: t.isHuman });
      }
    }
    this.step = null;
    this.resolveFirstHalf();
  }

  // ---------- risoluzione ----------
  ev(text, opts = {}) {
    const e = { text, ids: opts.ids || [], kind: opts.kind || 'minor', deaths: opts.deaths || [], moves: opts.moves || {}, important: !!opts.important };
    if (opts.formed) e.formed = true;
    if (opts.cause) e.cause = opts.cause; // per la kill cam: { type, weapon?, hazard?, killer? }
    if (opts.brutal) e.brutal = opts.brutal;
    if (opts.victim) e.victim = opts.victim;
    if (opts.group) e.group = opts.group; // eventi minori dello stesso tipo: nel racconto diventano una frase sola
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
    if (killer) { killer.kills++; t.killedBy = killer.id; }
    this.fallenSinceMemorial.push(t.id);
  }

  hurt(t, dmg) {
    if (t.isHuman) dmg *= this.difficulty().humanDmg;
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
    if (!this.pending) this.startPending();
    const P = this.pending;
    const alive = this.alive();
    // salute, energia e uccisioni come erano prima della risoluzione: restano visibili finché il narratore non racconta
    this.before = new Map(this.tributes.map((t) => [t.id, { hp: t.hp, energy: t.energy, kills: t.kills }]));

    // azioni iniziali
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
          this.ev(N.line(rng, 'fuga', t, null, { zona: ZONE_BY_ID[c.target].name }), { ids: [t.id], moves, kind: t.isHuman ? 'move' : 'minor', important: t.isHuman, group: 'fuga' });
        }
        continue;
      }
      if (c.action === 'nascondi') P.hiders.add(t.id);
    }

    // alleanze: oggetti passati durante le scelte
    for (const g of this.gifts) {
      const [a, b] = [this.byId(g.from), this.byId(g.to)];
      this.ev(N.line(rng, 'allyGift', a, b, { item: this.itemName(g.item) }), { ids: [a.id, b.id], kind: 'ally', important: a.isHuman || b.isHuman });
    }
    this.gifts = [];
    P.support = []; // alleati che danno man forte in uno scontro: { by, side, foe, used }

    // bagno di sangue: bottino al Monolite e ai margini
    if (bloodbath) {
      for (const t of order) {
        if (t.monolite) {
          const r = this.r();
          const item = r < 0.6 ? this.randomWeapon() : r < 0.75 ? 'kit' : r < 0.9 ? 'razioni' : null;
          if (item && this.giveItem(t, item)) {
            this.ev(N.line(rng, 'monoliteLoot', t, null, { item: this.itemName(item) }), { ids: [t.id], kind: 'loot', important: t.isHuman, group: 'monoliteLoot' });
          } else {
            this.ev(N.line(rng, 'monoliteEmpty', t), { ids: [t.id], kind: 'minor', important: t.isHuman, group: 'monoliteEmpty' });
          }
        }
      }
    }

    // zone sigillate (si chiudono dopo i movimenti)
    if (this.closing.length) {
      for (const z of this.closing) this.closed.add(z);
      this.ev(`Al tramonto le barriere si chiudono su ${N.joinList(this.closing.map((z) => ZONE_BY_ID[z].name))}.`, { kind: 'zone', important: true, zones: [...this.closing] });
      this.pending.events[this.pending.events.length - 1].zones = [...this.closing];
      for (const t of this.alive()) {
        if (this.closed.has(t.zone)) {
          const zname = ZONE_BY_ID[t.zone].name;
          const dead = this.hurt(t, 30 + this.r() * 20);
          if (dead) {
            this.kill(t, 'gas');
            this.ev(N.line(rng, 'zoneSealedDeath', t, null, { zona: zname }), { ids: [t.id], deaths: [t.id], kind: 'death', important: true, cause: { type: 'gas' } });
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
        t.hp = Math.min(100, t.hp + (this.time === 'notte' ? 15 : 10) * (t.isHuman ? this.difficulty().humanHeal : 1));
        this.ev(N.line(rng, this.time === 'notte' ? 'hideNight' : 'hide', t), { ids: [t.id], kind: 'minor', important: false, group: 'hide' });
      }
    }

    // eventi dell'arena: natura impazzita o ibridi liberati dai Registi
    // eventi dell'arena: casuali, ma se entro il Giorno 2 non ne è capitato nessuno ne arriva uno di sicuro
    const forceHazard = this.hazards === 0 && this.day >= 2;
    if (!this.isBloodbath() && !this.finalCall && (forceHazard || this.r() < this.hazardChance(this.day === 1 ? HAZARD_CHANCE.first : HAZARD_CHANCE.later))) this.hazard();
    // nel richiamo finale l'arena si stringe attorno al Monolite
    if (this.finalCall && this.r() < this.hazardChance(HAZARD_CHANCE.final)) this.hazard('centro');
    // eventi scelti dai giocatori eliminati (fino al Giorno 3, anche nel richiamo finale)
    if (!this.isBloodbath()) {
      for (const s of this.summonQueue) {
        const from = this.byId(s.from);
        this.ev(N.line(rng, 'summon', from), { ids: [from.id], kind: 'hazard', important: true });
        this.hazard(s.zone, s.key);
      }
      this.summonQueue = [];
    }

    // incontri: nel bagno di sangue a caso, poi solo chi ha scelto qualcuno
    this.clashes = [];
    if (bloodbath) {
      P.encounters = this.findEncounters();
      for (const [a, b] of P.encounters) {
        const clash = { a: a.id, b: b.id, choices: {}, mode: 'free' };
        if (!a.isHuman) clash.choices[a.id] = chooseClash(this, a, b, rng);
        if (!b.isHuman) clash.choices[b.id] = chooseClash(this, b, a, rng);
        clash.human = a.isHuman || b.isHuman;
        this.clashes.push(clash);
      }
    } else {
      this.targetedEncounters();
    }
    if (this.clashes.some((c) => c.human)) {
      this.phase = 'clash';
      this.timerEnd = this.now() + this.settings.clashSeconds * 1000;
      this.touch();
    } else {
      this.resolveSecondHalf();
    }
  }

  // attacchi e proposte d'alleanza scelti nel turno di azione.
  // Un attacco occupa entrambi; le proposte d'alleanza no: si possono riceverne più d'una
  // (X propone a Y mentre Z propone a X) e ognuna chiede una risposta. Se tutte vengono accettate
  // i gruppi si uniscono, fino a MAX_ALLIANCE persone.
  targetedEncounters() {
    const rng = this.rng;
    const P = this.pending;
    const used = new Set();
    const intents = [];
    for (const t of this.alive()) {
      const c = this.choices.get(t.id);
      if (!c || !['attacca', 'alleanza'].includes(c.action)) continue;
      const b = this.byId(c.target);
      if (!b || !b.alive) continue;
      intents.push({ a: t, b, type: c.action });
    }
    const intentOf = (a, b) => intents.find((i) => i.a === a && i.b === b);
    // prima le scelte reciproche, poi le altre in ordine casuale
    const ordered = this.shuffle(intents).sort((x, y) => (intentOf(y.b, y.a) ? 1 : 0) - (intentOf(x.b, x.a) ? 1 : 0));
    const proposals = new Set();
    for (const { a, b, type } of ordered) {
      if (b.zone !== a.zone) {
        this.ev(N.line(rng, 'targetGone', a, b), { ids: [a.id, b.id], kind: 'minor', important: a.isHuman });
        continue;
      }
      const rev = intentOf(b, a);
      if (type === 'alleanza') {
        const key = [a.id, b.id].sort().join('-');
        if (proposals.has(key)) continue;
        proposals.add(key);
        if (rev && rev.type === 'alleanza') {
          this.clashes.push({ a: a.id, b: b.id, choices: { [a.id]: 'alleanza', [b.id]: 'alleanza' }, mode: 'mutual', human: false });
          continue;
        }
        if (rev) continue; // b attacca a: se ne occupa l'attacco
        const clash = { a: a.id, b: b.id, choices: { [a.id]: 'alleanza' }, mode: 'proposal' };
        if (!b.isHuman) clash.choices[b.id] = chooseClash(this, b, a, rng, 'proposal');
        clash.human = b.isHuman;
        this.clashes.push(clash);
        continue;
      }
      // attacco
      if (used.has(a.id)) continue;
      if (used.has(b.id)) {
        this.ev(N.line(rng, 'targetBusy', a, b), { ids: [a.id, b.id], kind: 'minor', important: a.isHuman || b.isHuman });
        continue;
      }
      used.add(a.id);
      used.add(b.id);
      P.foundSomeone.add(a.id);
      // chi attacca un proprio alleato esce dall'alleanza
      if (a.allies.includes(b.id)) {
        this.leaveAlliance(a);
        this.ev(N.line(rng, 'allyTurn', a, b), { ids: [a.id, b.id], kind: 'fight', important: true });
      }
      if (rev && rev.type === 'attacca') {
        this.clashes.push({ a: a.id, b: b.id, choices: { [a.id]: 'attacca', [b.id]: 'attacca' }, mode: 'mutual', human: false });
        this.supportClashes(a, b, 'assist');
        this.supportClashes(b, a, 'assist');
        continue;
      }
      if (P.hiders.has(b.id) && !this.finalCall) {
        const hide = 0.1 + b.stats.furtivita * 0.07 + ZONE_BY_ID[b.zone].cover * 0.05 + (this.time === 'notte' ? 0.1 : 0);
        if (this.r() < hide) {
          used.delete(b.id);
          this.ev(N.line(rng, 'hideSaved', a, b), { ids: [a.id, b.id], kind: 'minor', important: a.isHuman || b.isHuman });
          continue;
        }
      }
      const clash = { a: a.id, b: b.id, choices: { [a.id]: 'attacca' }, mode: 'attacked' };
      if (!b.isHuman) clash.choices[b.id] = chooseClash(this, b, a, rng, 'attacked');
      clash.human = b.isHuman;
      this.clashes.push(clash);
      this.supportClashes(a, b, 'assist');
      this.supportClashes(b, a, 'defend');
    }
    // richiamo finale: non ci si può più nascondere, chi è rimasto libero si trova faccia a faccia
    if (this.finalCall) {
      const free = this.shuffle(this.alive().filter((t) => !used.has(t.id)));
      for (let i = 0; i + 1 < free.length; i += 2) {
        const [a, b] = [free[i], free[i + 1]];
        const clash = { a: a.id, b: b.id, choices: {}, mode: 'free' };
        if (!a.isHuman) clash.choices[a.id] = chooseClash(this, a, b, rng);
        if (!b.isHuman) clash.choices[b.id] = chooseClash(this, b, a, rng);
        clash.human = a.isHuman || b.isHuman;
        this.clashes.push(clash);
      }
    }
  }

  // gli alleati di `ally` nella sua stessa zona decidono se dargli man forte contro `foe`:
  // mode 'defend' (ally è attaccato: difendi, fuggi, tradisci) o 'assist' (ally attacca: aiuta, fuggi, tradisci)
  supportClashes(ally, foe, mode) {
    if (this.finalCall || this.isBloodbath()) return;
    for (const h of this.livingAllies(ally)) {
      if (h.zone !== ally.zone || h.id === foe.id || foe.allies.includes(h.id)) continue;
      const clash = { a: h.id, b: ally.id, foe: foe.id, mode, support: true, choices: { [ally.id]: '-' } };
      if (!h.isHuman) clash.choices[h.id] = chooseSupport(this, h, ally, foe, this.rng, mode);
      clash.human = h.isHuman;
      this.clashes.push(clash);
    }
  }

  // applica le scelte degli alleati prima degli scontri: chi fugge si allontana, chi tradisce
  // esce dall'alleanza e si schiera con l'avversario, gli altri combattono a fianco dell'alleato
  applySupport(c) {
    const rng = this.rng;
    const [h, ally, foe] = [this.byId(c.a), this.byId(c.b), this.byId(c.foe)];
    if (!h.alive || !ally.alive || !foe.alive) return;
    const choice = c.choices[h.id];
    const imp = h.isHuman || ally.isHuman || foe.isHuman;
    const vars = { C: `[[${foe.id}]]` };
    if (choice === 'fuggi') {
      const z = this.safeExitFrom(h.zone);
      const moves = this.moveTo(h, z);
      this.ev(N.line(rng, c.mode === 'defend' ? 'supportFleeDefend' : 'supportFleeAssist', h, ally, vars), { ids: [h.id, ally.id, foe.id], moves, kind: 'ally', important: imp });
    } else if (choice === 'tradisci') {
      this.leaveAlliance(h);
      this.ev(N.line(rng, 'supportBetray', h, ally, vars), { ids: [h.id, ally.id, foe.id], kind: 'ally', important: true });
      this.pending.support.push({ by: h.id, side: foe.id, foe: ally.id, traitor: true });
    } else {
      this.pending.support.push({ by: h.id, side: ally.id, foe: foe.id, mode: c.mode });
    }
  }

  forage(t) {
    const rng = this.rng;
    const z = ZONE_BY_ID[t.zone];
    const chance = 0.3 + t.stats.ingegno * 0.08 + z.food * 0.08 - (this.time === 'notte' ? 0.1 : 0);
    if (this.r() > chance) {
      this.ev(N.line(rng, 'forageNothing', t), { ids: [t.id], kind: 'minor', group: 'forageNothing' });
      return;
    }
    if (this.r() < 0.55) {
      t.energy = Math.min(100, t.energy + 35);
      this.ev(N.line(rng, 'forageFood', t), { ids: [t.id], kind: 'minor', important: t.isHuman, group: 'forageFood' });
      return;
    }
    const item = !weaponOf(t) && this.r() < 0.45 ? this.randomWeapon(true) : this.r() < 0.5 ? 'kit' : 'razioni';
    if (this.giveItem(t, item)) {
      this.ev(N.line(rng, 'forageItem', t, null, { item: this.itemName(item) }), { ids: [t.id], kind: 'loot', important: t.isHuman, group: 'forageItem' });
    } else {
      t.energy = Math.min(100, t.energy + 25);
      this.ev(N.line(rng, 'forageFood', t), { ids: [t.id], kind: 'minor', group: 'forageFood' });
    }
  }

  // evento dell'arena: casuale, oppure con zona e tipo scelti da un giocatore eliminato
  hazard(forcedZone = null, forcedKey = null) {
    const rng = this.rng;
    const occupied = [...new Set(this.alive().map((t) => t.zone))].filter((z) => z !== 'centro');
    if (!forcedZone && !occupied.length) return;
    const zone = forcedZone || this.pickOne(occupied);
    const key = forcedKey || this.pickOne(N.HAZARD_KEYS);
    const zname = ZONE_BY_ID[zone].name;
    const ibrido = N.HAZARDS[key]?.kind === 'ibrido'; // gli ibridi colpiscono più duro
    this.hazards++;
    this.ev(N.hazardLine(rng, key, 'intro', null, { zona: zname }), { kind: 'hazard', important: true, zones: [zone] });
    this.pending.events[this.pending.events.length - 1].zones = [zone];
    const caught = this.alive().filter((x) => x.zone === zone);
    if (!caught.length) this.ev(N.line(rng, 'hazardEmpty', null, null, { zona: zname }), { kind: 'hazard', zones: [zone] });
    for (const t of caught) {
      const escape = 0.1 + t.stats.agilita * 0.08 + t.stats.ingegno * 0.03 + (this.pending.hiders.has(t.id) ? t.stats.furtivita * 0.03 : 0);
      // chi non scappa può morire sul colpo (gli ibridi sono più letali), altrimenti subisce ferite gravi
      const lethal = (ibrido ? 0.4 : 0.3) * (t.isHuman ? this.difficulty().humanDmg : 1);
      if (this.r() < escape) {
        this.ev(N.hazardLine(rng, key, 'escape', t), { ids: [t.id], kind: 'hazard', important: t.isHuman });
      } else if (this.r() < lethal || this.hurt(t, (ibrido ? 35 : 25) + this.r() * 25)) {
        this.kill(t, key);
        this.ev(N.hazardLine(rng, key, 'death', t), { ids: [t.id], deaths: [t.id], kind: 'death', important: true, cause: { type: 'evento', hazard: key } });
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
            this.ev(N.line(this.rng, 'sneakPast', x, y), { ids: [x.id, y.id], kind: 'minor', important: x.isHuman || y.isHuman, group: 'sneakPast' });
          }
        }
      }
    }
    return result;
  }

  submitClash(id, choice) {
    if (this.phase !== 'clash') return false;
    const clash = this.clashes.find((c) => (c.a === id || c.b === id) && !c.choices[id]);
    if (!clash || !this.clashOptions(clash).includes(choice)) return false;
    clash.choices[id] = choice;
    this.touch();
    if (this.clashes.every((c) => c.choices[c.a] && c.choices[c.b])) this.resolveSecondHalf();
    return true;
  }

  // risposte possibili: a chi è attaccato rispondi/scappa, a chi riceve una proposta accetta/rifiuta/tradisci
  clashOptions(clash) {
    if (clash.mode === 'defend') return ['difendi', 'fuggi', 'tradisci'];
    if (clash.mode === 'assist') return ['aiuta', 'fuggi', 'tradisci'];
    if (clash.mode === 'attacked') return ['attacca', 'fuggi'];
    if (clash.mode === 'proposal') return ['alleanza', 'fuggi', 'attacca'];
    return ['attacca', 'fuggi', 'alleanza'];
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
      if (c.support) {
        if (!c.choices[c.a]) c.choices[c.a] = chooseSupport(this, this.byId(c.a), this.byId(c.b), this.byId(c.foe), rng, c.mode);
        continue;
      }
      for (const [me, other] of [[c.a, c.b], [c.b, c.a]]) {
        if (!c.choices[me]) c.choices[me] = chooseClash(this, this.byId(me), this.byId(other), rng, c.mode);
      }
    }
    P.support = P.support || [];
    for (const c of this.clashes) if (c.support) this.applySupport(c);
    for (const c of this.clashes) {
      if (c.support) continue;
      const a = this.byId(c.a);
      const b = this.byId(c.b);
      if (!a.alive || !b.alive) continue;
      this.resolveEncounter(a, b, c.choices[a.id], c.choices[b.id]);
    }
    // alleati pronti a combattere quando lo scontro non c'è stato (l'altro è fuggito, si è nascosto…)
    for (const s of P.support) {
      if (s.used || s.traitor) continue;
      const [h, x] = [this.byId(s.by), this.byId(s.side)];
      if (h.alive && x.alive) this.ev(N.line(rng, s.mode === 'defend' ? 'protectIdle' : 'helpIdle', h, x), { ids: [h.id, x.id], kind: 'minor', important: h.isHuman || x.isHuman, group: s.mode === 'defend' ? 'protectIdle' : 'helpIdle' });
    }
    P.support = [];

    // fine del bagno di sangue: chi è al Monolite ai margini si disperde
    if (this.isBloodbath()) {
      for (const t of this.alive()) {
        if (t.margini) {
          const z = this.pickOne(ADJACENCY.centro);
          const moves = this.moveTo(t, z);
          const item = this.r() < 0.5 ? 'razioni' : this.r() < 0.5 ? this.randomWeapon(true) : null;
          if (item && this.giveItem(t, item)) {
            this.ev(N.line(rng, 'margini', t, null, { item: this.itemName(item), zona: ZONE_BY_ID[z].name }), { ids: [t.id], moves, kind: t.isHuman ? 'loot' : 'minor', important: t.isHuman, group: 'margini' });
          } else {
            this.ev(N.line(rng, 'marginiEmpty', t, null, { zona: ZONE_BY_ID[z].name }), { ids: [t.id], moves, kind: 'minor', important: t.isHuman, group: 'margini' });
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
        this.ev(N.line(rng, 'ration', t, null, { item: SUPPLIES.razioni.name }), { ids: [t.id], kind: 'minor', group: 'ration' });
      }
      if (t.hp < 50 && t.items.includes('kit')) {
        t.items.splice(t.items.indexOf('kit'), 1);
        t.hp = Math.min(100, t.hp + 40);
        this.ev(N.line(rng, 'medkit', t, null, { item: SUPPLIES.kit.name }), { ids: [t.id], kind: 'minor', important: t.isHuman, group: 'medkit' });
      }
      if (t.energy <= 0 && !this.finalCall) {
        if (this.hurt(t, 15)) {
          this.kill(t, 'fame');
          this.ev(N.line(rng, 'hungerDeath', t), { ids: [t.id], deaths: [t.id], kind: 'death', important: true, cause: { type: 'fame' } });
        } else {
          this.ev(N.line(rng, 'hungerHurt', t), { ids: [t.id], kind: 'minor', important: t.isHuman, group: 'hungerHurt' });
        }
      }
    }

    // ultima notte: il Monolite pretende un solo vincitore, si combatte finché ne resta uno
    if (this.day >= LAST_DAY && this.time === 'notte' && this.aliveCount() > 1) {
      this.ev(N.line(rng, 'lastNight'), { kind: 'hazard', important: true, zones: ['centro'] });
      let guard = 0;
      while (this.aliveCount() > 1 && guard++ < 300) {
        const [a, b] = this.shuffle(this.alive()).sort((x, y) => x.hp - y.hp).slice(0, 2);
        this.fight(a, b, {});
      }
    }

    // l'uccisione più brutale della fase, raccontata per intero
    const brutalest = P.events.filter((e) => e.brutal && e.cause?.killer).sort((x, y) => y.brutal - x.brutal)[0];
    if (brutalest) {
      const k = this.byId(brutalest.cause.killer);
      const v = this.byId(brutalest.deaths[0]);
      const e = this.ev(`L'uccisione più feroce: [[${k.id}]] su [[${v.id}]].`, { ids: [k.id, v.id], kind: 'brutal', important: true, victim: v.id });
      const weapon = brutalest.cause.weapon || 'mani';
      e.cam = { killer: k.id, victim: v.id, weapon, zone: v.zone, scene: this.pickCamScene(weapon, v.zone) }; // lo schermo la mostra come un breve filmato
    }

    // suspense: la prima volta che restano 5 tributi o meno
    const left = this.aliveCount();
    if (!this.suspense && left <= SUSPENSE_ALIVE && left > 1) {
      this.suspense = true;
      this.ev(N.suspenseLine(rng, left), { ids: this.alive().map((t) => t.id), kind: 'suspense', important: true });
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
      case 'alleanza+alleanza': {
        if (a.allies.includes(b.id)) break; // già nella stessa alleanza (gruppi uniti da un'altra proposta)
        const before = [this.groupOf(a).length, this.groupOf(b).length];
        const group = this.mergeAlliance(a, b);
        if (!group) {
          this.ev(N.line(rng, 'allyFull', a, b), { ids, kind: 'minor', important: imp });
          break;
        }
        if (group.length <= 2) {
          this.ev(N.line(rng, 'allyFormed', a, b), { ids, kind: 'ally', important: true, formed: true });
        } else {
          // un gruppo si allarga: chi entra raggiunge l'alleanza dell'altro
          const [newbie, host] = before[0] <= before[1] ? [a, b] : [b, a];
          this.ev(N.line(rng, 'allyJoined', newbie, host, { L: N.joinList(group.map((m) => `[[${m.id}]]`)) }), { ids: group.map((m) => m.id), kind: 'ally', important: true, formed: true });
        }
        break;
      }
      default:
        break;
    }
  }

  combatPower(t, foe) {
    const w = weaponOf(t);
    return t.stats.forza * 2 + t.stats.agilita + (w ? w.power : 0) + t.hp / 25 + this.r() * 6;
  }

  weaponPhrase(w) {
    if (!w) return '';
    if (w.id === 'arco') return ' scoccando una freccia dopo l\'altra';
    if (w.id === 'fionda') return ' con la fionda';
    return ` brandendo ${w.name}`;
  }

  // alleati (o traditori) che combattono a fianco di `who` contro `foe` in questo scontro
  backupFor(who, foe) {
    const rng = this.rng;
    let bonus = 0;
    for (const s of this.pending?.support || []) {
      if (s.used || s.side !== who.id || s.foe !== foe.id) continue;
      const h = this.byId(s.by);
      if (!h.alive || h.zone !== who.zone) continue;
      s.used = true;
      bonus += 3;
      if (!s.traitor) {
        this.ev(N.line(rng, s.mode === 'defend' ? 'protect' : 'help', h, who, { C: `[[${foe.id}]]` }), { ids: [h.id, who.id, foe.id], kind: 'ally', important: h.isHuman || who.isHuman || foe.isHuman });
      }
    }
    return Math.min(9, bonus);
  }

  fight(att, def, { defPenalty = 0, attNoDamage = false } = {}) {
    const rng = this.rng;
    const pa = this.combatPower(att, def) + this.backupFor(att, def);
    const pb = this.combatPower(def, att) - defPenalty + this.backupFor(def, att);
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
    const hpBefore = l.hp;
    if (this.hurt(l, dmg)) {
      this.kill(l, 'scontro', w);
      const brutal = Math.round(dmg - hpBefore + diff * 5);
      this.ev(N.killLine(rng, weapon ? weapon.id : 'mani', w, l, conArma), { ids: [w.id, l.id], deaths: [l.id], kind: 'death', important: true, cause: { type: 'arma', weapon: weapon ? weapon.id : 'mani', killer: w.id }, brutal });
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
      this.ev(`Contro ogni previsione, [[${last.id}]] respira ancora. I medici dell'arena confermano il battito.`, { ids: [last.id], kind: 'phase', important: true });
    }
    const w = this.byId(this.winnerId);
    this.ev(`[[${w.id}]] del Settore ${w.sector} è l'ultimo tributo in piedi. I Giochi sono finiti.`, { ids: [w.id], kind: 'winner', important: true });
  }

  // il racconto resta breve: gli eventi minori dello stesso tipo (spostamenti, riposi, ricerche…)
  // diventano una sola frase; scontri, morti ed eventi dell'arena restano uno per uno
  compactEvents(events) {
    const out = [];
    const index = []; // posizione nel racconto di ogni evento originale
    const groups = new Map();
    events.forEach((e, i) => {
      if (!e.group) { index[i] = out.push(e) - 1; return; }
      let g = groups.get(e.group);
      if (!g) { g = { at: out.push(null) - 1, list: [] }; groups.set(e.group, g); }
      g.list.push(e);
      index[i] = g.at;
    });
    for (const [key, g] of groups) {
      if (g.list.length === 1) { out[g.at] = g.list[0]; continue; }
      const ids = [...new Set(g.list.flatMap((e) => e.ids))];
      const moves = Object.assign({}, ...g.list.map((e) => e.moves));
      const people = ids.map((id) => this.byId(id));
      out[g.at] = {
        text: N.groupLine(this.rng, key, people, this.time), ids, kind: g.list.some((e) => e.kind === 'move') ? 'move' : 'minor',
        deaths: [], moves, important: false, grouped: true,
      };
    }
    return { events: out, index };
  }

  startNarration() {
    const P = this.pending;
    const { events, index } = this.compactEvents(P.events);
    // resoconto personale per i telefoni: le frasi originali, una per evento
    this.reports = new Map();
    P.events.forEach((e, i) => {
      for (const id of e.ids) {
        if (!this.reports.has(id)) this.reports.set(id, []);
        this.reports.get(id).push({ i: index[i], text: e.text });
      }
    });
    P.events = events;
    this.narrIndex = -1; // fin dove è arrivato il narratore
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

  // lo schermo principale segnala l'evento che sta raccontando: i morti fin lì diventano noti ai telefoni
  narrationProgress(id, index) {
    if (this.phase !== 'narration' || !this.narration || id !== this.narration.id) return;
    const i = Math.min(Number(index) | 0, this.narration.events.length - 1);
    if (i <= this.narrIndex) return;
    for (let k = this.narrIndex + 1; k <= i; k++) for (const d of this.narration.events[k].deaths || []) this.revealed.add(d);
    this.narrIndex = i;
    this.touch();
  }

  // durante scontri e racconto si mostrano i valori di prima della risoluzione,
  // così una barra della vita a zero non anticipa una morte; chi è già stato annunciato mostra i valori veri
  shown(t, key) {
    const b = this.before?.get(t.id);
    if (!b || (this.phase !== 'clash' && this.phase !== 'narration') || this.revealed.has(t.id)) return t[key];
    return b[key];
  }

  // morte avvenuta ma non ancora raccontata: per tutti è ancora in vita
  hiddenDeath(t) {
    return !t.alive && !this.revealed.has(t.id) && (this.phase === 'clash' || this.phase === 'narration');
  }

  // resoconto di fine fase sullo schermo principale: si va avanti quando tutti i giocatori
  // collegati (vivi o eliminati) premono PRONTO sul telefono
  openRecap(id) {
    if (this.phase !== 'narration' || !this.narration || this.narration.id !== id) return;
    if (this.recap?.id === id) return;
    for (const t of this.tributes) if (!t.alive) this.revealed.add(t.id); // il racconto è finito: ogni morte è nota
    this.narrIndex = this.narration.events.length - 1;
    this.recap = { id, ready: new Set() };
    this.touch();
  }

  recapReady(pid) {
    const t = this.byId(pid);
    if (!this.recap || this.phase !== 'narration' || !t?.isHuman) return false;
    this.recap.ready.add(pid);
    this.touch();
    return true;
  }

  recapStatus() {
    if (!this.recap || this.phase !== 'narration') return null;
    const needed = this.humans().filter((t) => t.connected !== false);
    const ready = needed.filter((t) => this.recap.ready.has(t.id));
    return {
      id: this.recap.id,
      ready: ready.map((t) => t.id),
      waiting: needed.filter((t) => !this.recap.ready.has(t.id)).map((t) => t.id),
      done: needed.length > 0 && ready.length === needed.length,
    };
  }

  narrationDone() {
    if (this.phase !== 'narration') return;
    this.recap = null;
    for (const t of this.tributes) if (!t.alive) this.revealed.add(t.id);
    this.narrIndex = Infinity;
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

  // pulsante "vai alla fine": il resto della partita si decide subito con le scelte automatiche
  endNow() {
    if (this.phase === 'lobby' || this.phase === 'ended') return false;
    for (let guard = 0; this.phase !== 'ended' && guard < 500; guard++) {
      if (this.phase === 'action') this.endAction();
      else if (this.phase === 'clash') this.endClash();
      else if (this.phase === 'narration') this.narrationDone();
    }
    this.touch();
    return this.phase === 'ended';
  }

  // chiamato periodicamente dal server
  tick() {
    if (!this.timerEnd || this.now() < this.timerEnd) return;
    if (this.phase === 'action') this.endAction();
    else if (this.phase === 'clash') this.endClash();
    else if (this.phase === 'narration') this.narrationDone();
  }

  // scena del filmato: non per forza l'arma che si aveva in mano (si può finire a pugni o con
  // una spinta nel burrone), e mai la stessa due volte di fila
  pickCamScene(weapon, zone) {
    const cliff = ['picchi', 'canyon', 'ghiaccio'].includes(ZONE_BY_ID[zone]?.biome);
    const opts = [];
    if (weapon !== 'mani') opts.push([weapon, 3]);
    opts.push(['mani', weapon === 'mani' ? 3 : 1.2]);
    opts.push(['dirupo', cliff ? 3 : 0.8]);
    for (const o of opts) if (o[0] === this.lastCamScene) o[1] *= 0.15;
    let r = this.r() * opts.reduce((a, o) => a + o[1], 0);
    const pick = opts.find((o) => (r -= o[1]) < 0)?.[0] || opts[0][0];
    this.lastCamScene = pick;
    return pick;
  }

  // ---------- sponsor (tributi eliminati) ----------
  sponsor(fromId, toId, gift) {
    const from = this.byId(fromId);
    const to = this.byId(toId);
    if (!from || from.alive || !from.isHuman || !to || !to.alive) return false;
    if (!['kit', 'razioni', 'arma'].includes(gift)) return false;
    if (!this.needsSponsor(from)) return false;
    from.lastGiftDay = this.day;
    this.sponsorQueue.push({ from: fromId, to: toId, gift });
    this.sponsorDecided.add(fromId);
    this.touch();
    this.checkAllChosen();
    return true;
  }

  // lo sponsor rinuncia al regalo in questo turno (potrà mandarlo all'inizio del prossimo)
  sponsorSkip(fromId) {
    const from = this.byId(fromId);
    if (!from || !this.needsSponsor(from) || this.sponsorDecided.has(fromId)) return false;
    this.sponsorDecided.add(fromId);
    this.touch();
    this.checkAllChosen();
    return true;
  }

  // un giocatore eliminato sceglie, nello stesso turno di azione dei vivi, un evento da scatenare (o nessuno).
  // Ha in tutto 2 eventi naturali e 2 ibridi, e ne usa al massimo uno per turno.
  summon(fromId, zone, key) {
    const from = this.byId(fromId);
    if (!from || !this.needsSummon(from) || this.summonChoices.has(fromId)) return false;
    if (!key) { this.summonChoices.set(fromId, null); this.touch(); this.checkAllChosen(); return true; }
    const kind = N.HAZARDS[key]?.kind;
    if (!kind || !from.summons[kind] || !ZONE_BY_ID[zone] || this.closed.has(zone)) return false;
    this.summonChoices.set(fromId, { zone, key, kind });
    this.touch();
    this.checkAllChosen();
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
      hp: this.shown(t, 'hp'),
      energy: this.shown(t, 'energy'),
      zone: t.zone,
      alive: t.alive || this.hiddenDeath(t),
      kills: this.shown(t, 'kills'),
      allies: t.allies,
      weapon: w ? w.label : null,
      items: t.items.map((i) => WEAPON_BY_ID[i]?.label || SUPPLIES[i]?.label || i),
      connected: t.connected,
      avatar: t.avatarV ? `/avatar/${t.id}?v=${t.avatarV}` : null,
      diedAt: t.diedAt,
      deathOrder: t.deathOrder,
      cause: t.cause,
      hasChosen: this.phase === 'action' && this.hasDecided(t),
      voting: this.phase === 'action' && !t.alive && this.deadVoters().includes(t),
    };
  }

  publicState() {
    return {
      phase: this.phase,
      step: this.step,
      day: this.day,
      time: this.time,
      timerEnd: this.timerEnd,
      serverNow: this.now(),
      settings: this.settings,
      tributes: this.tributes.map((t) => this.publicTribute(t)),
      closed: [...this.closed],
      closing: this.closing,
      finalCall: this.finalCall,
      recap: this.recapStatus(),
      bloodbath: this.isBloodbath(),
      clashes: this.clashes.map((c) => ({ a: c.a, b: c.support ? c.foe : c.b, ally: c.support ? c.b : null, mode: c.mode, human: c.human, done: !!(c.choices[c.a] && c.choices[c.b]) })),
      narration: this.phase === 'narration' ? this.narration : null,
      winnerId: this.winnerId,
      version: this.version,
    };
  }

  playerView(id) {
    const t = this.byId(id);
    if (!t) return null;
    // prima le decisioni ancora da prendere (si possono avere più proposte o più alleati da aiutare), poi l'ultima presa
    const mine = this.phase === 'clash' ? this.clashes.filter((c) => c.a === id || (c.b === id && !c.support)) : [];
    const clash = mine.find((c) => !c.choices[id]) || mine[mine.length - 1] || null;
    let clashView = null;
    if (clash) {
      const opp = this.byId(clash.support ? clash.foe : clash.a === id ? clash.b : clash.a);
      const ally = clash.support ? this.byId(clash.b) : null;
      clashView = {
        left: mine.filter((c) => !c.choices[id]).length, // decisioni ancora da prendere
        ally: ally ? { name: fullName(ally), color: ally.isHuman ? ally.color : null, avatar: this.publicTribute(ally).avatar } : null,
        mode: clash.mode,
        attacker: clash.a !== id,
        options: this.clashOptions(clash),
        opponent: { avatar: this.publicTribute(opp).avatar, name: opp.name, surname: opp.surname, sector: opp.sector, isHuman: opp.isHuman, color: opp.color, weapon: weaponOf(opp)?.label || null, hp: this.shown(opp, 'hp') },
        chosen: clash.choices[id] || null,
      };
    }
    const choice = this.choices.get(id);
    const hidden = this.hiddenDeath(t);
    const seen = this.phase === 'narration' ? this.narrIndex : Infinity;
    const choiceView = this.phase === 'action' && choice ? {
      action: choice.action,
      label: ACTION_LABELS[choice.action]?.label,
      target: choice.target ? (ZONE_BY_ID[choice.target]?.name || (() => { const x = this.byId(choice.target); return x ? `${fullName(x)}` : null; })()) : null,
    } : null;
    return {
      phase: this.phase,
      step: this.step,
      day: this.day,
      time: this.time,
      timerEnd: this.timerEnd,
      serverNow: this.now(),
      bloodbath: this.isBloodbath(),
      finalCall: this.finalCall,
      me: {
        ...this.publicTribute(t),
        stats: t.stats,
        alive: t.alive || hidden,
        zoneName: ZONE_BY_ID[t.zone].name,
        zoneClosing: this.closing.includes(t.zone),
        allyNames: t.allies.map((a) => { const x = this.byId(a); return `${fullName(x)}`; }),
      },
      options: this.phase === 'action' && !this.choices.has(id) ? this.optionsFor(t) : [],
      chosen: choiceView,
      // mappa del telefono: zone chiuse e in chiusura, chi è nella tua zona (solo nel turno di azione)
      map: { closed: [...this.closed], closing: this.closing },
      near: this.phase === 'action' && this.step === 'act' && t.alive ? this.peopleNear(t) : [],
      alliance: this.allianceView(t),
      clash: clashView,
      waitingClash: this.phase === 'clash' && !clash,
      report: (this.reports.get(id) || []).filter((r) => r.i <= seen).map((r) => this.resolveNames(r.text)),
      sponsor: !t.alive && !hidden && this.phase !== 'ended'
        ? { canGift: t.lastGiftDay < this.day, open: this.needsSponsor(t) && !this.sponsorDecided?.has(t.id), skipped: this.sponsorOpen() && !!this.sponsorDecided?.has(t.id) && t.lastGiftDay < this.day, targets: this.alive().map((x) => ({ avatar: this.publicTribute(x).avatar, id: x.id, name: `${fullName(x)}`, sector: x.sector, hp: this.shown(x, 'hp'), color: x.color })) }
        : null,
      summon: !t.alive && !hidden && this.phase !== 'ended'
        ? {
          open: this.needsSummon(t) && !this.summonChoices.has(t.id),
          finalCall: this.finalCall,
          over: this.day > SUMMON_LAST_DAY, // dal Giorno 4 i caduti non scatenano più eventi
          chosen: this.summonChoices?.has(t.id) ? (() => { const s = this.summonChoices.get(t.id); return s ? { title: N.HAZARDS[s.key].title, zone: ZONE_BY_ID[s.zone].name } : { none: true }; })() : null,
          total: this.eventLevel().tokens, // eventi per tipo concessi a ogni eliminato
          left: (() => { const l = { ...t.summons }; const s = this.summonChoices?.get(t.id); if (s) l[s.kind]--; return l; })(), // già scalato l'evento scelto in questo turno
          events: N.HAZARD_KEYS.map((k) => ({ key: k, title: N.HAZARDS[k].title, kind: N.HAZARDS[k].kind })),
        }
        : null,
      recap: this.recap && this.phase === 'narration' ? (() => { // a resoconto aperto ogni morte è già nota
        const st = this.recapStatus();
        return { ready: this.recap.ready.has(id), alive: this.alive().length, fallen: this.narration.events.reduce((n, e) => n + (e.deaths?.length || 0), 0), readyN: st.ready.length, total: st.ready.length + st.waiting.length };
      })() : null,
      winner: this.winnerId ? (() => { const w = this.byId(this.winnerId); return { id: w.id, name: `${fullName(w)}`, sector: w.sector }; })() : null,
      placement: !t.alive && !hidden && t.deathOrder ? TOTAL_TRIBUTES - t.deathOrder + 1 : null,
      killedBy: !t.alive && !hidden ? this.killerOf(t) : null,
    };
  }

  killerOf(t) {
    const k = t.killedBy && this.byId(t.killedBy);
    return k ? `${fullName(k)}` : null;
  }

  resolveNames(s) {
    return s.replace(/\[\[(\w+)\]\]/g, (_, id) => {
      const t = this.byId(id);
      return t ? `${fullName(t)}` : '???';
    });
  }
}
