// Voce narrante: legge la cronaca ad alta voce.
// Se il server genera una voce (Piper offline con "npm run voce", oppure Fish Audio con la chiave nel .env)
// usa quella, molto più naturale; altrimenti, o se non risponde, usa la sintesi vocale del browser (Web Speech API)
// con le voci italiane installate nel sistema (su Mac "Alice", "Federica", "Luca"; in Chrome "Google italiano").

// voci preferite, dalla migliore: le versioni "Premium"/"Enhanced" del Mac suonano molto più naturali
import { fullName } from '/shared/common.js';

const PREFERRED = [/premium/i, /enhanced|migliorat/i, /google/i, /federica/i, /alice/i, /luca/i, /paola/i, /elsa|isabella|diego|cosimo/i];

export class Narrator {
  constructor() {
    this.supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
    this.enabled = true;
    this.voice = null;
    this.current = null; // l'enunciato in corso (tenuto in memoria: Chrome lo interrompe se viene raccolto)
    this.onSpeaking = () => {};
    this.fish = false; // voce generata dal server disponibile (Piper o Fish Audio)
    this.serverLabel = '';
    this.fishErrors = 0;
    this.clips = new Map(); // testo -> Promise<url audio> (frasi preparate in anticipo)
    this.onChange = () => {};
    try { if (localStorage.getItem('arena-voice') === 'off') this.enabled = false; } catch { /* niente */ }
    fetch('/api/tts/status').then((r) => r.json()).then((s) => { this.fish = !!s.engine; this.serverLabel = s.label || ''; this.pickVoice(); this.onChange(); }).catch(() => {});
    if (!this.supported) return;
    this.pickVoice();
    speechSynthesis.addEventListener?.('voiceschanged', () => this.pickVoice());
  }

  voices() {
    if (!this.supported) return [];
    return speechSynthesis.getVoices().filter((v) => /^it/i.test(v.lang));
  }

  // true se si usa Fish Audio (a meno che non sia stata scelta a mano una voce del browser)
  get useFish() { return this.fish && this.fishErrors < 3 && this.savedName() !== 'browser' && !this.voices().some((v) => v.name === this.savedName()); }

  savedName() {
    try { return localStorage.getItem('arena-voice-name'); } catch { return null; }
  }

  pickVoice() {
    const list = this.voices();
    const saved = this.savedName();
    this.voice = list.find((v) => v.name === saved) || null;
    if (!this.voice) {
      for (const re of PREFERRED) {
        this.voice = list.find((v) => re.test(v.name));
        if (this.voice) break;
      }
    }
    if (!this.voice) this.voice = list.find((v) => v.localService) || list[0] || null;
  }

  setVoice(name) {
    try { localStorage.setItem('arena-voice-name', name); } catch { /* niente */ }
    this.pickVoice();
  }

  setEnabled(on) {
    this.enabled = on;
    try { localStorage.setItem('arena-voice', on ? 'on' : 'off'); } catch { /* niente */ }
    if (!on) this.stop();
  }

  get active() { return this.enabled && (this.supported || this.useFish); }

