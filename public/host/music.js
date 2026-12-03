// Colonna sonora generata in tempo reale con Web Audio: nessun file, nessun problema di licenza.
// Ogni "atmosfera" (lobby, giorno, notte, bagno di sangue, scontro, finale, memoriale, vittoria)
// è un piccolo sequencer. Il cambio tra atmosfere avviene con una dissolvenza incrociata.

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
// note utili (numeri MIDI)
const N = { C2: 36, Cs2: 37, D2: 38, E2: 40, F2: 41, G2: 43, Gs2: 44, A2: 45, Bb2: 46, B2: 47, C3: 48, Cs3: 49, D3: 50, E3: 52, F3: 53, G3: 55, A3: 57, Bb3: 58 };

const FADE = 4.5; // secondi di dissolvenza

export class Music {
  constructor(getCtx) {
    this.getCtx = getCtx;
    this.mood = null;
    this.active = null; // { name, bus, step, next }
    this.fading = [];
    this.enabled = true;
    this.volume = 0.45;
    this.ready = false;
  }

  init() {
    if (this.ready) return;
    const c = this.getCtx();
    this.c = c;
    this.master = c.createGain();
    this.master.gain.value = this.enabled ? this.volume : 0;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    // abbassamento automatico mentre parla il narratore
    this.duckGain = c.createGain();
    this.master.connect(this.duckGain).connect(comp).connect(c.destination);
    // riverbero
    this.reverb = c.createConvolver();
    const len = c.sampleRate * 3;
    const ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    this.reverb.buffer = ir;
    const wet = c.createGain();
    wet.gain.value = 0.55;
    this.reverb.connect(wet).connect(this.master);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const nd = this.noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.ready = true;
    this.timer = setInterval(() => this.schedule(), 90);
    // brani personali nella cartella music/ (se presenti sostituiscono la musica generata)
    this.files = {};
    fetch('/api/music').then((r) => r.json()).then((f) => {
      this.files = f || {};
      if (this.files[this.mood]) { const m = this.mood; this.mood = null; this.setMood(m); }
    }).catch(() => {});
  }

  playFile(bus, url) {
    const a = new Audio(url);
    a.loop = true;
    a.crossOrigin = 'anonymous';
    const src = this.c.createMediaElementSource(a);
    const g = this.c.createGain();
    g.gain.value = 1.6; // i brani registrati sono più bassi del sintetizzatore
    src.connect(g).connect(bus);
    a.play().catch(() => {});
    return a;
  }

  setEnabled(on) {
    this.enabled = on;
    if (!this.ready) return;
    const t = this.c.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(on ? this.volume : 0, t, 0.4);
  }

  // abbassa la musica (es. mentre parla il narratore) e la riporta su con calma
  duck(on) {
    if (!this.ready) return;
    const t = this.c.currentTime;
    this.duckGain.gain.cancelScheduledValues(t);
    this.duckGain.gain.setTargetAtTime(on ? 0.38 : 1, t, on ? 0.15 : 0.8);
  }

  setMood(name) {
    if (name === this.mood) return;
    this.mood = name;
    if (!this.ready) return;
    const c = this.c;
    const t = c.currentTime;
    if (this.active) {
      const old = this.active;
      old.bus.gain.cancelScheduledValues(t);
      old.bus.gain.setValueAtTime(old.bus.gain.value, t);
      old.bus.gain.linearRampToValueAtTime(0, t + FADE);
      old.stopAt = t + FADE + 0.2;
      if (old.audio) setTimeout(() => { old.audio.pause(); old.audio.src = ''; }, (FADE + 0.3) * 1000);
      this.fading.push(old);
    }
    if (!MOODS[name]) { this.active = null; return; }
    const bus = c.createGain();
    bus.gain.setValueAtTime(0, t);
    bus.gain.linearRampToValueAtTime(1, t + FADE);
    bus.connect(this.master);
    const file = this.files?.[name];
    if (file) {
      // brano personale: niente sequencer né riverbero
      this.active = { name, bus, step: 0, next: Infinity, def: { bpm: 60, step() {} }, audio: this.playFile(bus, file) };
      return;
    }
    const send = c.createGain();
    send.gain.value = MOODS[name].reverb ?? 0.6;
    bus.connect(send).connect(this.reverb);
    this.active = { name, bus, step: 0, next: t + 0.1, def: MOODS[name] };
  }

