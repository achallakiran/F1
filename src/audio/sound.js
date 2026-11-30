// Procedural race audio with the Web Audio API (no sound files).
// Engine: layered oscillators driven by rpm and throttle through a filter and
// soft clipper. Other cars: a few positional voices with Doppler. Tyres, kerbs,
// gravel, wind and crowd come from filtered noise; impacts and beeps are one-shots.

export class Sound {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.ready = false;
  }

  // Must be called from a user gesture (mobile browsers block audio otherwise)
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.enabled ? 0.8 : 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.noiseBuf = this.makeNoise(2);
    this.buildEngine();
    this.voices = [0, 1, 2, 3, 4].map(() => this.buildVoice());
    this.loops = {
      squeal: this.noiseLoop('bandpass', 2400, 6),
      kerb: this.noiseLoop('lowpass', 180, 1),
      gravel: this.noiseLoop('highpass', 1800, 0.7),
      wind: this.noiseLoop('lowpass', 600, 0.6),
      crowd: this.noiseLoop('bandpass', 900, 0.8),
      crowd2: this.noiseLoop('bandpass', 1700, 1.4),
      rain: this.noiseLoop('highpass', 3000, 0.5),
    };
    // Kerb rumble: amplitude-modulate the low noise at ~28 Hz (separate stage
    // so the on/off gain below stays at zero when not on a kerb)
    const kb = this.loops.kerb, am = ctx.createGain(); am.gain.value = 0.5;
    kb.f.disconnect(); kb.f.connect(am); am.connect(kb.gain);
    this.kerbLfo = ctx.createOscillator(); this.kerbLfo.frequency.value = 28;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.5;
    this.kerbLfo.connect(lfoGain); lfoGain.connect(am.gain); this.kerbLfo.start();
    this.ready = true;
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.05);
  }

  makeNoise(seconds) {
    const ctx = this.ctx, buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  noiseLoop(type, freq, q) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const gain = ctx.createGain(); gain.gain.value = 0;
    src.connect(f); f.connect(gain); gain.connect(this.master);
    src.start();
    return { src, f, gain };
  }

  buildEngine() {
    const ctx = this.ctx;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 2.2); }
    shaper.curve = curve;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 1200; filter.Q.value = 3;
    const gain = ctx.createGain(); gain.gain.value = 0;
    const mk = (type, mult, g) => {
      const o = ctx.createOscillator(); o.type = type;
      const og = ctx.createGain(); og.gain.value = g;
      o.connect(og); og.connect(shaper); o.start();
      return { o, mult };
    };
    this.engine = { oscs: [mk('sawtooth', 1, 0.5), mk('square', 0.5, 0.35), mk('sawtooth', 2, 0.18), mk('triangle', 3, 0.12)], filter, gain };
    shaper.connect(filter); filter.connect(gain); gain.connect(this.master);
    // Tunnel echo: short slap-back on the engine, faded in when inside the tunnel
    const delay = ctx.createDelay(0.5); delay.delayTime.value = 0.085;
    const fb = ctx.createGain(); fb.gain.value = 0.38;
    this.echo = ctx.createGain(); this.echo.gain.value = 0;
    gain.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(this.echo); this.echo.connect(this.master);
  }

  buildVoice() {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const o2 = ctx.createOscillator(); o2.type = 'square';
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    const g = ctx.createGain(); g.gain.value = 0;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    o.connect(f); o2.connect(f); f.connect(g);
    if (pan) { g.connect(pan); pan.connect(this.master); } else g.connect(this.master);
    o.start(); o2.start();
    return { o, o2, f, g, pan };
  }

  // One-shot noise burst
  burst(type, freq, dur, vol, sweepTo = null) {
    if (!this.ready || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  beep(freq, dur, vol = 0.25, type = 'sine') {
    if (!this.ready || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }

  // ---- events ----
  // Metal-on-barrier grind, repeated while scraping
  scrape(k) { this.burst('bandpass', 1800 + k * 1400, 0.16, 0.12 + k * 0.12, 700); }
  impact(strength) { this.burst('lowpass', 400, 0.35, Math.min(1, 0.3 + strength * 0.05)); this.burst('bandpass', 2500, 0.25, Math.min(0.5, strength * 0.03), 900); }
  crack() { this.burst('highpass', 3000, 0.18, 0.6); }
  lightBeep() { this.beep(660, 0.18, 0.2); }
  goBeep() { this.beep(990, 0.4, 0.25); }
  radio() { this.burst('bandpass', 2000, 0.06, 0.25); }
  wheelGun() {
    if (!this.ready) return;
    for (let k = 0; k < 4; k++) setTimeout(() => this.burst('bandpass', 1400 + Math.random() * 400, 0.28, 0.35), k * 120 + Math.random() * 80);
  }
  roar(level = 1) { this.burst('bandpass', 900, 2.5, 0.6 * level, 500); this.burst('bandpass', 1800, 2.0, 0.35 * level, 900); }
  gasp() { this.burst('bandpass', 1500, 0.9, 0.35, 600); }

  // ---- per-frame update ----
  update(state) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime, k = 0.04;
    const set = (param, v) => param.setTargetAtTime(v, t, k);
    const p = state.player;
    // Engine: firing frequency from rpm; cockpit view sounds brighter and louder
    const rpm = p.rpm, thr = p.throttle;
    // V6 firing frequency is about 3x rev rate; scaled down a little for a fuller tone
    const base = (rpm / 60) * (state.cockpit ? 1.8 : 1.5);
    for (const { o, mult } of this.engine.oscs) set(o.frequency, Math.max(30, base * mult * (state.limiter ? 1 + 0.06 * Math.sign(Math.sin(t * 40)) : 1)));
    set(this.engine.filter.frequency, 500 + thr * 2200 + (rpm - 4000) * 0.15);
    const engVol = state.running ? (0.16 + thr * 0.24) * (p.shifting ? 0.35 : 1) * state.engineVol : 0.06 * state.engineVol;
    set(this.engine.gain.gain, state.paused ? 0 : engVol);
    set(this.echo.gain, state.paused ? 0 : (state.tunnel || 0) * 0.9);

    // Other cars: nearest few, gain by distance, Doppler from closing speed
    state.others.slice(0, this.voices.length).forEach((c, i) => {
      const v = this.voices[i];
      const dop = 340 / Math.max(200, 340 - c.closing);
      const f = (c.rpm / 60) * 1.5 * dop;
      set(v.o.frequency, f); set(v.o2.frequency, f * 0.5);
      set(v.f.frequency, 700 + c.throttle * 1500);
      set(v.g.gain, state.paused ? 0 : Math.min(0.22, 3.5 / (c.dist + 8)) * state.engineVol);
      if (v.pan) set(v.pan.pan, Math.max(-1, Math.min(1, c.pan)));
    });
    for (let i = state.others.length; i < this.voices.length; i++) set(this.voices[i].g.gain, 0);

    const L = this.loops, z = state.paused ? 0 : 1;
    set(L.squeal.gain.gain, z * Math.min(0.35, p.slide * 0.45));
    set(L.squeal.f.frequency, 1800 + p.slide * 900);
    set(L.kerb.gain.gain, z * (p.kerb ? 0.5 : 0));
    set(L.gravel.gain.gain, z * (p.gravel ? Math.min(0.4, p.speed / 80) : 0));
    set(L.wind.gain.gain, z * Math.min(0.25, (p.speed / 90) ** 2 * 0.25));
    set(L.crowd.gain.gain, z * state.crowdVol * (0.04 + state.crowdNear * 0.12 + state.crowdExcite * 0.35));
    set(L.crowd2.gain.gain, z * state.crowdVol * state.crowdExcite * 0.22);
    set(L.rain.gain.gain, z * state.rain * 0.18);
  }

  silence() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.engine.gain.gain.setTargetAtTime(0, t, 0.05);
    for (const v of this.voices) v.g.gain.setTargetAtTime(0, t, 0.05);
    for (const l of Object.values(this.loops)) l.gain.gain.setTargetAtTime(0, t, 0.05);
  }
}