  // chiede al server l'audio di una frase (con cache): così la frase dopo è già pronta
  clip(text, rate = 1) {
    const k = `${rate}|${text}`;
    if (!this.clips.has(k)) {
      const p = fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, speed: rate }) })
        .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); })
        .then((b) => URL.createObjectURL(b));
      p.catch(() => this.clips.delete(k));
      this.clips.set(k, p);
      while (this.clips.size > 40) {
        const [old, op] = this.clips.entries().next().value;
        this.clips.delete(old);
        op.then((u) => setTimeout(() => URL.revokeObjectURL(u), 60000)).catch(() => {});
      }
    }
    return this.clips.get(k);
  }

  prefetch(text, opts = {}) {
    if (this.active && this.useFish && text) this.clip(text, opts.rate || 1).catch(() => {});
  }

  // legge con Fish Audio; se qualcosa va storto ripiega sulla voce del browser
  async sayFish(text, opts, token) {
    let url;
    try {
      url = await this.clip(text, opts.rate || 1);
      this.fishErrors = 0;
    } catch {
      this.fishErrors++;
      if (token !== this.token) return true;
      return this.sayBrowser(text, opts);
    }
    if (token !== this.token) return true;
    return new Promise((resolve) => {
      const a = new Audio(url);
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        if (this.current === a) { this.current = null; this.onSpeaking(false); }
        resolve(true);
      };
      a.onended = finish;
      a.onerror = finish;
      a.finish = () => { a.pause(); finish(); };
      this.current = a;
      this.onSpeaking(true);
      a.play().catch(finish);
    });
  }

  // legge un testo; la promessa si risolve a fine lettura (o subito se la voce è spenta)
  say(text, opts = {}) {
    if (!this.active || !text) return Promise.resolve(false);
    this.stop();
    const token = (this.token = (this.token || 0) + 1);
    if (this.useFish) return this.sayFish(text, opts, token);
    return this.sayBrowser(text, opts);
  }

  sayBrowser(text, { rate = 1, pitch = 0.92 } = {}) {
    if (!this.supported) return Promise.resolve(false);
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = this.voice?.lang || 'it-IT';
      if (this.voice) u.voice = this.voice;
      u.rate = rate;
      u.pitch = pitch;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(guard);
        if (this.current === u) { this.current = null; this.onSpeaking(false); }
        resolve(true);
      };
      // rete di sicurezza: alcuni browser non inviano mai "end"
      const guard = setTimeout(finish, 2500 + text.length * 110 / rate);
      u.onend = finish;
      u.onerror = finish;
      this.current = u;
      this.current.finish = finish;
      this.onSpeaking(true);
      speechSynthesis.speak(u);
    });
  }

  stop() {
    this.token = (this.token || 0) + 1; // annulla anche una frase Fish ancora in arrivo
    const u = this.current;
    this.current = null;
    if (this.supported) speechSynthesis.cancel();
    if (u) { this.onSpeaking(false); u.finish?.(); }
  }
}

// trasforma un testo con [[id]] in parole da leggere ad alta voce
export function spoken(text, byId) {
  return text
    .replace(/\[\[(\w+)\]\]/g, (_, id) => { const t = byId(id); return t ? `${fullName(t)}` : ''; })
    .replace(/\s+/g, ' ')
    .trim();
}

// elenco leggibile: "A", "A e B", "A, B e C"
function list(names) {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`;
}

// riassunto brevissimo della fase, da leggere all'apertura del resoconto (2-4 frasi)
export function phaseRecap(n, byId, aliveAfter) {
  const name = (id) => { const t = byId(id); return t ? `${fullName(t)}` : ''; };
  const phase = `${n.time === 'giorno' ? 'del Giorno' : 'della Notte'} ${n.day}`;
  const winner = n.events.find((e) => e.kind === 'winner');
  if (winner) {
    const w = byId(winner.ids[0]);
    return `Fine dei Giochi. Vince ${name(w.id)}, del Settore ${w.sector}, con ${w.kills} ${w.kills === 1 ? 'eliminazione' : 'eliminazioni'}.`;
  }
  const parts = [n.day === 1 && n.time === 'giorno' ? 'Il bagno di sangue è finito.' : `Fine ${phase}.`];
  const deaths = n.events.flatMap((e) => e.deaths || []);
  if (!deaths.length) parts.push('Nessun caduto.');
  else if (deaths.length <= 3) parts.push(`${deaths.length === 1 ? 'Cade' : 'Cadono'} ${list(deaths.map(name))}.`);
  else {
    // con tanti caduti si nominano solo i giocatori veri
    const humans = deaths.filter((id) => byId(id)?.isHuman).slice(0, 3);
    parts.push(`Cadono ${deaths.length} tributi${humans.length ? `, tra cui ${list(humans.map(name))}` : ''}.`);
  }
  const ally = n.events.find((e) => e.kind === 'ally' && e.formed);
  if (ally) parts.push(`Nasce un'alleanza tra ${list(ally.ids.map(name))}.`);
  const zone = n.events.find((e) => e.kind === 'zone');
  if (zone) parts.push('Altre zone vengono sigillate.');
  parts.push(aliveAfter === 1 ? 'Resta un solo tributo.' : `Restano ${aliveAfter} tributi.`);
  return parts.join(' ');
}