  schedule() {
    const c = this.c;
    const horizon = c.currentTime + 0.35;
    const run = (m) => {
      const stepDur = 60 / m.def.bpm / 4; // sedicesimi
      while (m.next < horizon) {
        m.def.step(this, m.bus, m.step, m.next, stepDur);
        m.step++;
        m.next += stepDur;
      }
    };
    if (this.active) run(this.active);
    this.fading = this.fading.filter((m) => {
      if (c.currentTime > m.stopAt) { m.bus.disconnect(); return false; }
      run(m);
      return true;
    });
  }

  // ---------- strumenti ----------
  env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  pad(out, notes, t, dur, vol = 0.05, cutoff = 1400) {
    const c = this.c;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    f.Q.value = 0.4;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(1.8, dur * 0.4));
    g.gain.setValueAtTime(vol, t + dur * 0.75);
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 1.5);
    f.connect(g).connect(out);
    for (const n of notes) {
      for (const det of [-7, 6]) {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = midi(n);
        o.detune.value = det;
        o.connect(f);
        o.start(t);
        o.stop(t + dur + 1.6);
      }
    }
  }

  bass(out, n, t, dur, vol = 0.18) {
    const c = this.c;
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.value = midi(n);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 500;
    const g = c.createGain();
    this.env(g, t, 0.01, vol, dur);
    o.connect(f).connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.1);
  }

  pluck(out, n, t, vol = 0.07, decay = 0.7) {
    const c = this.c;
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.value = midi(n);
    const o2 = c.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = midi(n + 12);
    const g = c.createGain();
    this.env(g, t, 0.005, vol, decay);
    o.connect(g);
    o2.connect(g);
    g.connect(out);
    o.start(t); o2.start(t);
    o.stop(t + decay + 0.1); o2.stop(t + decay + 0.1);
  }

  bell(out, n, t, vol = 0.05) {
    const c = this.c;
    [[1, 1], [2.76, 0.4], [5.4, 0.15]].forEach(([mul, v]) => {
      const o = c.createOscillator();
      o.frequency.value = midi(n) * mul;
      const g = c.createGain();
      this.env(g, t, 0.004, vol * v, 3.2 / mul);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + 3.4);
    });
  }

  drum(out, t, vol = 0.5, from = 110, to = 38, decay = 0.45) {
    const c = this.c;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + decay);
    const g = c.createGain();
    this.env(g, t, 0.003, vol, decay);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + decay + 0.05);
    // colpo di pelle
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    const g2 = c.createGain();
    this.env(g2, t, 0.002, vol * 0.25, 0.12);
    s.connect(f).connect(g2).connect(out);
    s.start(t);
    s.stop(t + 0.2);
  }

  // archi: tre oscillatori leggermente scordati con vibrato, attacco morbido, posizione stereo
  strings(out, notes, t, dur, vol = 0.03, opts = {}) {
    const c = this.c;
    const { attack = 0.7, release = 1.4, cutoff = 2400, pan = 0 } = opts;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    f.Q.value = 0.7;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(attack, dur * 0.6));
    g.gain.setValueAtTime(vol, t + Math.max(dur - 0.05, attack));
    g.gain.linearRampToValueAtTime(0.0001, t + dur + release);
    const p = c.createStereoPanner();
    p.pan.value = pan;
    f.connect(g).connect(p).connect(out);
    const lfo = c.createOscillator();
    lfo.frequency.value = 5.2 + Math.random() * 0.6;
    const depth = c.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(7, t + Math.min(1, dur));
    lfo.connect(depth);
    lfo.start(t);
    lfo.stop(t + dur + release + 0.1);
    for (const n of notes) {
      for (const det of [-11, 0, 9]) {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = midi(n);
        o.detune.value = det;
        depth.connect(o.detune);
        o.connect(f);
        o.start(t);
        o.stop(t + dur + release + 0.1);
      }
    }
  }

  // voce solista (flauto/oboe): vibrato che arriva dopo l'attacco
  lead(out, n, t, dur, vol = 0.05, opts = {}) {
    const c = this.c;
    const { bright = 2600, pan = 0 } = opts;
    const o = c.createOscillator();
    o.type = 'triangle';
    o.frequency.value = midi(n);
    const o2 = c.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = midi(n + 12);
    const lfo = c.createOscillator();
    lfo.frequency.value = 5;
    const depth = c.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(0, t + 0.25);
    depth.gain.linearRampToValueAtTime(14, t + 0.25 + Math.min(0.8, dur));
    lfo.connect(depth);
    depth.connect(o.detune);
    depth.connect(o2.detune);
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = bright;
    const g = c.createGain();
    const g2 = c.createGain();
    g2.gain.value = 0.25;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.07);
    g.gain.setValueAtTime(vol * 0.85, t + Math.max(0.08, dur * 0.8));
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.45);
    const p = c.createStereoPanner();
    p.pan.value = pan;
    o.connect(f);
    o2.connect(g2).connect(f);
    f.connect(g).connect(p).connect(out);
    for (const x of [o, o2, lfo]) { x.start(t); x.stop(t + dur + 0.5); }
  }

  // ottoni: il filtro si apre durante l'attacco, come un corno che "soffia"
  horn(out, notes, t, dur, vol = 0.04, opts = {}) {
    const c = this.c;
    const { peak = 1900, pan = 0 } = opts;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(260, t);
    f.frequency.linearRampToValueAtTime(peak, t + Math.min(0.18, dur * 0.5));
    f.frequency.setTargetAtTime(peak * 0.55, t + 0.2, 0.4);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.09);
    g.gain.setValueAtTime(vol * 0.8, t + Math.max(0.1, dur * 0.85));
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.35);
    const p = c.createStereoPanner();
    p.pan.value = pan;
    f.connect(g).connect(p).connect(out);
    for (const n of notes) {
      for (const det of [-5, 5]) {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = midi(n);
        o.detune.value = det;
        o.connect(f);
        o.start(t);
        o.stop(t + dur + 0.4);
      }
    }
  }

  // coro: dente di sega filtrato su tre formanti della vocale "a"
  choir(out, notes, t, dur, vol = 0.03) {
    const c = this.c;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(2.2, dur * 0.5));
    g.gain.setValueAtTime(vol, t + dur * 0.8);
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 2);
    g.connect(out);
    const forms = [[750, 1], [1150, 0.6], [2700, 0.25]].map(([fr, v]) => {
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = fr;
      bp.Q.value = 9;
      const fg = c.createGain();
      fg.gain.value = v * 3;
      bp.connect(fg).connect(g);
      return bp;
    });
    for (const n of notes) {
      for (const det of [-8, 8]) {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = midi(n);
        o.detune.value = det;
        forms.forEach((bp) => o.connect(bp));
        o.start(t);
        o.stop(t + dur + 2.1);
      }
    }
  }

  // suona le note di una melodia che cadono in questo passo: [inizio, nota, durata] in sedicesimi
  melody(out, notes, loop, i, t, sd, play) {
    const pos = i % loop;
    for (const [s, n, len] of notes) if (s === pos) play(n, len * sd);
  }

  hat(out, t, vol = 0.03) {
    const c = this.c;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7000;
    const g = c.createGain();
    this.env(g, t, 0.001, vol, 0.05);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random() * 0.5);
    s.stop(t + 0.08);
  }
}

