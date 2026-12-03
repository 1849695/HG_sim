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
    this.master.connect(comp).connect(c.destination);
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

const MOODS = {
  // attesa nella lobby: solenne e un po' epica
  lobby: {
    bpm: 66,
    step(m, out, i, t, sd) {
      const prog = [chord(N.D3), chord(N.Bb2, 'M'), chord(N.F3, 'M'), chord(N.C3, 'M')];
      const bar = Math.floor(i / 16) % 8;
      const ch = prog[Math.floor(bar / 2)];
      if (i % 32 === 0) { m.pad(out, ch.map((n) => n + 12), t, sd * 32, 0.035, 1100); m.bass(out, ch[0] - 12, t, sd * 30, 0.12); }
      if (i % 2 === 0) {
        const arp = [ch[0], ch[1], ch[2], ch[1] + 12, ch[2] + 12, ch[1] + 12, ch[2], ch[1]];
        m.pluck(out, arp[(i / 2) % 8] + 12, t, 0.035, 1.1);
      }
    },
  },
  // giorno: esplorazione, movimento
  day: {
    bpm: 84,
    step(m, out, i, t, sd) {
      const prog = [chord(N.A2), chord(N.F3, 'M'), chord(N.C3, 'M'), chord(N.G3 - 12, 'M')];
      const ch = prog[Math.floor(i / 16) % 4];
      if (i % 16 === 0) { m.pad(out, ch.map((n) => n + 12), t, sd * 16, 0.03, 1500); }
      if (i % 8 === 0) m.bass(out, ch[0] - 12, t, sd * 6, 0.13);
      if (i % 2 === 0) m.pluck(out, [ch[0], ch[2], ch[1] + 12, ch[2]][(i / 2) % 4] + 12, t, 0.03, 0.5);
      if (i % 4 === 2) m.hat(out, t, 0.018);
    },
  },
  // notte: tetra, sospesa
  night: {
    bpm: 52,
    reverb: 0.9,
    step(m, out, i, t, sd) {
      const prog = [chord(N.Cs3), chord(N.A2, 'M'), chord(N.Cs3), chord(N.Gs2, 'M')];
      const ch = prog[Math.floor(i / 64) % 4];
      if (i % 64 === 0) { m.pad(out, [ch[0] - 12, ...ch], t, sd * 64, 0.03, 600); }
      if (i % 16 === 0 && Math.random() < 0.55) m.bell(out, pick([61, 64, 66, 68, 71, 73]) + 12, t + Math.random() * sd * 4, 0.035);
      if (i % 32 === 0) m.drum(out, t, 0.18, 70, 32, 1.2);
    },
  },
  // bagno di sangue: tensione, ostinato e tamburi
  bloodbath: {
    bpm: 104,
    step(m, out, i, t, sd) {
      const bar = Math.floor(i / 16) % 2;
      const root = bar === 0 ? N.E2 : N.F2;
      const s = i % 16;
      m.bass(out, root + [0, 0, 12, 0, 0, 12, 0, 1][s % 8], t, sd * 0.9, 0.11);
      if (s === 0) m.pad(out, (bar === 0 ? chord(N.E3) : chord(N.F3, 'M')).map((n) => n + 12), t, sd * 16, 0.035, 2200);
      if ([0, 6, 8, 11, 14].includes(s)) m.drum(out, t, s === 0 ? 0.6 : 0.38);
      if (s % 2 === 1) m.hat(out, t, 0.02);
    },
  },
  // scontro: battito cardiaco
  clash: {
    bpm: 124,
    step(m, out, i, t, sd) {
      const s = i % 16;
      if (s === 0 || s === 2) m.drum(out, t, s === 0 ? 0.55 : 0.35, 90, 40, 0.3);
      if (s === 8 || s === 10) m.drum(out, t, s === 8 ? 0.5 : 0.3, 90, 40, 0.3);
      if (s % 4 === 0) m.bass(out, [N.D2, N.D2, N.Gs2 - 12, N.D2][(i / 4) % 4], t, sd * 1.5, 0.12);
      if (i % 32 === 0) m.pad(out, [N.D3 + 12, N.D3 + 13, N.A3 + 12], t, sd * 32, 0.022, 1800);
    },
  },
  // richiamo finale: epico e serrato
  final: {
    bpm: 112,
    step(m, out, i, t, sd) {
      const prog = [chord(N.D3), chord(N.Bb2, 'M'), chord(N.G3 - 12), chord(N.A2, 'M')];
      const ch = prog[Math.floor(i / 16) % 4];
      const s = i % 16;
      if (s === 0) m.pad(out, ch.map((n) => n + 12), t, sd * 16, 0.04, 2600);
      if (s % 2 === 0) m.bass(out, ch[0] - 12 + (s % 4 === 2 ? 12 : 0), t, sd * 1.6, 0.12);
      if ([0, 3, 6, 8, 10, 12, 14].includes(s)) m.drum(out, t, s === 0 || s === 8 ? 0.6 : 0.35);
      m.hat(out, t, s % 4 === 2 ? 0.03 : 0.012);
    },
  },
  // memoriale: lento, malinconico
  memorial: {
    bpm: 48,
    reverb: 1,
    step(m, out, i, t, sd) {
      const prog = [chord(N.A2), chord(N.E3 - 12), chord(N.F3 - 12, 'M'), chord(N.C3, 'M')];
      const ch = prog[Math.floor(i / 32) % 4];
      if (i % 32 === 0) { m.pad(out, ch.map((n) => n + 12), t, sd * 32, 0.04, 900); m.bell(out, ch[0] + 24, t, 0.04); }
      if (i % 8 === 4) m.bell(out, ch[Math.floor(i / 8) % 3] + 24, t, 0.02);
    },
  },
  // vittoria: luminosa, maggiore
  victory: {
    bpm: 80,
    step(m, out, i, t, sd) {
      const prog = [chord(N.D3, 'M'), chord(N.G3 - 12, 'M'), chord(N.B2), chord(N.A2, 'M')];
      const ch = prog[Math.floor(i / 16) % 4];
      if (i % 16 === 0) { m.pad(out, ch.map((n) => n + 12), t, sd * 16, 0.04, 2400); m.bell(out, ch[0] + 24, t, 0.03); m.drum(out, t, 0.3, 80, 40, 0.8); }
      if (i % 8 === 0) m.bass(out, ch[0] - 12, t, sd * 7, 0.12);
      m.pluck(out, [ch[0], ch[1], ch[2], ch[1]][i % 4] + 24, t, 0.025, 0.4);
    },
  },
};
