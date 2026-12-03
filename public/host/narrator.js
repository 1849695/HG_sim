// Voce narrante: legge la cronaca con la sintesi vocale del browser (Web Speech API).
// Nessun servizio esterno da configurare: usa le voci italiane installate nel sistema
// (su Mac "Alice", "Federica", "Luca"; in Chrome anche "Google italiano").

// voci preferite, dalla migliore: le versioni "Premium"/"Enhanced" del Mac suonano molto più naturali
const PREFERRED = [/premium/i, /enhanced|migliorat/i, /google/i, /federica/i, /alice/i, /luca/i, /paola/i, /elsa|isabella|diego|cosimo/i];

export class Narrator {
  constructor() {
    this.supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
    this.enabled = true;
    this.voice = null;
    this.current = null; // l'enunciato in corso (tenuto in memoria: Chrome lo interrompe se viene raccolto)
    this.onSpeaking = () => {};
    try { if (localStorage.getItem('arena-voice') === 'off') this.enabled = false; } catch { /* niente */ }
    if (!this.supported) return;
    this.pickVoice();
    speechSynthesis.addEventListener?.('voiceschanged', () => this.pickVoice());
  }

  voices() {
    if (!this.supported) return [];
    return speechSynthesis.getVoices().filter((v) => /^it/i.test(v.lang));
  }

  pickVoice() {
    const list = this.voices();
    let saved = null;
    try { saved = localStorage.getItem('arena-voice-name'); } catch { /* niente */ }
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

  get active() { return this.supported && this.enabled; }

  // legge un testo; la promessa si risolve a fine lettura (o subito se la voce è spenta)
  say(text, { rate = 1, pitch = 0.92 } = {}) {
    if (!this.active || !text) return Promise.resolve(false);
    this.stop();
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
    if (!this.supported) return;
    const u = this.current;
    this.current = null;
    speechSynthesis.cancel();
    if (u) { this.onSpeaking(false); u.finish?.(); }
  }
}

// trasforma un testo con [[id]] in parole da leggere ad alta voce
export function spoken(text, byId) {
  return text
    .replace(/\[\[(\w+)\]\]/g, (_, id) => { const t = byId(id); return t ? `${t.name} ${t.surname}` : ''; })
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
  const name = (id) => { const t = byId(id); return t ? `${t.name} ${t.surname}` : ''; };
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