// accordi come liste di note MIDI
const chord = (root, type = 'm') => (type === 'm' ? [root, root + 3, root + 7] : [root, root + 4, root + 7]);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// melodie originali, scritte per questo gioco: [passo d'inizio, nota MIDI, durata] in sedicesimi
const MEL = {
  // inno della lobby, Re minore (Dm Bb F C, due battute ciascuno)
  lobby: [[0, 62, 8], [8, 65, 8], [16, 69, 12], [28, 67, 4], [32, 65, 8], [40, 70, 8], [48, 69, 16],
    [64, 69, 8], [72, 72, 8], [80, 74, 10], [90, 72, 2], [92, 69, 4], [96, 67, 8], [104, 64, 8], [112, 67, 16]],
  // giorno, La minore (Am F C G): flauto che esplora
  day: [[0, 76, 4], [4, 74, 2], [6, 72, 2], [8, 69, 8], [16, 72, 4], [20, 74, 4], [24, 77, 8],
    [32, 76, 6], [38, 74, 2], [40, 72, 8], [48, 74, 4], [52, 71, 4], [56, 67, 8]],
  // notte, Do# minore: poche note lunghe e lontane
  night: [[0, 73, 16], [16, 71, 8], [24, 68, 24], [64, 69, 16], [80, 68, 8], [88, 64, 24],
    [128, 76, 16], [144, 73, 8], [152, 68, 24], [192, 72, 16], [208, 75, 8], [216, 68, 32]],
  // richiamo finale, Re minore (Dm Bb Gm A): tema eroico dei corni
  final: [[0, 74, 6], [6, 72, 2], [8, 69, 8], [16, 70, 6], [22, 69, 2], [24, 65, 8],
    [32, 67, 6], [38, 69, 2], [40, 70, 8], [48, 69, 12], [60, 73, 4]],
  // memoriale, La minore (Am Em F C): lamento
  memorial: [[0, 69, 12], [12, 71, 4], [16, 72, 16], [32, 71, 12], [44, 67, 4], [48, 64, 16],
    [64, 65, 12], [76, 69, 4], [80, 72, 16], [96, 71, 8], [104, 67, 8], [112, 64, 16]],
  // vittoria, Re maggiore (D G Bm A): fanfara
  victory: [[0, 62, 3], [3, 62, 1], [4, 66, 4], [8, 69, 8], [16, 71, 6], [22, 69, 2], [24, 67, 8],
    [32, 66, 6], [38, 67, 2], [40, 69, 8], [48, 73, 6], [54, 71, 2], [56, 69, 8]],
};

const MOODS = {
  // attesa nella lobby: solenne, archi e corni
  lobby: {
    bpm: 66,
    step(m, out, i, t, sd) {
      const prog = [chord(N.D3), chord(N.Bb2, 'M'), chord(N.F3, 'M'), chord(N.C3, 'M')];
      const ch = prog[Math.floor((i % 128) / 32)];
      const cycle = Math.floor(i / 128);
      if (i % 32 === 0) {
        m.strings(out, ch.map((n) => n + 12), t, sd * 32, 0.022, { pan: -0.3, cutoff: 1800 });
        m.strings(out, [ch[0]], t, sd * 32, 0.02, { pan: 0.3, cutoff: 900 });
        m.bass(out, ch[0] - 12, t, sd * 30, 0.11);
      }
      if (i % 2 === 0) {
        const arp = [ch[0], ch[1], ch[2], ch[1] + 12, ch[2] + 12, ch[1] + 12, ch[2], ch[1]];
        m.pluck(out, arp[(i / 2) % 8] + 12, t, 0.028, 1.1);
      }
      if (cycle % 2 === 1) m.melody(out, MEL.lobby, 128, i, t, sd, (n, d) => m.horn(out, [n], t, d, 0.03, { pan: 0.1 }));
      if (i % 128 === 120) m.drum(out, t, 0.25, 80, 36, 1.2);
    },
  },
  // giorno: esplorazione, arpeggi e flauto
  day: {
    bpm: 84,
    step(m, out, i, t, sd) {
      const prog = [chord(N.A2), chord(N.F3, 'M'), chord(N.C3, 'M'), chord(N.G3 - 12, 'M')];
      const ch = prog[Math.floor(i / 16) % 4];
      const cycle = Math.floor(i / 64);
      if (i % 16 === 0) m.strings(out, ch.map((n) => n + 12), t, sd * 16, 0.018, { cutoff: 2000, attack: 1.2 });
      if (i % 8 === 0) m.bass(out, ch[0] - 12, t, sd * 6, 0.12);
      if (i % 2 === 0) m.pluck(out, [ch[0], ch[2], ch[1] + 12, ch[2]][(i / 2) % 4] + 12, t, 0.026, 0.5);
      if (i % 4 === 2) m.hat(out, t, 0.016);
      if (cycle % 3 === 1) m.melody(out, MEL.day, 64, i, t, sd, (n, d) => m.lead(out, n, t, d, 0.04, { pan: 0.2 }));
      if (cycle % 3 === 2) m.melody(out, MEL.day, 64, i, t, sd, (n, d) => m.lead(out, n - 12, t, d, 0.035, { pan: -0.2, bright: 1800 }));
    },
  },
  // notte: tetra, sospesa, con un coro lontano
  night: {
    bpm: 52,
    reverb: 0.9,
    step(m, out, i, t, sd) {
      const prog = [chord(N.Cs3), chord(N.A2, 'M'), chord(N.Cs3), chord(N.Gs2, 'M')];
      const ch = prog[Math.floor(i / 64) % 4];
      if (i % 64 === 0) {
        m.pad(out, [ch[0] - 12, ...ch], t, sd * 64, 0.022, 600);
        m.choir(out, ch.map((n) => n + 12), t, sd * 64, 0.018);
      }
      if (i % 16 === 0 && Math.random() < 0.45) m.bell(out, pick([61, 64, 66, 68, 71, 73]) + 12, t + Math.random() * sd * 4, 0.03);
      if (i % 32 === 0) m.drum(out, t, 0.18, 70, 32, 1.2);
      if (Math.floor(i / 256) % 2 === 1) m.melody(out, MEL.night, 256, i, t, sd, (n, d) => m.lead(out, n, t, d, 0.03, { bright: 1600, pan: -0.25 }));
    },
  },
  // bagno di sangue: ostinato di archi, colpi di ottoni, tamburi grandi
  bloodbath: {
    bpm: 104,
    step(m, out, i, t, sd) {
      const bar = Math.floor(i / 16) % 4;
      const root = bar % 2 === 0 ? N.E2 : N.F2;
      const s = i % 16;
      const ch = bar % 2 === 0 ? chord(N.E3) : chord(N.F3, 'M');
      m.bass(out, root + [0, 0, 12, 0, 0, 12, 0, 1][s % 8], t, sd * 0.9, 0.1);
      if (s % 2 === 0) m.strings(out, [ch[[0, 1, 2, 1][(s / 2) % 4]] + 12], t, sd * 1.2, 0.03, { attack: 0.02, release: 0.15, cutoff: 3200, pan: 0.35 });
      if (s === 0) m.pad(out, ch.map((n) => n + 12), t, sd * 16, 0.025, 2200);
      if (s === 0 || (bar === 3 && (s === 10 || s === 12))) m.horn(out, ch.map((n) => n + 12), t, sd * (s === 0 ? 3 : 2), 0.03, { peak: 2400 });
      if ([0, 6, 8, 11, 14].includes(s)) m.drum(out, t, s === 0 ? 0.55 : 0.34);
      if (bar === 3 && s >= 12) m.drum(out, t, 0.3 + (s - 12) * 0.06, 140, 50, 0.25);
      if (s % 2 === 1) m.hat(out, t, 0.018);
    },
  },
  // scontro: battito cardiaco e archi in tremolo che salgono
  clash: {
    bpm: 124,
    step(m, out, i, t, sd) {
      const s = i % 16;
      if (s === 0 || s === 2) m.drum(out, t, s === 0 ? 0.55 : 0.35, 90, 40, 0.3);
      if (s === 8 || s === 10) m.drum(out, t, s === 8 ? 0.5 : 0.3, 90, 40, 0.3);
      if (s % 4 === 0) m.bass(out, [N.D2, N.D2, N.Gs2 - 12, N.D2][(i / 4) % 4], t, sd * 1.5, 0.12);
      if (i % 32 === 0) m.pad(out, [N.D3 + 12, N.D3 + 13, N.A3 + 12], t, sd * 32, 0.016, 1800);
      // tremolo: note brevissime ripetute, sempre più forti nelle 4 battute
      const lift = (Math.floor(i / 16) % 4) * 2;
      m.strings(out, [N.D3 + 24 + lift, N.D3 + 25 + lift], t, sd * 0.6, 0.008 + (i % 64) / 64 * 0.012, { attack: 0.01, release: 0.08, cutoff: 3000 });
    },
  },
  // richiamo finale: epico, corni e tamburi
  final: {
    bpm: 112,
    step(m, out, i, t, sd) {
      const prog = [chord(N.D3), chord(N.Bb2, 'M'), chord(N.G3 - 12), chord(N.A2, 'M')];
      const ch = prog[Math.floor(i / 16) % 4];
      const s = i % 16;
      if (s === 0) {
        m.strings(out, ch.map((n) => n + 12), t, sd * 16, 0.022, { attack: 0.3, cutoff: 2800, pan: -0.3 });
        m.choir(out, ch.map((n) => n + 12), t, sd * 16, 0.012);
      }
      if (s % 2 === 0) m.bass(out, ch[0] - 12 + (s % 4 === 2 ? 12 : 0), t, sd * 1.6, 0.11);
      if ([0, 3, 6, 8, 10, 12, 14].includes(s)) m.drum(out, t, s === 0 || s === 8 ? 0.55 : 0.32);
      m.hat(out, t, s % 4 === 2 ? 0.026 : 0.01);
      if (Math.floor(i / 64) % 2 === 1) m.melody(out, MEL.final, 64, i, t, sd, (n, d) => m.horn(out, [n, n - 12], t, d, 0.03, { peak: 2200, pan: 0.15 }));
    },
  },
  // memoriale: archi e un lamento solista
  memorial: {
    bpm: 48,
    reverb: 1,
    step(m, out, i, t, sd) {
      const prog = [chord(N.A2), chord(N.E3 - 12), chord(N.F3 - 12, 'M'), chord(N.C3, 'M')];
      const ch = prog[Math.floor(i / 32) % 4];
      if (i % 32 === 0) {
        m.strings(out, ch.map((n) => n + 12), t, sd * 32, 0.024, { attack: 2, cutoff: 1300 });
        m.bell(out, ch[0] + 24, t, 0.03);
      }
      m.melody(out, MEL.memorial, 128, i, t, sd, (n, d) => m.lead(out, n, t, d, 0.035, { bright: 1500 }));
    },
  },
  // vittoria: luminosa, fanfara di corni
  victory: {
    bpm: 80,
    step(m, out, i, t, sd) {
      const prog = [chord(N.D3, 'M'), chord(N.G3 - 12, 'M'), chord(N.B2), chord(N.A2, 'M')];
      const ch = prog[Math.floor(i / 16) % 4];
      if (i % 16 === 0) {
        m.strings(out, ch.map((n) => n + 12), t, sd * 16, 0.022, { attack: 0.5, cutoff: 3000 });
        m.bell(out, ch[0] + 24, t, 0.025);
        m.drum(out, t, 0.3, 80, 40, 0.8);
      }
      if (i % 8 === 0) m.bass(out, ch[0] - 12, t, sd * 7, 0.11);
      m.pluck(out, [ch[0], ch[1], ch[2], ch[1]][i % 4] + 24, t, 0.02, 0.4);
      m.melody(out, MEL.victory, 64, i, t, sd, (n, d) => m.horn(out, [n + 12, n], t, d, 0.03, { peak: 2600 }));
    },
  },
};
