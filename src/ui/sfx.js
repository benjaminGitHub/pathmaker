// Pathmaker Procedural Tabletop Sound Effects (Web Audio API)
// Zero external audio assets; all sounds are synthesized softly with a master compressor.

const STORAGE_KEY = 'pathmaker_sfx_muted';

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.muted = this._loadMuted();
    this._lastPlayed = new Map();
  }

  _loadMuted() {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  isMuted() {
    return this.muted;
  }

  setMuted(next) {
    this.muted = Boolean(next);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, this.muted ? '1' : '0');
      }
    } catch {}
    if (!this.muted) {
      this.unlock();
      this.uiClick();
    }
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  unlock() {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 6;
        comp.attack.value = 0.003;
        comp.release.value = 0.14;

        this.master = this.ctx.createGain();
        this.master.gain.value = 0.42;
        this.master.connect(comp);
        comp.connect(this.ctx.destination);
      } catch {
        this.ctx = null;
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _ready(tag = null, minGapMs = 0) {
    if (this.muted) return null;
    const ctx = this.unlock();
    if (!ctx || ctx.state !== 'running') return null;
    if (tag && minGapMs > 0) {
      const now = performance.now();
      const prev = this._lastPlayed.get(tag) || 0;
      if (now - prev < minGapMs) return null;
      this._lastPlayed.set(tag, now);
    }
    return ctx;
  }

  _getNoiseBuffer(ctx) {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.6);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  _getDragonNoiseBuffers(ctx) {
    if (this._dragonNoise && this._dragonNoise.sampleRate === ctx.sampleRate) {
      return this._dragonNoise;
    }
    const len = Math.floor(ctx.sampleRate * 2.0);
    const white = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = white.getChannelData(0);
    for (let i = 0; i < len; i++) w[i] = Math.random() * 2 - 1;

    // Paul Kellet pink noise (warm roaring flame body & throat aspiration)
    const pink = ctx.createBuffer(1, len, ctx.sampleRate);
    const p = pink.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const wn = w[i];
      b0 = 0.99886 * b0 + wn * 0.0555179;
      b1 = 0.99332 * b1 + wn * 0.0750759;
      b2 = 0.96900 * b2 + wn * 0.1538520;
      b3 = 0.86650 * b3 + wn * 0.3104856;
      b4 = 0.55000 * b4 + wn * 0.5329522;
      b5 = -0.7616 * b5 - wn * 0.0168980;
      p[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + wn * 0.5362) * 0.18));
      b6 = wn * 0.115926;
    }

    // Brown noise (deep furnace pressure rumble & vocal-cord jitter)
    const brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const br = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.04 * w[i]) / 1.04;
      br[i] = Math.max(-1, Math.min(1, last * 3.8));
    }

    this._dragonNoise = { sampleRate: ctx.sampleRate, white, pink, brown };
    return this._dragonNoise;
  }

  _makeAsymDriveCurve(drive = 3.5, asym = 0.18) {
    const key = `${Math.round(drive * 10)}_${Math.round(asym * 100)}`;
    if (!this._asymCurves) this._asymCurves = new Map();
    if (this._asymCurves.has(key)) return this._asymCurves.get(key);
    const n = 512;
    const curve = new Float32Array(n);
    const offset = Math.tanh(asym * drive);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = Math.tanh((x + asym) * drive) - offset;
    }
    this._asymCurves.set(key, curve);
    return curve;
  }

  _playNoise(ctx, { when = 0, duration = 0.06, filterType = 'bandpass', freq = 1200, freqEnd = null, q = 2.0, gain = 0.25 } = {}) {
    const t0 = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this._getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t0);
    if (freqEnd) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + duration);
    }
    filter.Q.value = q;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + Math.min(0.008, duration * 0.25));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.master);

    src.start(t0, Math.random() * 0.2, duration + 0.02);
    src.stop(t0 + duration + 0.03);
  }

  _getCrunchCurve(drive = 3) {
    const key = Math.round(drive * 10);
    if (!this._crunchCurves) this._crunchCurves = new Map();
    if (this._crunchCurves.has(key)) return this._crunchCurves.get(key);
    const n = 512;
    const curve = new Float32Array(n);
    const k = Math.max(1, drive);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      // Asymmetric saturation + crisp bit-edge crunch for woody/armor impact crackle
      const shaped = Math.tanh(x * k);
      const grit = k >= 5 ? Math.round(shaped * 14) / 14 : shaped;
      curve[i] = shaped * 0.65 + grit * 0.35;
    }
    this._crunchCurves.set(key, curve);
    return curve;
  }

  _playCrunchBurst(ctx, { when = 0, duration = 0.08, drive = 3.5, filterType = 'bandpass', freq = 1400, freqEnd = 420, q = 1.6, gain = 0.24 } = {}) {
    const t0 = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this._getNoiseBuffer(ctx);

    const preGain = ctx.createGain();
    preGain.gain.value = Math.min(4.5, 0.9 + drive * 0.28);

    const shaper = ctx.createWaveShaper();
    shaper.curve = this._getCrunchCurve(drive);
    shaper.oversample = '2x';

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t0);
    if (freqEnd) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(45, freqEnd), t0 + duration);
    }
    filter.Q.value = q;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + Math.min(0.004, duration * 0.18));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    src.connect(preGain);
    preGain.connect(shaper);
    shaper.connect(filter);
    filter.connect(env);
    env.connect(this.master);

    src.start(t0, Math.random() * 0.25, duration + 0.02);
    src.stop(t0 + duration + 0.03);
  }

  _playTone(ctx, { when = 0, duration = 0.16, type = 'triangle', freq = 440, freqEnd = null, gain = 0.22, attack = 0.008, lpFreq = 4200 } = {}) {
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + duration);
    }

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = lpFreq;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + Math.min(attack, duration * 0.35));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(lp);
    lp.connect(env);
    env.connect(this.master);

    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  // ---------- UI & CARDS ----------

  uiClick() {
    const ctx = this._ready('uiClick', 35);
    if (!ctx) return;
    this._playTone(ctx, { duration: 0.045, type: 'triangle', freq: 520, freqEnd: 340, gain: 0.11, attack: 0.003 });
  }

  cardPickup() {
    const ctx = this._ready('cardPickup', 45);
    if (!ctx) return;
    this._playNoise(ctx, { duration: 0.055, filterType: 'bandpass', freq: 1800, freqEnd: 2600, q: 1.8, gain: 0.16 });
    this._playTone(ctx, { duration: 0.055, type: 'sine', freq: 240, freqEnd: 330, gain: 0.09, attack: 0.004 });
  }

  cardPlace() {
    const ctx = this._ready('cardPlace', 45);
    if (!ctx) return;
    this._playTone(ctx, { duration: 0.095, type: 'triangle', freq: 175, freqEnd: 78, gain: 0.28, attack: 0.003, lpFreq: 800 });
    this._playNoise(ctx, { duration: 0.048, filterType: 'bandpass', freq: 1300, freqEnd: 700, q: 1.6, gain: 0.24 });
  }

  cardWhoosh() {
    const ctx = this._ready('cardWhoosh', 40);
    if (!ctx) return;
    this._playNoise(ctx, { duration: 0.085, filterType: 'bandpass', freq: 1450, freqEnd: 2400, q: 1.5, gain: 0.14 });
    this._playTone(ctx, { duration: 0.06, type: 'sine', freq: 210, freqEnd: 295, gain: 0.05, attack: 0.004 });
  }

  cardDraw({ kind = 'path', isBoss = false, isLocal = true } = {}) {
    const ctx = this._ready('cardDraw', 32);
    if (!ctx) return;
    const gainScale = isLocal ? 1.0 : 0.78;
    // Crisp paper-sliding-off-deck zip + high cardstock edge flick
    this._playNoise(ctx, {
      duration: 0.095,
      filterType: 'bandpass',
      freq: 1750,
      freqEnd: 3400,
      q: 1.55,
      gain: 0.28 * gainScale,
    });
    this._playNoise(ctx, {
      when: 0.014,
      duration: 0.042,
      filterType: 'highpass',
      freq: 3300,
      q: 1.1,
      gain: 0.14 * gainScale,
    });
    this._playTone(ctx, {
      duration: 0.075,
      type: 'sine',
      freq: 290,
      freqEnd: 460,
      gain: 0.09 * gainScale,
      attack: 0.004,
      lpFreq: 1600,
    });
    if (isBoss) {
      // Subtle ominous sting when a crimson Boss back peels off the Path Deck
      this._playTone(ctx, { when: 0.02, duration: 0.32, type: 'sine', freq: 92, freqEnd: 58, gain: 0.24 * gainScale, attack: 0.008, lpFreq: 280 });
      this._playTone(ctx, { when: 0.04, duration: 0.24, type: 'triangle', freq: 138.6, freqEnd: 130.8, gain: 0.09 * gainScale, attack: 0.01, lpFreq: 520 });
    } else if (kind === 'treasure') {
      // Quick bright loot chime glint
      this._playTone(ctx, { when: 0.03, duration: 0.13, type: 'triangle', freq: 987.77, freqEnd: 1318.5, gain: 0.11 * gainScale, attack: 0.005, lpFreq: 3400 });
    } else if (kind === 'maiden') {
      // Gentle airy shimmer
      this._playTone(ctx, { when: 0.03, duration: 0.16, type: 'sine', freq: 659.25, freqEnd: 880, gain: 0.1 * gainScale, attack: 0.008, lpFreq: 2600 });
    }
  }

  cardHandSnap({ kind = 'path', isBoss = false } = {}) {
    const ctx = this._ready('cardHandSnap', 35);
    if (!ctx) return;
    // Soft crisp flick as the newly drawn card turns face-up into the player's hand
    this._playNoise(ctx, { duration: 0.04, filterType: 'bandpass', freq: 2100, freqEnd: 1150, q: 1.7, gain: 0.16 });
    this._playTone(ctx, {
      duration: 0.065,
      type: 'triangle',
      freq: isBoss ? 140 : kind === 'treasure' ? 520 : kind === 'maiden' ? 440 : 310,
      freqEnd: isBoss ? 88 : kind === 'treasure' ? 660 : kind === 'maiden' ? 554 : 210,
      gain: 0.12,
      attack: 0.003,
      lpFreq: 1800,
    });
  }

  partyMarchStep(stepIdx = 0, isDanger = false) {
    const ctx = this._ready('partyMarchStep', 70);
    if (!ctx) return;
    const alt = stepIdx % 2 === 0 ? 1 : 0.88;
    // Cozy wooden-pawn / boot-on-dirt step tap
    this._playTone(ctx, {
      duration: 0.055,
      type: 'triangle',
      freq: (isDanger ? 148 : 178) * alt,
      freqEnd: (isDanger ? 76 : 92) * alt,
      gain: 0.14,
      attack: 0.003,
      lpFreq: 680,
    });
    this._playNoise(ctx, {
      duration: 0.032,
      filterType: 'bandpass',
      freq: (isDanger ? 920 : 1200) * alt,
      freqEnd: 520,
      q: 1.8,
      gain: 0.11,
    });
  }

  partyArrive(isDanger = false) {
    const ctx = this._ready('partyArrive', 80);
    if (!ctx) return;
    // Soft lantern chime + settle as party reaches the next encounter card
    this._playTone(ctx, {
      duration: 0.11,
      type: 'triangle',
      freq: isDanger ? 330 : 440,
      freqEnd: isDanger ? 392 : 554.37,
      gain: 0.11,
      attack: 0.006,
      lpFreq: 2000,
    });
    this._playTone(ctx, {
      when: 0.055,
      duration: 0.14,
      type: 'sine',
      freq: isDanger ? 493.88 : 659.25,
      gain: 0.08,
      attack: 0.006,
      lpFreq: 2400,
    });
  }

  mapCardPlace({ faceUp = false, isBoss = false } = {}) {
    const ctx = this._ready('mapCardPlace', 40);
    if (!ctx) return;
    // Warm wooden playmat thump + crisp cardstock snap
    this._playTone(ctx, {
      duration: 0.135,
      type: 'triangle',
      freq: isBoss ? 145 : 185,
      freqEnd: isBoss ? 54 : 72,
      gain: isBoss ? 0.38 : 0.34,
      attack: 0.003,
      lpFreq: 760,
    });
    this._playNoise(ctx, {
      duration: 0.062,
      filterType: 'bandpass',
      freq: 1450,
      freqEnd: 560,
      q: 1.5,
      gain: 0.29,
    });
    this._playNoise(ctx, {
      when: 0.005,
      duration: 0.028,
      filterType: 'highpass',
      freq: 2700,
      q: 1.1,
      gain: 0.13,
    });
    if (isBoss) {
      // Ominous low sub-thump when a crimson Boss card back hits the road
      this._playTone(ctx, { when: 0.015, duration: 0.34, type: 'sine', freq: 86, freqEnd: 46, gain: 0.3, attack: 0.008, lpFreq: 260 });
      this._playTone(ctx, { when: 0.03, duration: 0.28, type: 'sawtooth', freq: 116.5, freqEnd: 110, gain: 0.08, attack: 0.012, lpFreq: 420 });
    } else if (faceUp) {
      // Subtle warm brass shimmer as the Leader's face-up card lands & turns
      this._playTone(ctx, { when: 0.045, duration: 0.16, type: 'triangle', freq: 440, freqEnd: 587.33, gain: 0.11, attack: 0.01, lpFreq: 1800 });
      this._playNoise(ctx, { when: 0.035, duration: 0.075, filterType: 'bandpass', freq: 1100, freqEnd: 2500, q: 1.5, gain: 0.12 });
    }
  }

  cardReveal() {
    const ctx = this._ready('cardReveal', 60);
    if (!ctx) return;
    this._playNoise(ctx, { duration: 0.11, filterType: 'bandpass', freq: 950, freqEnd: 2800, q: 1.4, gain: 0.2 });
    this._playTone(ctx, { when: 0.04, duration: 0.14, type: 'triangle', freq: 392, freqEnd: 523, gain: 0.13, attack: 0.01 });
  }

  vote() {
    const ctx = this._ready('vote', 45);
    if (!ctx) return;
    this._playTone(ctx, { duration: 0.08, type: 'triangle', freq: 290, freqEnd: 210, gain: 0.2, attack: 0.003 });
    this._playTone(ctx, { when: 0.035, duration: 0.1, type: 'sine', freq: 440, gain: 0.12, attack: 0.005 });
  }

  equip() {
    const ctx = this._ready('equip', 60);
    if (!ctx) return;
    this._playTone(ctx, { duration: 0.09, type: 'triangle', freq: 620, freqEnd: 880, gain: 0.16, attack: 0.004 });
    this._playTone(ctx, { when: 0.06, duration: 0.16, type: 'sine', freq: 1175, gain: 0.14, attack: 0.005 });
    this._playNoise(ctx, { duration: 0.04, filterType: 'highpass', freq: 2600, q: 1.2, gain: 0.1 });
  }

  campRescue() {
    const ctx = this._ready('campRescue', 80);
    if (!ctx) return;
    const notes = [392, 493.88, 587.33];
    notes.forEach((f, i) => {
      this._playTone(ctx, { when: i * 0.06, duration: 0.24, type: 'triangle', freq: f, gain: 0.14, attack: 0.01 });
    });
  }

  // ---------- DICE & PENDING INJURIES ----------

  // Helper: optional subtle stereo panning for tabletop spatial placement (-1..+1)
  _connectPanned(ctx, node, pan = 0) {
    if (pan && Math.abs(pan) > 0.01 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.65, Math.min(0.65, pan));
      node.connect(panner);
      panner.connect(this.master);
      return panner;
    }
    node.connect(this.master);
    return null;
  }

  // Crisp, dense acrylic/plastic tabletop die click (tight high-frequency transient, zero hollow bone ring)
  _scheduleResinClack(ctx, { when = 0, intensity = 0.75, pan = 0, pitchScale = 1.0, mutedInHand = false } = {}) {
    const t0 = ctx.currentTime + when;
    const v = Math.max(0.14, Math.min(1.0, intensity));
    const r = pitchScale * (0.93 + Math.random() * 0.14);
    const outBus = ctx.createGain();
    outBus.gain.value = 1.0;
    this._connectPanned(ctx, outBus, pan);

    // 1. Razor-short hard-plastic contact snap (bright high-band transient, 4-7ms decay)
    const snapSrc = ctx.createBufferSource();
    snapSrc.buffer = this._getNoiseBuffer(ctx);
    const snapHp = ctx.createBiquadFilter();
    snapHp.type = 'highpass';
    snapHp.frequency.setValueAtTime((mutedInHand ? 2600 : 3400) * r, t0);
    snapHp.Q.value = 0.8;
    const snapPeak = ctx.createBiquadFilter();
    snapPeak.type = 'bandpass';
    snapPeak.frequency.setValueAtTime((mutedInHand ? 4200 : 5800) * r, t0);
    snapPeak.Q.value = 1.25;
    const snapEnv = ctx.createGain();
    const snapDur = 0.0055 + v * 0.003;
    snapEnv.gain.setValueAtTime(0.0001, t0);
    snapEnv.gain.linearRampToValueAtTime((mutedInHand ? 0.24 : 0.44) * v, t0 + 0.00035);
    snapEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + snapDur);
    snapSrc.connect(snapHp);
    snapHp.connect(snapPeak);
    snapPeak.connect(snapEnv);
    snapEnv.connect(outBus);
    snapSrc.start(t0, Math.random() * 0.35, snapDur + 0.012);

    // 2. Tight, static solid-acrylic click modes (NO pitch droop, ultra-short 5-9ms damping!)
    const modes = [
      { freq: (mutedInHand ? 2650 : 3180) * r, dur: 0.0085, gain: (mutedInHand ? 0.08 : 0.15) * v },
      { freq: (mutedInHand ? 4150 : 4920) * r * (0.96 + Math.random() * 0.08), dur: 0.0068, gain: (mutedInHand ? 0.06 : 0.13) * v },
    ];
    if (!mutedInHand && v > 0.25) {
      modes.push({ freq: 7250 * r * (0.95 + Math.random() * 0.1), dur: 0.005, gain: 0.10 * v });
    }
    for (const m of modes) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(Math.min(12500, m.freq), t0);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(m.gain, t0 + 0.0003);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + m.dur);
      osc.connect(env);
      env.connect(outBus);
      osc.start(t0);
      osc.stop(t0 + m.dur + 0.006);
    }

    // 3. Compact dense-plastic click core (higher than hollow bone: ~1850-2200 Hz, ultra-brief 7ms)
    const coreSrc = ctx.createBufferSource();
    coreSrc.buffer = this._getNoiseBuffer(ctx);
    const coreFilter = ctx.createBiquadFilter();
    coreFilter.type = 'bandpass';
    coreFilter.frequency.setValueAtTime((mutedInHand ? 1750 : 2150) * r, t0);
    coreFilter.Q.value = 2.0;
    const coreEnv = ctx.createGain();
    const coreDur = 0.0075;
    coreEnv.gain.setValueAtTime(0.0001, t0);
    coreEnv.gain.linearRampToValueAtTime((mutedInHand ? 0.14 : 0.24) * v, t0 + 0.00045);
    coreEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + coreDur);
    coreSrc.connect(coreFilter);
    coreFilter.connect(coreEnv);
    coreEnv.connect(outBus);
    coreSrc.start(t0, Math.random() * 0.35, coreDur + 0.012);
  }

  // Real-time die-on-die collision clack (dense acrylic cubes clicking together)
  dieClack(intensity = 0.75, pan = 0) {
    const ctx = this._ready('dieClack', 16);
    if (!ctx) return;
    const v = Math.max(0.18, Math.min(1.0, intensity));
    const basePitch = 0.94 + Math.random() * 0.16;
    this._scheduleResinClack(ctx, { when: 0, intensity: v, pan, pitchScale: basePitch });

    // Subtle crisp corner double-tick ("tik-tik") on brisk hits
    if (v > 0.44 && Math.random() < 0.55) {
      const microDelay = 0.009 + Math.random() * 0.009;
      this._scheduleResinClack(ctx, {
        when: microDelay,
        intensity: v * (0.38 + Math.random() * 0.14),
        pan,
        pitchScale: basePitch * (1.05 + Math.random() * 0.09),
      });
    }
  }

  // Real-time acrylic die tapping the wooden tray rim (short damped thud + crisp plastic tick)
  dieWallBounce(intensity = 0.7, pan = 0) {
    const ctx = this._ready('dieWallBounce', 22);
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const v = Math.max(0.2, Math.min(1.0, intensity));
    const r = 0.92 + Math.random() * 0.16;
    const outBus = ctx.createGain();
    outBus.gain.value = 1.0;
    this._connectPanned(ctx, outBus, pan);

    // 1. Short muted rail thump (solid tray edge, NO hollow woodblock ring)
    const thumpOsc = ctx.createOscillator();
    thumpOsc.type = 'sine';
    thumpOsc.frequency.setValueAtTime(165 * r, t0);
    thumpOsc.frequency.exponentialRampToValueAtTime(98 * r, t0 + 0.018);
    const thumpEnv = ctx.createGain();
    thumpEnv.gain.setValueAtTime(0.0001, t0);
    thumpEnv.gain.linearRampToValueAtTime(0.18 * v, t0 + 0.001);
    thumpEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.020);
    thumpOsc.connect(thumpEnv);
    thumpEnv.connect(outBus);
    thumpOsc.start(t0);
    thumpOsc.stop(t0 + 0.026);

    // 2. Crisp plastic-on-wood edge click
    const tickSrc = ctx.createBufferSource();
    tickSrc.buffer = this._getNoiseBuffer(ctx);
    const tickFilter = ctx.createBiquadFilter();
    tickFilter.type = 'bandpass';
    tickFilter.frequency.setValueAtTime(3400 * r, t0);
    tickFilter.Q.value = 1.8;
    const tickEnv = ctx.createGain();
    tickEnv.gain.setValueAtTime(0.0001, t0);
    tickEnv.gain.linearRampToValueAtTime(0.24 * v, t0 + 0.0004);
    tickEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.0085);
    tickSrc.connect(tickFilter);
    tickFilter.connect(tickEnv);
    tickEnv.connect(outBus);
    tickSrc.start(t0, Math.random() * 0.35, 0.018);

    // 3. Subtle acrylic surface tick harmonic
    const clickOsc = ctx.createOscillator();
    clickOsc.type = 'sine';
    clickOsc.frequency.setValueAtTime(2950 * r, t0);
    const clickEnv = ctx.createGain();
    clickEnv.gain.setValueAtTime(0.0001, t0);
    clickEnv.gain.linearRampToValueAtTime(0.065 * v, t0 + 0.00035);
    clickEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.0075);
    clickOsc.connect(clickEnv);
    clickEnv.connect(outBus);
    clickOsc.start(t0);
    clickOsc.stop(t0 + 0.012);
  }

  // Real-time acrylic die bouncing on green baize felt (soft muted felt pat)
  dieFeltBounce(intensity = 0.55, pan = 0) {
    const ctx = this._ready('dieFeltBounce', 24);
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const v = Math.max(0.16, Math.min(1.0, intensity));
    const r = 0.92 + Math.random() * 0.16;
    const outBus = ctx.createGain();
    outBus.gain.value = 1.0;
    this._connectPanned(ctx, outBus, pan);

    // 1. Soft low felt-damped pat
    const thudOsc = ctx.createOscillator();
    thudOsc.type = 'sine';
    thudOsc.frequency.setValueAtTime(140 * r, t0);
    thudOsc.frequency.exponentialRampToValueAtTime(84 * r, t0 + 0.017);
    const thudEnv = ctx.createGain();
    thudEnv.gain.setValueAtTime(0.0001, t0);
    thudEnv.gain.linearRampToValueAtTime(0.15 * v, t0 + 0.0012);
    thudEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.019);
    thudOsc.connect(thudEnv);
    thudEnv.connect(outBus);
    thudOsc.start(t0);
    thudOsc.stop(t0 + 0.025);

    // 2. Soft baize-fabric contact tap (higher than bone, short & gentle)
    const feltSrc = ctx.createBufferSource();
    feltSrc.buffer = this._getNoiseBuffer(ctx);
    const feltFilter = ctx.createBiquadFilter();
    feltFilter.type = 'bandpass';
    feltFilter.frequency.setValueAtTime(1950 * r, t0);
    feltFilter.Q.value = 1.4;
    const feltEnv = ctx.createGain();
    feltEnv.gain.setValueAtTime(0.0001, t0);
    feltEnv.gain.linearRampToValueAtTime(0.095 * v, t0 + 0.0008);
    feltEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.010);
    feltSrc.connect(feltFilter);
    feltFilter.connect(feltEnv);
    feltEnv.connect(outBus);
    feltSrc.start(t0, Math.random() * 0.35, 0.020);
  }

  // Initial hand-cupped shake & toss release (live tray collisions carry the rest of the roll)
  diceRoll(count = 1, fast = false) {
    const ctx = this._ready('diceRoll', 70);
    if (!ctx) return;
    // Soft toss release brush
    this._playNoise(ctx, {
      when: 0,
      duration: fast ? 0.045 : 0.065,
      filterType: 'bandpass',
      freq: 1450,
      freqEnd: 2400,
      q: 1.2,
      gain: 0.065,
    });
    if (count >= 2) {
      // 2-3 crisp light plastic clicks as the dice leave the hand
      const handClicks = Math.min(3, count);
      const step = fast ? 0.024 : 0.036;
      for (let i = 0; i < handClicks; i++) {
        this._scheduleResinClack(ctx, {
          when: i * step + Math.random() * 0.008,
          intensity: 0.36 + Math.random() * 0.16,
          pan: 0.32,
          pitchScale: 0.96 + Math.random() * 0.12,
          mutedInHand: true,
        });
      }
    } else {
      // Single die toss click
      this._scheduleResinClack(ctx, {
        when: 0.008,
        intensity: 0.28,
        pan: 0.32,
        pitchScale: 1.0,
        mutedInHand: true,
      });
    }
  }

  dieLand(face) {
    const ctx = this._ready(`dieLand:${face}`, 32);
    if (!ctx) return;
    if (face === 'hit') {
      this._playTone(ctx, { duration: 0.14, type: 'triangle', freq: 740, freqEnd: 988, gain: 0.16, attack: 0.004 });
      this._playTone(ctx, { when: 0.02, duration: 0.18, type: 'sine', freq: 1480, gain: 0.09, attack: 0.004 });
    } else if (face === 'block') {
      this._playTone(ctx, { duration: 0.12, type: 'triangle', freq: 310, freqEnd: 420, gain: 0.18, attack: 0.004, lpFreq: 1800 });
      this._playNoise(ctx, { duration: 0.04, filterType: 'bandpass', freq: 1100, q: 3.0, gain: 0.14 });
    } else if (face === 'injury2') {
      this._playTone(ctx, { duration: 0.19, type: 'sawtooth', freq: 148, freqEnd: 74, gain: 0.18, attack: 0.005, lpFreq: 480 });
      this._playTone(ctx, { when: 0.055, duration: 0.18, type: 'sawtooth', freq: 130, freqEnd: 66, gain: 0.15, attack: 0.005, lpFreq: 440 });
      this._playNoise(ctx, { duration: 0.06, filterType: 'bandpass', freq: 620, q: 2.2, gain: 0.16 });
    } else if (face === 'injury') {
      this._playTone(ctx, { duration: 0.15, type: 'sawtooth', freq: 165, freqEnd: 92, gain: 0.15, attack: 0.005, lpFreq: 520 });
      this._playNoise(ctx, { duration: 0.045, filterType: 'bandpass', freq: 680, q: 2.5, gain: 0.14 });
    } else {
      this._playNoise(ctx, { duration: 0.028, filterType: 'bandpass', freq: 900, q: 3.5, gain: 0.11 });
    }
  }

  loadedDieFlip() {
    const ctx = this._ready('loadedDieFlip', 60);
    if (!ctx) return;
    this._playTone(ctx, { duration: 0.14, type: 'sine', freq: 587.33, freqEnd: 880, gain: 0.16, attack: 0.008 });
    this._playTone(ctx, { when: 0.07, duration: 0.22, type: 'triangle', freq: 1174.66, gain: 0.14, attack: 0.008 });
  }

  injuryLaunch() {
    const ctx = this._ready('injuryLaunch', 40);
    if (!ctx) return;
    this._playNoise(ctx, { duration: 0.09, filterType: 'bandpass', freq: 650, freqEnd: 1650, q: 2.2, gain: 0.14 });
    this._playTone(ctx, { duration: 0.08, type: 'sine', freq: 240, freqEnd: 380, gain: 0.07, attack: 0.006 });
  }

  injuryImpact() {
    const ctx = this._ready('injuryImpact', 35);
    if (!ctx) return;
    this._playTone(ctx, { duration: 0.14, type: 'triangle', freq: 155, freqEnd: 62, gain: 0.26, attack: 0.003, lpFreq: 650 });
    this._playNoise(ctx, { duration: 0.055, filterType: 'bandpass', freq: 820, freqEnd: 360, q: 1.8, gain: 0.2 });
  }

  shieldParry() {
    const ctx = this._ready('shieldParry', 50);
    if (!ctx) return;
    // 1. Solid shield boss thump on collision
    this._playTone(ctx, { duration: 0.11, type: 'triangle', freq: 270, freqEnd: 125, gain: 0.26, attack: 0.002, lpFreq: 1400 });
    // 2. Crisp steel-on-claw spark scrape
    this._playNoise(ctx, { duration: 0.075, filterType: 'highpass', freq: 2800, freqEnd: 6200, q: 2.2, gain: 0.24 });
    // 3. Inharmonic metallic parry clang + bright deflection ring
    const partials = [
      { freq: 1180, freqEnd: 1150, dur: 0.22, gain: 0.14, type: 'triangle' },
      { freq: 1840, freqEnd: 1890, dur: 0.28, gain: 0.11, type: 'sine' },
      { freq: 2760, freqEnd: 2690, dur: 0.24, gain: 0.09, type: 'sine' },
      { freq: 3680, freqEnd: 3560, dur: 0.16, gain: 0.06, type: 'sine' },
    ];
    partials.forEach((p, idx) => {
      this._playTone(ctx, {
        when: idx * 0.006,
        duration: p.dur,
        type: p.type,
        freq: p.freq,
        freqEnd: p.freqEnd,
        gain: p.gain,
        attack: 0.002,
        lpFreq: 6800,
      });
    });
  }

  classSpecialLaunch(classId = 'assassin') {
    const ctx = this._ready('classSpecialLaunch', 80);
    if (!ctx) return;
    if (classId === 'assassin') {
      // Razor-sharp blade unsheathe + shadow whoosh
      this._playNoise(ctx, { duration: 0.16, filterType: 'highpass', freq: 2400, freqEnd: 5200, q: 2.4, gain: 0.22 });
      this._playTone(ctx, { duration: 0.19, type: 'sawtooth', freq: 620, freqEnd: 1580, gain: 0.13, attack: 0.01, lpFreq: 4200 });
      this._playTone(ctx, { when: 0.05, duration: 0.22, type: 'sine', freq: 1860, freqEnd: 2480, gain: 0.1, attack: 0.01 });
    } else if (classId === 'black_mage' || classId === 'soulflayer' || classId === 'blue_mage') {
      // Arcane harmonic charge swell
      this._playTone(ctx, { duration: 0.24, type: 'triangle', freq: 260, freqEnd: 780, gain: 0.18, attack: 0.02, lpFreq: 3400 });
      this._playTone(ctx, { when: 0.04, duration: 0.22, type: 'sine', freq: 520, freqEnd: 1320, gain: 0.14, attack: 0.02 });
      this._playNoise(ctx, { duration: 0.18, filterType: 'bandpass', freq: 900, freqEnd: 3200, q: 3.0, gain: 0.16 });
    } else {
      // Oathbreaker / Veteran steel windup
      this._playTone(ctx, { duration: 0.18, type: 'sawtooth', freq: 195, freqEnd: 440, gain: 0.17, attack: 0.012, lpFreq: 1800 });
      this._playNoise(ctx, { duration: 0.14, filterType: 'bandpass', freq: 1200, freqEnd: 2400, q: 2.0, gain: 0.18 });
    }
  }

  classSpecialImpact(classId = 'assassin') {
    const ctx = this._ready('classSpecialImpact', 80);
    if (!ctx) return;
    if (classId === 'assassin') {
      // Lethal twin shadow-blade slash + sub-bass punch
      this._playTone(ctx, { duration: 0.22, type: 'triangle', freq: 150, freqEnd: 46, gain: 0.34, attack: 0.003, lpFreq: 520 });
      this._playNoise(ctx, { duration: 0.09, filterType: 'highpass', freq: 3100, freqEnd: 1200, q: 1.8, gain: 0.28 });
      this._playNoise(ctx, { when: 0.065, duration: 0.11, filterType: 'highpass', freq: 3600, freqEnd: 900, q: 2.0, gain: 0.25 });
      this._playTone(ctx, { when: 0.02, duration: 0.24, type: 'sine', freq: 1320, freqEnd: 880, gain: 0.12, attack: 0.004 });
    } else if (classId === 'black_mage' || classId === 'soulflayer' || classId === 'blue_mage') {
      // Booming arcane detonation + crystalline shimmer chord
      this._playTone(ctx, { duration: 0.32, type: 'sawtooth', freq: 130, freqEnd: 38, gain: 0.3, attack: 0.004, lpFreq: 480 });
      this._playNoise(ctx, { duration: 0.18, filterType: 'bandpass', freq: 1400, freqEnd: 320, q: 1.4, gain: 0.26 });
      const chord = classId === 'black_mage' ? [440, 622.25, 880] : [523.25, 783.99, 1046.5];
      chord.forEach((f, i) => {
        this._playTone(ctx, { when: 0.02 + i * 0.035, duration: 0.28, type: 'triangle', freq: f, freqEnd: f * 0.94, gain: 0.13, attack: 0.006 });
      });
    } else {
      // Heavy steel cleave + resonant brass impact
      this._playTone(ctx, { duration: 0.24, type: 'triangle', freq: 170, freqEnd: 52, gain: 0.32, attack: 0.003, lpFreq: 720 });
      this._playTone(ctx, { when: 0.015, duration: 0.22, type: 'sawtooth', freq: 349.23, freqEnd: 261.63, gain: 0.16, attack: 0.005, lpFreq: 2100 });
      this._playNoise(ctx, { duration: 0.1, filterType: 'bandpass', freq: 1600, freqEnd: 500, q: 1.8, gain: 0.24 });
    }
  }

  // ---------- COMBAT, EVENTS & OUTCOMES ----------

  battleStart() {
    const ctx = this._ready('battleStart', 200);
    if (!ctx) return;
    // Medieval brass fifth swell (D3 + A3)
    this._playTone(ctx, { duration: 0.44, type: 'sawtooth', freq: 146.83, gain: 0.14, attack: 0.04, lpFreq: 720 });
    this._playTone(ctx, { when: 0.05, duration: 0.42, type: 'sawtooth', freq: 220, gain: 0.12, attack: 0.05, lpFreq: 860 });
    this._playTone(ctx, { duration: 0.18, type: 'triangle', freq: 98, freqEnd: 65, gain: 0.2, attack: 0.008, lpFreq: 420 });
  }

  dragonBreath() {
    const ctx = this._ready('dragonBreath', 250);
    if (!ctx) return;

    const { white, pink, brown } = this._getDragonNoiseBuffers(ctx);
    const tNow = ctx.currentTime;

    // Dedicated sub-bus calibrated so Dragon Roar + Fire sits comfortably alongside enemyHit / playerDamage
    const breathBus = ctx.createGain();
    breathBus.gain.value = 0.48;
    breathBus.connect(this.master);

    // ---- PART 1: Gravelly Vocal-Tract Dragon Roar (0.00s -> 0.62s) ----
    {
      const t0 = tNow;
      const dur = 0.62;
      const pitchScale = 1.02;
      const intensity = 0.82;

      const v1 = ctx.createOscillator();
      v1.type = 'sawtooth';
      v1.frequency.setValueAtTime(76 * pitchScale, t0);
      v1.frequency.exponentialRampToValueAtTime(116 * pitchScale, t0 + 0.13);
      v1.frequency.exponentialRampToValueAtTime(84 * pitchScale, t0 + 0.42);
      v1.frequency.exponentialRampToValueAtTime(48 * pitchScale, t0 + dur);

      const v2 = ctx.createOscillator();
      v2.type = 'sawtooth';
      v2.frequency.setValueAtTime(57 * pitchScale, t0);
      v2.frequency.exponentialRampToValueAtTime(86 * pitchScale, t0 + 0.14);
      v2.frequency.exponentialRampToValueAtTime(38 * pitchScale, t0 + dur);

      // Vocal-cord FM growl rattle
      const growlLfo = ctx.createOscillator();
      growlLfo.type = 'triangle';
      growlLfo.frequency.setValueAtTime(31, t0);
      growlLfo.frequency.exponentialRampToValueAtTime(17, t0 + dur);
      const growlDepth = ctx.createGain();
      growlDepth.gain.setValueAtTime(38 * pitchScale, t0);
      growlDepth.gain.linearRampToValueAtTime(22 * pitchScale, t0 + dur);
      growlLfo.connect(growlDepth);
      growlDepth.connect(v1.frequency);
      growlDepth.connect(v2.frequency);

      // Chaotic brown-noise pitch jitter for organic animal rasp
      const jitterSrc = ctx.createBufferSource();
      jitterSrc.buffer = brown;
      const jitterLp = ctx.createBiquadFilter();
      jitterLp.type = 'lowpass';
      jitterLp.frequency.value = 65;
      const jitterGain = ctx.createGain();
      jitterGain.gain.value = 52 * pitchScale;
      jitterSrc.connect(jitterLp);
      jitterLp.connect(jitterGain);
      jitterGain.connect(v1.frequency);

      // Breath aspiration mixed into throat before saturation
      const breathSrc = ctx.createBufferSource();
      breathSrc.buffer = pink;
      const breathGain = ctx.createGain();
      breathGain.gain.setValueAtTime(0.01, t0);
      breathGain.gain.linearRampToValueAtTime(0.85, t0 + 0.11);
      breathGain.gain.exponentialRampToValueAtTime(0.2, t0 + dur);

      const throatBus = ctx.createGain();
      throatBus.gain.value = 0.65;
      const v1g = ctx.createGain();
      v1g.gain.value = 0.55;
      const v2g = ctx.createGain();
      v2g.gain.value = 0.48;
      v1.connect(v1g);
      v2.connect(v2g);
      v1g.connect(throatBus);
      v2g.connect(throatBus);
      breathSrc.connect(breathGain);
      breathGain.connect(throatBus);

      const shaper = ctx.createWaveShaper();
      shaper.curve = this._makeAsymDriveCurve(4.2, 0.22);
      shaper.oversample = '2x';
      throatBus.connect(shaper);

      const roarEnv = ctx.createGain();
      roarEnv.gain.setValueAtTime(0.001, t0);
      roarEnv.gain.linearRampToValueAtTime(0.86 * intensity, t0 + 0.085);
      roarEnv.gain.setValueAtTime(0.76 * intensity, t0 + dur * 0.52);
      roarEnv.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

      const amLfo = ctx.createOscillator();
      amLfo.type = 'sine';
      amLfo.frequency.setValueAtTime(28, t0);
      amLfo.frequency.linearRampToValueAtTime(16, t0 + dur);
      const amGain = ctx.createGain();
      amGain.gain.value = 0.14 * intensity;
      amLfo.connect(amGain);
      amGain.connect(roarEnv.gain);

      const formants = [
        { fStart: 310, fPeak: 510, fEnd: 230, q: 2.6, g: 0.72 },
        { fStart: 860, fPeak: 1380, fEnd: 620, q: 2.9, g: 0.54 },
        { fStart: 1950, fPeak: 2550, fEnd: 1350, q: 1.9, g: 0.24 },
      ];
      for (const fm of formants) {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(fm.fStart * pitchScale, t0);
        bp.frequency.exponentialRampToValueAtTime(fm.fPeak * pitchScale, t0 + 0.16);
        bp.frequency.exponentialRampToValueAtTime(fm.fEnd * pitchScale, t0 + dur);
        bp.Q.value = fm.q;
        const fg = ctx.createGain();
        fg.gain.value = fm.g;
        shaper.connect(bp);
        bp.connect(fg);
        fg.connect(roarEnv);
      }

      const subLp = ctx.createBiquadFilter();
      subLp.type = 'lowpass';
      subLp.frequency.value = 180;
      const subG = ctx.createGain();
      subG.gain.value = 0.45;
      shaper.connect(subLp);
      subLp.connect(subG);
      subG.connect(roarEnv);

      roarEnv.connect(breathBus);

      v1.start(t0);
      v1.stop(t0 + dur + 0.05);
      v2.start(t0);
      v2.stop(t0 + dur + 0.05);
      growlLfo.start(t0);
      growlLfo.stop(t0 + dur + 0.05);
      amLfo.start(t0);
      amLfo.stop(t0 + dur + 0.05);
      jitterSrc.start(t0, Math.random() * 0.4, dur + 0.05);
      jitterSrc.stop(t0 + dur + 0.06);
      breathSrc.start(t0, Math.random() * 0.4, dur + 0.05);
      breathSrc.stop(t0 + dur + 0.06);
    }

    // ---- PART 2: Billowing Turbulent Fire Breath Torrent (0.12s -> 1.10s) ----
    {
      const t0 = tNow + 0.12;
      const dur = 0.98;
      const intensity = 0.92;

      // Ignition "FOOM!" combustion bloom
      const foomSrc = ctx.createBufferSource();
      foomSrc.buffer = brown;
      const foomLp = ctx.createBiquadFilter();
      foomLp.type = 'lowpass';
      foomLp.frequency.setValueAtTime(620, t0);
      foomLp.frequency.exponentialRampToValueAtTime(95, t0 + 0.28);
      foomLp.Q.value = 1.6;
      const foomGain = ctx.createGain();
      foomGain.gain.setValueAtTime(0.001, t0);
      foomGain.gain.linearRampToValueAtTime(0.95 * intensity, t0 + 0.032);
      foomGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34);
      foomSrc.connect(foomLp);
      foomLp.connect(foomGain);
      foomGain.connect(breathBus);
      foomSrc.start(t0, Math.random() * 0.4, 0.38);
      foomSrc.stop(t0 + 0.4);

      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(98, t0);
      sub.frequency.exponentialRampToValueAtTime(34, t0 + 0.22);
      const subG = ctx.createGain();
      subG.gain.setValueAtTime(0.001, t0);
      subG.gain.linearRampToValueAtTime(0.42 * intensity, t0 + 0.015);
      subG.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
      sub.connect(subG);
      subG.connect(breathBus);
      sub.start(t0);
      sub.stop(t0 + 0.26);

      // Roaring billowing pink-noise flame stream with dual turbulence LFOs
      const jetSrc = ctx.createBufferSource();
      jetSrc.buffer = pink;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(320, t0);
      bp.frequency.exponentialRampToValueAtTime(1250, t0 + 0.16);
      bp.frequency.exponentialRampToValueAtTime(760, t0 + dur * 0.7);
      bp.frequency.exponentialRampToValueAtTime(280, t0 + dur);
      bp.Q.value = 0.72;

      const lfo1 = ctx.createOscillator();
      lfo1.type = 'triangle';
      lfo1.frequency.setValueAtTime(15.5, t0);
      lfo1.frequency.linearRampToValueAtTime(9.2, t0 + dur);
      const lfo1Depth = ctx.createGain();
      lfo1Depth.gain.value = 290;
      lfo1.connect(lfo1Depth);
      lfo1Depth.connect(bp.frequency);

      const lfo2 = ctx.createOscillator();
      lfo2.type = 'sine';
      lfo2.frequency.setValueAtTime(22.7, t0);
      const lfo2Amp = ctx.createGain();
      lfo2Amp.gain.value = 0.15 * intensity;

      const jetEnv = ctx.createGain();
      jetEnv.gain.setValueAtTime(0.001, t0);
      jetEnv.gain.linearRampToValueAtTime(0.74 * intensity, t0 + 0.08);
      jetEnv.gain.setValueAtTime(0.66 * intensity, t0 + dur * 0.58);
      jetEnv.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      lfo2.connect(lfo2Amp);
      lfo2Amp.connect(jetEnv.gain);

      const warmDrive = ctx.createWaveShaper();
      warmDrive.curve = this._makeAsymDriveCurve(2.2, 0.08);

      jetSrc.connect(bp);
      bp.connect(warmDrive);
      warmDrive.connect(jetEnv);
      jetEnv.connect(breathBus);

      jetSrc.start(t0, Math.random() * 0.5, dur + 0.05);
      jetSrc.stop(t0 + dur + 0.06);
      lfo1.start(t0);
      lfo1.stop(t0 + dur + 0.05);
      lfo2.start(t0);
      lfo2.stop(t0 + dur + 0.05);

      // Deep furnace roar bed
      const bedSrc = ctx.createBufferSource();
      bedSrc.buffer = brown;
      const bedLp = ctx.createBiquadFilter();
      bedLp.type = 'lowpass';
      bedLp.frequency.setValueAtTime(240, t0);
      bedLp.frequency.linearRampToValueAtTime(150, t0 + dur);
      const bedEnv = ctx.createGain();
      bedEnv.gain.setValueAtTime(0.001, t0);
      bedEnv.gain.linearRampToValueAtTime(0.64 * intensity, t0 + 0.07);
      bedEnv.gain.exponentialRampToValueAtTime(0.001, t0 + dur * 1.05);
      bedSrc.connect(bedLp);
      bedLp.connect(bedEnv);
      bedEnv.connect(breathBus);
      bedSrc.start(t0, Math.random() * 0.5, dur + 0.08);
      bedSrc.stop(t0 + dur + 0.1);

      // High-heat hiss & crackling embers
      const hissSrc = ctx.createBufferSource();
      hissSrc.buffer = white;
      const hissHp = ctx.createBiquadFilter();
      hissHp.type = 'bandpass';
      hissHp.frequency.setValueAtTime(2800, t0);
      hissHp.frequency.exponentialRampToValueAtTime(1400, t0 + dur);
      hissHp.Q.value = 0.9;
      const hissEnv = ctx.createGain();
      hissEnv.gain.setValueAtTime(0.001, t0 + 0.03);
      hissEnv.gain.linearRampToValueAtTime(0.2 * intensity, t0 + 0.12);
      hissEnv.gain.exponentialRampToValueAtTime(0.001, t0 + dur * 0.92);
      hissSrc.connect(hissHp);
      hissHp.connect(hissEnv);
      hissEnv.connect(breathBus);
      hissSrc.start(t0 + 0.03, Math.random() * 0.4, dur);
      hissSrc.stop(t0 + dur + 0.05);

      for (let k = 0; k < 10; k++) {
        const dt = 0.07 + (k / 10) * (dur * 0.82) + Math.random() * 0.04;
        const cSrc = ctx.createBufferSource();
        cSrc.buffer = white;
        const cF = ctx.createBiquadFilter();
        cF.type = 'bandpass';
        cF.frequency.value = 1800 + Math.random() * 2600;
        cF.Q.value = 2.4;
        const cG = ctx.createGain();
        const ct = t0 + dt;
        cG.gain.setValueAtTime(0.001, ct);
        cG.gain.linearRampToValueAtTime((0.11 + Math.random() * 0.13) * intensity, ct + 0.003);
        cG.gain.exponentialRampToValueAtTime(0.001, ct + 0.022 + Math.random() * 0.02);
        cSrc.connect(cF);
        cF.connect(cG);
        cG.connect(breathBus);
        cSrc.start(ct, Math.random() * 1.2, 0.05);
        cSrc.stop(ct + 0.06);
      }
    }
  }

  // Infinite Purity: radiant holy chime swell + crisp dice re-tumble sparkle
  purityReroll() {
    const ctx = this._ready('purityReroll', 220);
    if (!ctx) return;
    const notes = [587.33, 880, 1174.66, 1479.98];
    notes.forEach((f, i) => {
      this._playTone(ctx, { when: i * 0.045, duration: 0.44, type: 'sine', freq: f, gain: 0.11, attack: 0.015, lpFreq: 5200 });
      this._playTone(ctx, { when: i * 0.045 + 0.01, duration: 0.34, type: 'triangle', freq: f * 0.5, gain: 0.075, attack: 0.012, lpFreq: 2600 });
    });
    this._playNoise(ctx, { when: 0.04, duration: 0.28, filterType: 'bandpass', freq: 3400, freqEnd: 5600, q: 2.2, gain: 0.09 });
  }

  // Eternal Demon: resonant demonic sub-pulse + hollow dark corruption drain whoosh
  demonCorrupt() {
    const ctx = this._ready('demonCorrupt', 220);
    if (!ctx) return;
    this._playTone(ctx, { duration: 0.54, type: 'sawtooth', freq: 82, freqEnd: 41, gain: 0.19, attack: 0.025, lpFreq: 420 });
    this._playTone(ctx, { when: 0.03, duration: 0.48, type: 'triangle', freq: 116.54, freqEnd: 61.74, gain: 0.14, attack: 0.02, lpFreq: 560 });
    this._playNoise(ctx, { when: 0.04, duration: 0.52, filterType: 'bandpass', freq: 1050, freqEnd: 240, q: 1.4, gain: 0.22 });
    this._playCrunchBurst(ctx, { when: 0.08, duration: 0.18, drive: 4.0, filterType: 'bandpass', freq: 920, freqEnd: 260, q: 1.5, gain: 0.14 });
  }

  // Unjust Despot: heavy iron gavel slam + scattering coin / treasure confiscation sweep
  despotSeizure() {
    const ctx = this._ready('despotSeizure', 220);
    if (!ctx) return;
    // Iron gavel slam
    this._playTone(ctx, { duration: 0.22, type: 'triangle', freq: 148, freqEnd: 46, gain: 0.3, attack: 0.003, lpFreq: 640 });
    this._playCrunchBurst(ctx, { duration: 0.09, drive: 5.2, filterType: 'bandpass', freq: 1100, freqEnd: 320, q: 1.2, gain: 0.22 });
    // Confiscated gold/coins scattering
    const clinks = [2180, 2640, 3120, 2420, 2940];
    clinks.forEach((f, i) => {
      this._playTone(ctx, {
        when: 0.09 + i * 0.048,
        duration: 0.14,
        type: 'sine',
        freq: f,
        freqEnd: f * 0.94,
        gain: 0.09,
        attack: 0.002,
        lpFreq: 5400,
      });
    });
    this._playNoise(ctx, { when: 0.1, duration: 0.32, filterType: 'bandpass', freq: 2400, freqEnd: 900, q: 1.4, gain: 0.14 });
  }

  // Smarmy Vizir: mischievous arcane illusion swirl + crisp card-flip snap
  vizirClassFlip() {
    const ctx = this._ready('vizirClassFlip', 220);
    if (!ctx) return;
    const swirl = [440, 523.25, 659.25, 622.25, 493.88, 587.33];
    swirl.forEach((f, i) => {
      this._playTone(ctx, { when: i * 0.042, duration: 0.2, type: 'triangle', freq: f, gain: 0.11, attack: 0.006, lpFreq: 3200 });
    });
    this._playNoise(ctx, { when: 0.06, duration: 0.28, filterType: 'bandpass', freq: 1400, freqEnd: 3600, q: 2.0, gain: 0.12 });
    // Crisp card-flip snap
    this._playNoise(ctx, { when: 0.24, duration: 0.05, filterType: 'highpass', freq: 1800, freqEnd: 900, q: 1.6, gain: 0.2 });
    this._playTone(ctx, { when: 0.24, duration: 0.07, type: 'triangle', freq: 340, freqEnd: 160, gain: 0.16, attack: 0.002, lpFreq: 1200 });
  }

  // Voracious Wolves ('pack') & Dark Blue Dragon ('lightning'): paired twin-claw strike
  twinClawStrike(theme = 'pack') {
    const ctx = this._ready(`twinClaw_${theme}`, 70);
    if (!ctx) return;
    if (theme === 'lightning') {
      [0, 0.065].forEach(off => {
        this._playCrunchBurst(ctx, { when: off, duration: 0.085, drive: 6.0, filterType: 'highpass', freq: 2400, freqEnd: 950, q: 1.6, gain: 0.2 });
        this._playTone(ctx, { when: off, duration: 0.09, type: 'sawtooth', freq: 920, freqEnd: 240, gain: 0.11, attack: 0.002, lpFreq: 3400 });
      });
    } else {
      // Wolf double-rake snarl
      this._playTone(ctx, { duration: 0.16, type: 'sawtooth', freq: 145, freqEnd: 82, gain: 0.14, attack: 0.006, lpFreq: 580 });
      [0, 0.06].forEach(off => {
        this._playNoise(ctx, { when: off, duration: 0.075, filterType: 'bandpass', freq: 2200, freqEnd: 740, q: 1.4, gain: 0.2 });
      });
    }
  }

  // Black Dragon Dark / Necrolyte Light ('necrotic') & Spore Spewer ('spore_dark' / 'spore_light')
  favorShiftFx(theme = 'necrotic') {
    const ctx = this._ready(`favorShift_${theme}`, 90);
    if (!ctx) return;
    if (theme === 'spore_light') {
      this._playTone(ctx, { duration: 0.18, type: 'sine', freq: 440, freqEnd: 660, gain: 0.13, attack: 0.008 });
      this._playTone(ctx, { when: 0.06, duration: 0.22, type: 'triangle', freq: 659.25, freqEnd: 880, gain: 0.11, attack: 0.008 });
      this._playNoise(ctx, { duration: 0.09, filterType: 'bandpass', freq: 1800, freqEnd: 3200, q: 2.2, gain: 0.09 });
    } else if (theme === 'spore_dark') {
      this._playNoise(ctx, { duration: 0.14, filterType: 'bandpass', freq: 1450, freqEnd: 480, q: 1.8, gain: 0.16 });
      this._playTone(ctx, { when: 0.02, duration: 0.24, type: 'triangle', freq: 310, freqEnd: 155, gain: 0.14, attack: 0.006, lpFreq: 950 });
    } else {
      // Necrotic Favor drain
      this._playNoise(ctx, { duration: 0.22, filterType: 'bandpass', freq: 1200, freqEnd: 340, q: 1.6, gain: 0.16 });
      this._playTone(ctx, { duration: 0.28, type: 'sawtooth', freq: 196, freqEnd: 104, gain: 0.12, attack: 0.01, lpFreq: 680 });
    }
  }

  // Berserking Experiment: volatile ×2 electric-green overload burst on Class Special hit
  volatileOverload() {
    const ctx = this._ready('volatileOverload', 120);
    if (!ctx) return;
    this._playCrunchBurst(ctx, { duration: 0.14, drive: 7.0, filterType: 'bandpass', freq: 2600, freqEnd: 520, q: 1.3, gain: 0.26 });
    this._playTone(ctx, { duration: 0.18, type: 'sawtooth', freq: 640, freqEnd: 140, gain: 0.15, attack: 0.003, lpFreq: 3200 });
    this._playTone(ctx, { when: 0.055, duration: 0.16, type: 'square', freq: 880, freqEnd: 290, gain: 0.1, attack: 0.002, lpFreq: 2600 });
  }

  // Rabbit defeat: warm cascading emerald healing harp chime
  rabbitHeal() {
    const ctx = this._ready('rabbitHeal', 200);
    if (!ctx) return;
    const notes = [392, 493.88, 587.33, 783.99, 987.77];
    notes.forEach((f, i) => {
      this._playTone(ctx, { when: i * 0.055, duration: 0.34, type: 'sine', freq: f, gain: 0.12, attack: 0.01 });
    });
    this._playNoise(ctx, { when: 0.04, duration: 0.24, filterType: 'bandpass', freq: 3200, freqEnd: 5200, q: 2.5, gain: 0.06 });
  }

  // Angel / Warrior Princess Light Skip: heavenly blessing chord
  lightBlessing() {
    const ctx = this._ready('lightBlessing', 220);
    if (!ctx) return;
    const chord = [523.25, 659.25, 783.99, 1046.5, 1174.66];
    chord.forEach((f, i) => {
      this._playTone(ctx, { when: i * 0.05, duration: 0.52, type: 'sine', freq: f, gain: 0.105, attack: 0.02 });
    });
    this._playTone(ctx, { duration: 0.56, type: 'triangle', freq: 261.63, gain: 0.11, attack: 0.03, lpFreq: 1400 });
  }

  // Living Weapon / Warrior Princess defeat recruit
  enemyRecruit(slot = 'equipment') {
    const ctx = this._ready(`enemyRecruit_${slot}`, 180);
    if (!ctx) return;
    if (slot === 'equipment') {
      // Anvil / forged blade ring
      this._playTone(ctx, { duration: 0.34, type: 'triangle', freq: 1180, freqEnd: 1120, gain: 0.15, attack: 0.002, lpFreq: 4800 });
      this._playTone(ctx, { when: 0.01, duration: 0.28, type: 'sine', freq: 1760, freqEnd: 1720, gain: 0.1, attack: 0.002 });
      this._playNoise(ctx, { duration: 0.08, filterType: 'highpass', freq: 2200, freqEnd: 1200, q: 1.5, gain: 0.16 });
    } else {
      // Noble companion fanfare
      const notes = [587.33, 739.99, 880, 1174.66];
      notes.forEach((f, i) => {
        this._playTone(ctx, { when: i * 0.06, duration: 0.3, type: 'triangle', freq: f, gain: 0.12, attack: 0.008, lpFreq: 3400 });
      });
    }
  }

  enemyHit() {
    const ctx = this._ready('enemyHit', 80);
    if (!ctx) return;
    this._playNoise(ctx, { duration: 0.09, filterType: 'bandpass', freq: 2200, freqEnd: 650, q: 1.5, gain: 0.26 });
    this._playTone(ctx, { duration: 0.14, type: 'triangle', freq: 260, freqEnd: 88, gain: 0.24, attack: 0.003, lpFreq: 950 });
  }

  enemyHitBoosted(damage = 2, equipId = '') {
    const ctx = this._ready(`enemyHitBoosted:${equipId}`, 55);
    if (!ctx) return;
    const heavy = damage >= 3;
    const drive = heavy ? 7.5 : 5.2;

    // 1. Heavy crunchy impact core (wave-shaped grit + deeper punchy sub-thump)
    this._playCrunchBurst(ctx, {
      when: 0,
      duration: heavy ? 0.16 : 0.12,
      drive,
      filterType: 'bandpass',
      freq: heavy ? 1950 : 2300,
      freqEnd: 460,
      q: 1.4,
      gain: heavy ? 0.34 : 0.28,
    });
    this._playTone(ctx, {
      when: 0,
      duration: heavy ? 0.24 : 0.18,
      type: 'triangle',
      freq: heavy ? 210 : 240,
      freqEnd: heavy ? 54 : 68,
      gain: heavy ? 0.36 : 0.3,
      attack: 0.002,
      lpFreq: 980,
    });

    // 2. Signature equipment accent layer
    if (equipId === 'twin_blades') {
      // Crisp double-slash metallic zing + quick second crunch slice
      this._playTone(ctx, { when: 0.0, duration: 0.11, type: 'sawtooth', freq: 1180, freqEnd: 680, gain: 0.11, attack: 0.002, lpFreq: 3400 });
      this._playCrunchBurst(ctx, { when: 0.052, duration: 0.09, drive: 5.5, filterType: 'bandpass', freq: 2600, freqEnd: 740, q: 1.8, gain: 0.24 });
      this._playTone(ctx, { when: 0.055, duration: 0.14, type: 'sawtooth', freq: 1480, freqEnd: 840, gain: 0.12, attack: 0.002, lpFreq: 3800 });
    } else if (equipId === 'gun') {
      // Black-powder gunshot crack + punchy chest boom
      this._playCrunchBurst(ctx, { when: 0, duration: 0.14, drive: 8.5, filterType: 'highpass', freq: 1300, freqEnd: 380, q: 0.9, gain: 0.34 });
      this._playTone(ctx, { when: 0.005, duration: 0.22, type: 'sawtooth', freq: 165, freqEnd: 42, gain: 0.26, attack: 0.002, lpFreq: 520 });
    } else if (equipId === 'rapier') {
      // Razor-sharp silver thrust + bright piercing ring
      this._playTone(ctx, { when: 0.008, duration: 0.18, type: 'triangle', freq: 1760, freqEnd: 1320, gain: 0.14, attack: 0.002, lpFreq: 4600 });
      this._playTone(ctx, { when: 0.015, duration: 0.22, type: 'sine', freq: 2637, freqEnd: 2349, gain: 0.08, attack: 0.003, lpFreq: 5200 });
    } else if (equipId === 'phantom_kings_crooked_steel') {
      // Massive x3 arcane-steel cleave + dark-gold resonant bite
      this._playTone(ctx, { when: 0.01, duration: 0.26, type: 'sawtooth', freq: 440, freqEnd: 293.66, gain: 0.16, attack: 0.003, lpFreq: 2400 });
      this._playTone(ctx, { when: 0.035, duration: 0.3, type: 'triangle', freq: 659.25, freqEnd: 587.33, gain: 0.14, attack: 0.004, lpFreq: 3200 });
      this._playCrunchBurst(ctx, { when: 0.045, duration: 0.14, drive: 8.0, filterType: 'bandpass', freq: 1650, freqEnd: 360, q: 1.5, gain: 0.28 });
    } else {
      // Generic boosted crunch zing
      this._playTone(ctx, { when: 0.01, duration: 0.14, type: 'sawtooth', freq: 980, freqEnd: 540, gain: 0.11, attack: 0.003, lpFreq: 3000 });
    }
  }

  _synthDamageCrunch(ctx, damageAmount = 1, { isKo = false, totalDamage = null, whenOffset = 0, volScale = 1 } = {}) {
    const rawDmg = Math.max(1, Number(damageAmount) || 1);
    const total = Math.max(rawDmg, Number(totalDamage) || rawDmg);
    const tier = Math.min(5, rawDmg + (total > rawDmg ? 0.5 : 0) + (isKo ? 1.15 : 0));
    const drive = 3.0 + (tier - 1) * 3.3;
    const v = volScale;

    // 1. Balanced chest-thump sub-kick slam
    const kickStart = Math.max(115, 200 - (tier - 1) * 18);
    const kickEnd = Math.max(28, 52 - (tier - 1) * 6);
    const kickDur = 0.2 + Math.min(0.22, (tier - 1) * 0.052);
    this._playTone(ctx, {
      when: whenOffset,
      duration: kickDur,
      type: 'triangle',
      freq: kickStart,
      freqEnd: kickEnd,
      gain: Math.min(0.54, 0.37 + (tier - 1) * 0.048) * v,
      attack: 0.002,
      lpFreq: 840 + tier * 240,
    });

    // 2. Gritty descending "ouch / rend" sawtooth bite
    this._playTone(ctx, {
      when: whenOffset + 0.006,
      duration: 0.18 + Math.min(0.18, (tier - 1) * 0.044),
      type: 'sawtooth',
      freq: Math.max(150, 240 - (tier - 1) * 20),
      freqEnd: Math.max(42, 86 - (tier - 1) * 10),
      gain: Math.min(0.29, 0.16 + (tier - 1) * 0.036) * v,
      attack: 0.003,
      lpFreq: 1120 + tier * 300,
    });

    // 3. Broadband crunchy claw/armor crack (WaveShaper-saturated)
    this._playCrunchBurst(ctx, {
      when: whenOffset,
      duration: 0.1 + Math.min(0.11, (tier - 1) * 0.025),
      drive,
      filterType: 'bandpass',
      freq: 1520 + tier * 250,
      freqEnd: Math.max(240, 520 - tier * 55),
      q: 0.9,
      gain: Math.min(0.46, 0.29 + (tier - 1) * 0.048) * v,
    });

    // 4. Crisp high-presence claw rip transient
    this._playNoise(ctx, {
      when: whenOffset + 0.003,
      duration: 0.06 + Math.min(0.065, (tier - 1) * 0.016),
      filterType: 'highpass',
      freq: Math.max(1500, 2450 - tier * 210),
      freqEnd: 780,
      q: 1.25,
      gain: Math.min(0.32, 0.17 + (tier - 1) * 0.038) * v,
    });

    // 5. Secondary bone/armor splinter crunch for 2+ damage
    if (tier >= 1.8) {
      this._playCrunchBurst(ctx, {
        when: whenOffset + 0.036,
        duration: 0.11 + (tier - 1.8) * 0.022,
        drive: drive * 1.28,
        filterType: 'bandpass',
        freq: 2150 + tier * 210,
        freqEnd: 380,
        q: 1.05,
        gain: Math.min(0.42, 0.24 + (tier - 1.8) * 0.055) * v,
      });
    }

    // 6. Heavy splinter cascade + low square sub-crunch for 3+ damage or K.O.
    if (tier >= 2.8) {
      this._playCrunchBurst(ctx, {
        when: whenOffset + 0.074,
        duration: 0.14,
        drive: drive * 1.4,
        filterType: 'bandpass',
        freq: 1700,
        freqEnd: 220,
        q: 0.95,
        gain: Math.min(0.44, 0.28 + (tier - 2.8) * 0.058) * v,
      });
      this._playTone(ctx, {
        when: whenOffset + 0.018,
        duration: 0.28,
        type: 'square',
        freq: 96,
        freqEnd: 32,
        gain: Math.min(0.26, 0.16 + (tier - 2.8) * 0.038) * v,
        attack: 0.003,
        lpFreq: 500,
      });
    }

    // 7. K.O. shattering slam + death thud
    if (isKo) {
      this._playCrunchBurst(ctx, {
        when: whenOffset + 0.105,
        duration: 0.2,
        drive: 17,
        filterType: 'lowpass',
        freq: 2600,
        freqEnd: 170,
        q: 0.95,
        gain: 0.44 * v,
      });
      this._playTone(ctx, {
        when: whenOffset + 0.042,
        duration: 0.42,
        type: 'sawtooth',
        freq: 114,
        freqEnd: 32,
        gain: 0.28 * v,
        attack: 0.005,
        lpFreq: 440,
      });
    }
  }

  playerDamage(damageAmount = 1, { isKo = false, totalDamage = null } = {}) {
    const ctx = this._ready('playerDamage', 50);
    if (!ctx) return;
    this._synthDamageCrunch(ctx, damageAmount, { isKo, totalDamage, whenOffset: 0, volScale: 1 });
  }

  // Cohesive guard-break clash when a Shield die blocks part of the attack but unblocked damage still breaks through
  shieldBreakClash(damageAmount = 1, { isKo = false, totalDamage = null } = {}) {
    const ctx = this._ready('shieldBreakClash', 50);
    if (!ctx) return;
    // 1. Strained metallic shield-clash scrape & downward buckling clang (steel giving way!)
    this._playNoise(ctx, { when: 0, duration: 0.095, filterType: 'bandpass', freq: 3400, freqEnd: 1150, q: 2.0, gain: 0.24 });
    this._playCrunchBurst(ctx, { when: 0, duration: 0.08, drive: 5.5, filterType: 'highpass', freq: 1900, freqEnd: 680, q: 1.5, gain: 0.24 });
    const clashPartials = [
      { freq: 940, freqEnd: 540, dur: 0.18, gain: 0.15, type: 'sawtooth', lp: 2800 },
      { freq: 1490, freqEnd: 920, dur: 0.19, gain: 0.12, type: 'triangle', lp: 4200 },
      { freq: 2380, freqEnd: 1580, dur: 0.15, gain: 0.08, type: 'sine', lp: 5200 },
    ];
    clashPartials.forEach((p, idx) => {
      this._playTone(ctx, {
        when: idx * 0.007,
        duration: p.dur,
        type: p.type,
        freq: p.freq,
        freqEnd: p.freqEnd,
        gain: p.gain,
        attack: 0.002,
        lpFreq: p.lp,
      });
    });

    // 2. Breakthrough damage crunch seamlessly ripping past the buckled shield (+26ms)
    this._synthDamageCrunch(ctx, damageAmount, { isKo, totalDamage, whenOffset: 0.026, volScale: 0.94 });
  }

  enemyDefeated() {
    const ctx = this._ready('enemyDefeated', 180);
    if (!ctx) return;
    const notes = [293.66, 369.99, 440, 587.33];
    notes.forEach((f, i) => {
      this._playTone(ctx, { when: i * 0.075, duration: 0.28, type: 'triangle', freq: f, gain: 0.18, attack: 0.01, lpFreq: 2600 });
    });
  }

  heal() {
    const ctx = this._ready('heal', 90);
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((f, i) => {
      this._playTone(ctx, { when: i * 0.065, duration: 0.24, type: 'sine', freq: f, gain: 0.15, attack: 0.01 });
    });
  }

  witchAlert() {
    const ctx = this._ready('witchAlert', 200);
    if (!ctx) return;
    // Eerie tritone sting
    this._playTone(ctx, { duration: 0.34, type: 'sawtooth', freq: 246.94, freqEnd: 233.08, gain: 0.14, attack: 0.015, lpFreq: 1100 });
    this._playTone(ctx, { when: 0.05, duration: 0.36, type: 'sawtooth', freq: 349.23, freqEnd: 329.63, gain: 0.12, attack: 0.015, lpFreq: 1100 });
  }

  campPeek(isWitch = false) {
    const ctx = this._ready(`campPeek:${isWitch ? 'witch' : 'maiden'}`, 180);
    if (!ctx) return;
    if (isWitch) {
      // Suspenseful low cello swell + dissonant tritone/minor-2nd sting + eerie cold breath
      this._playTone(ctx, { when: 0, duration: 0.95, type: 'triangle', freq: 73.42, freqEnd: 69.3, gain: 0.18, attack: 0.06, lpFreq: 340 });
      this._playTone(ctx, { when: 0.03, duration: 0.88, type: 'sawtooth', freq: 146.83, freqEnd: 138.59, gain: 0.1, attack: 0.07, lpFreq: 560 });
      this._playTone(ctx, { when: 0.09, duration: 0.78, type: 'sawtooth', freq: 311.13, freqEnd: 302.0, gain: 0.095, attack: 0.03, lpFreq: 1150 });
      this._playTone(ctx, { when: 0.14, duration: 0.82, type: 'triangle', freq: 329.63, freqEnd: 318.0, gain: 0.085, attack: 0.04, lpFreq: 1300 });
      this._playNoise(ctx, { when: 0.04, duration: 0.42, filterType: 'bandpass', freq: 1550, freqEnd: 620, q: 2.6, gain: 0.055 });
    } else {
      // Light, relieving storybook harp/celesta chime for a safe Maiden
      const notes = [587.33, 739.99, 880.0, 1174.66];
      notes.forEach((f, i) => {
        const w = i * 0.065;
        const dur = i === notes.length - 1 ? 0.52 : 0.34;
        this._playTone(ctx, { when: w, duration: dur, type: 'sine', freq: f, gain: 0.12, attack: 0.008, lpFreq: 4200 });
        this._playTone(ctx, { when: w, duration: dur * 0.72, type: 'triangle', freq: f * 2, gain: 0.032, attack: 0.006, lpFreq: 4600 });
      });
    }
  }

  eventReveal(tone = 'neutral') {
    const ctx = this._ready(`eventReveal:${tone}`, 140);
    if (!ctx) return;
    if (tone === 'light' || tone === 'reward') {
      // Warm medieval harp-chime arpeggio
      const notes = [392.0, 493.88, 587.33, 783.99];
      notes.forEach((f, i) => {
        this._playTone(ctx, { when: i * 0.055, duration: 0.34, type: 'triangle', freq: f, gain: 0.14, attack: 0.01, lpFreq: 2800 });
      });
    } else if (tone === 'dark' || tone === 'danger') {
      // Low abbey bell + eerie minor third
      this._playTone(ctx, { duration: 0.42, type: 'triangle', freq: 196.0, freqEnd: 185.0, gain: 0.16, attack: 0.012, lpFreq: 1200 });
      this._playTone(ctx, { when: 0.07, duration: 0.38, type: 'sine', freq: 233.08, freqEnd: 220.0, gain: 0.13, attack: 0.015, lpFreq: 1400 });
    } else {
      // Crisp parchment chime
      this._playTone(ctx, { duration: 0.22, type: 'triangle', freq: 440, gain: 0.11, attack: 0.008, lpFreq: 2200 });
      this._playTone(ctx, { when: 0.06, duration: 0.26, type: 'sine', freq: 587.33, gain: 0.1, attack: 0.01 });
    }
  }

  seatPop(isNegative = false) {
    const ctx = this._ready(`seatPop:${isNegative ? 'n' : 'p'}`, 70);
    if (!ctx) return;
    if (isNegative) {
      this._playTone(ctx, { duration: 0.16, type: 'triangle', freq: 260, freqEnd: 195, gain: 0.09, attack: 0.008, lpFreq: 1100 });
    } else {
      this._playTone(ctx, { duration: 0.15, type: 'sine', freq: 520, freqEnd: 660, gain: 0.085, attack: 0.006, lpFreq: 2600 });
    }
  }

  victory() {
    const ctx = this._ready('victory', 400);
    if (!ctx) return;
    const notes = [293.66, 369.99, 440, 587.33, 739.99, 880];
    notes.forEach((f, i) => {
      this._playTone(ctx, { when: i * 0.09, duration: 0.45, type: 'triangle', freq: f, gain: 0.18, attack: 0.012, lpFreq: 3000 });
    });
  }

  defeat() {
    const ctx = this._ready('defeat', 400);
    if (!ctx) return;
    const notes = [293.66, 261.63, 233.08, 174.61];
    notes.forEach((f, i) => {
      this._playTone(ctx, { when: i * 0.14, duration: 0.46, type: 'triangle', freq: f, gain: 0.18, attack: 0.02, lpFreq: 1100 });
    });
  }

  storyCue(timbre = 'tyrant') {
    const ctx = this._ready(`story:${timbre}`, 90);
    if (!ctx) return;
    if (timbre === 'purity') {
      // Hollow, distant celestial harmonic chime for the silent seraph
      this._playTone(ctx, { duration: 0.95, type: 'sine', freq: 293.66, freqEnd: 291.0, gain: 0.085, attack: 0.06, lpFreq: 1400 });
      this._playTone(ctx, { when: 0.04, duration: 0.85, type: 'triangle', freq: 440.0, freqEnd: 436.0, gain: 0.055, attack: 0.08, lpFreq: 1200 });
    } else if (timbre === 'fiend') {
      // Low volcanic growl / ember swell
      this._playTone(ctx, { duration: 0.72, type: 'sawtooth', freq: 84, freqEnd: 64, gain: 0.08, attack: 0.05, lpFreq: 240 });
      this._playTone(ctx, { when: 0.03, duration: 0.65, type: 'triangle', freq: 56, freqEnd: 48, gain: 0.075, attack: 0.06, lpFreq: 190 });
    } else if (timbre === 'witch') {
      // Eerie witchy minor shimmer (C#5 -> C5 -> G4)
      this._playTone(ctx, { duration: 0.45, type: 'triangle', freq: 554.37, freqEnd: 523.25, gain: 0.085, attack: 0.02, lpFreq: 1900 });
      this._playTone(ctx, { when: 0.09, duration: 0.52, type: 'sine', freq: 392.0, freqEnd: 369.99, gain: 0.07, attack: 0.03, lpFreq: 1600 });
    } else if (timbre === 'companion_rowan') {
      // Grounded warm low acoustic fifth (D3 -> A3)
      this._playTone(ctx, { duration: 0.34, type: 'triangle', freq: 146.83, gain: 0.075, attack: 0.015, lpFreq: 950 });
      this._playTone(ctx, { when: 0.05, duration: 0.32, type: 'sine', freq: 220.0, gain: 0.055, attack: 0.02, lpFreq: 1200 });
    } else if (timbre === 'companion_elara') {
      // Clear harp-like chime (E4 -> B4)
      this._playTone(ctx, { duration: 0.32, type: 'sine', freq: 329.63, gain: 0.068, attack: 0.012, lpFreq: 1900 });
      this._playTone(ctx, { when: 0.06, duration: 0.36, type: 'triangle', freq: 493.88, gain: 0.05, attack: 0.015, lpFreq: 2100 });
    } else if (timbre === 'companion_thorne') {
      // Quick nimble pluck (G3 -> D4)
      this._playTone(ctx, { duration: 0.24, type: 'triangle', freq: 196.0, gain: 0.07, attack: 0.008, lpFreq: 1500 });
      this._playTone(ctx, { when: 0.05, duration: 0.26, type: 'triangle', freq: 293.66, gain: 0.055, attack: 0.01, lpFreq: 1700 });
    } else if (timbre === 'warrior_princess') {
      // Noble warm rising fifth chime (F4 -> C5)
      this._playTone(ctx, { duration: 0.36, type: 'triangle', freq: 349.23, gain: 0.078, attack: 0.015, lpFreq: 1900 });
      this._playTone(ctx, { when: 0.07, duration: 0.44, type: 'sine', freq: 523.25, gain: 0.065, attack: 0.02, lpFreq: 2200 });
    } else if (timbre === 'warrior_princess_sad') {
      // Soft wistful descending minor sigh (E4 -> C4 -> A3)
      this._playTone(ctx, { duration: 0.42, type: 'sine', freq: 329.63, freqEnd: 261.63, gain: 0.068, attack: 0.025, lpFreq: 1400 });
      this._playTone(ctx, { when: 0.14, duration: 0.56, type: 'triangle', freq: 220.0, freqEnd: 215.0, gain: 0.055, attack: 0.04, lpFreq: 1100 });
    } else if (timbre === 'companion_sad_soft') {
      // Gentle falling celesta/harp sigh (D5 -> A4)
      this._playTone(ctx, { duration: 0.36, type: 'sine', freq: 587.33, freqEnd: 523.25, gain: 0.052, attack: 0.018, lpFreq: 1800 });
      this._playTone(ctx, { when: 0.11, duration: 0.48, type: 'triangle', freq: 440.0, freqEnd: 432.0, gain: 0.042, attack: 0.03, lpFreq: 1300 });
    } else if (timbre === 'companion_sad_warm') {
      // Rueful warm muted acoustic step-down (G3 -> F3 -> D3)
      this._playTone(ctx, { duration: 0.34, type: 'triangle', freq: 196.0, freqEnd: 174.61, gain: 0.068, attack: 0.015, lpFreq: 1100 });
      this._playTone(ctx, { when: 0.12, duration: 0.46, type: 'sine', freq: 146.83, freqEnd: 142.0, gain: 0.055, attack: 0.03, lpFreq: 900 });
    } else if (timbre === 'companion_sad_mystic') {
      // Wistful arcane minor shimmer fade (Eb5 -> Bb4 -> G4)
      this._playTone(ctx, { duration: 0.4, type: 'sine', freq: 622.25, freqEnd: 466.16, gain: 0.054, attack: 0.025, lpFreq: 1900 });
      this._playTone(ctx, { when: 0.13, duration: 0.54, type: 'triangle', freq: 392.0, freqEnd: 384.0, gain: 0.048, attack: 0.04, lpFreq: 1500 });
    } else if (timbre === 'companion_sad_lute') {
      // Soft descending lute arpeggio (A4 -> F4 -> D4)
      this._playTone(ctx, { duration: 0.24, type: 'triangle', freq: 440.0, gain: 0.06, attack: 0.006, lpFreq: 1800 });
      this._playTone(ctx, { when: 0.09, duration: 0.28, type: 'triangle', freq: 349.23, gain: 0.052, attack: 0.006, lpFreq: 1500 });
      this._playTone(ctx, { when: 0.19, duration: 0.44, type: 'sine', freq: 293.66, freqEnd: 288.0, gain: 0.048, attack: 0.01, lpFreq: 1200 });
    } else if (timbre === 'companion_join_bright') {
      // Warm cheerful rising major triad chime (D5 -> F#5 -> A5)
      this._playTone(ctx, { duration: 0.26, type: 'sine', freq: 587.33, gain: 0.058, attack: 0.01, lpFreq: 2400 });
      this._playTone(ctx, { when: 0.07, duration: 0.34, type: 'triangle', freq: 739.99, gain: 0.048, attack: 0.012, lpFreq: 2600 });
      this._playTone(ctx, { when: 0.14, duration: 0.42, type: 'sine', freq: 880.0, gain: 0.045, attack: 0.015, lpFreq: 2800 });
    } else if (timbre === 'companion_join_lute') {
      // Upbeat Bardic rising lute arpeggio (D4 -> F#4 -> A4 -> D5)
      this._playTone(ctx, { duration: 0.2, type: 'triangle', freq: 293.66, gain: 0.062, attack: 0.005, lpFreq: 2000 });
      this._playTone(ctx, { when: 0.065, duration: 0.22, type: 'triangle', freq: 369.99, gain: 0.056, attack: 0.005, lpFreq: 2100 });
      this._playTone(ctx, { when: 0.13, duration: 0.26, type: 'triangle', freq: 440.0, gain: 0.054, attack: 0.005, lpFreq: 2200 });
      this._playTone(ctx, { when: 0.195, duration: 0.38, type: 'sine', freq: 587.33, gain: 0.05, attack: 0.008, lpFreq: 2500 });
    } else if (timbre === 'convergence_unison') {
      // Massive ominous 3-boss unison organ/brass chord + sub impact
      this._playTone(ctx, { duration: 1.65, type: 'sawtooth', freq: 73.42, freqEnd: 69.3, gain: 0.14, attack: 0.04, lpFreq: 380 });
      this._playTone(ctx, { when: 0.02, duration: 1.55, type: 'triangle', freq: 146.83, freqEnd: 144.0, gain: 0.14, attack: 0.03, lpFreq: 950 });
      this._playTone(ctx, { when: 0.05, duration: 1.45, type: 'sawtooth', freq: 220.0, freqEnd: 216.0, gain: 0.095, attack: 0.04, lpFreq: 1200 });
      this._playTone(ctx, { when: 0.08, duration: 1.5, type: 'sine', freq: 311.13, freqEnd: 304.0, gain: 0.085, attack: 0.06, lpFreq: 1800 });
    } else if (timbre === 'boss_shatter') {
      // Dramatic radiant shatter + descending dark resonance as a Boss falls
      this._playNoise(ctx, { duration: 0.32, gain: 0.14, hpFreq: 1600, lpFreq: 7500 });
      this._playTone(ctx, { duration: 0.9, type: 'sawtooth', freq: 146.83, freqEnd: 55.0, gain: 0.11, attack: 0.015, lpFreq: 520 });
      [587.33, 739.99, 880.0, 1174.66].forEach((f, i) => {
        this._playTone(ctx, { when: 0.06 + i * 0.065, duration: 0.48, type: 'triangle', freq: f, gain: 0.08, attack: 0.008, lpFreq: 3400 });
      });
    } else if (timbre === 'advance') {
      // Soft parchment rustle click
      this._playTone(ctx, { duration: 0.09, type: 'triangle', freq: 340, freqEnd: 220, gain: 0.045, attack: 0.005, lpFreq: 900 });
    } else {
      // Regal low brassy fifth for the crowned tyrant
      this._playTone(ctx, { duration: 0.68, type: 'triangle', freq: 110, freqEnd: 106, gain: 0.09, attack: 0.04, lpFreq: 380 });
      this._playTone(ctx, { when: 0.05, duration: 0.62, type: 'sine', freq: 164.81, freqEnd: 160.0, gain: 0.06, attack: 0.05, lpFreq: 500 });
    }
  }

  classPromote() {
    const ctx = this._ready('classPromote', 180);
    if (!ctx) return;
    // Heroic rising golden trumpet + harp shimmer when a class promotes
    const notes = [392.0, 493.88, 587.33, 783.99, 987.77];
    notes.forEach((f, i) => {
      this._playTone(ctx, { when: i * 0.055, duration: 0.36, type: 'triangle', freq: f, gain: 0.13, attack: 0.008, lpFreq: 3400 });
      this._playTone(ctx, { when: i * 0.055 + 0.015, duration: 0.3, type: 'sine', freq: f * 1.5, gain: 0.045, attack: 0.01, lpFreq: 4200 });
    });
  }

  shopBuy() {
    const ctx = this._ready('shopBuy', 100);
    if (!ctx) return;
    // Crisp coin clink + brass register chime
    this._playTone(ctx, { duration: 0.11, type: 'sine', freq: 1975.5, freqEnd: 2093.0, gain: 0.1, attack: 0.003, lpFreq: 5600 });
    this._playTone(ctx, { when: 0.055, duration: 0.22, type: 'sine', freq: 2637.0, freqEnd: 2600.0, gain: 0.095, attack: 0.003, lpFreq: 6000 });
    this._playTone(ctx, { when: 0.065, duration: 0.18, type: 'triangle', freq: 1318.5, gain: 0.06, attack: 0.004, lpFreq: 3600 });
  }

  useConsumable(id = 'potion') {
    const ctx = this._ready(`consumable:${id}`, 120);
    if (!ctx) return;
    if (id === 'potion') {
      // Bubbly herbal glug + warm restorative shimmer
      [330, 415, 523.25].forEach((f, i) => {
        this._playTone(ctx, { when: i * 0.065, duration: 0.12, type: 'sine', freq: f, freqEnd: f * 1.28, gain: 0.11, attack: 0.008, lpFreq: 2200 });
      });
      this._playTone(ctx, { when: 0.18, duration: 0.32, type: 'triangle', freq: 659.25, gain: 0.1, attack: 0.015, lpFreq: 3000 });
    } else if (id === 'rage_potion') {
      // Fiery crimson surge + low percussive snap
      this._playTone(ctx, { duration: 0.34, type: 'sawtooth', freq: 130, freqEnd: 260, gain: 0.12, attack: 0.02, lpFreq: 900 });
      this._playNoise(ctx, { when: 0.04, duration: 0.22, gain: 0.11, hpFreq: 700, lpFreq: 3200 });
    } else if (id === 'smoke_bomb') {
      // Soft explosive poof + airy shadow dissolve
      this._playTone(ctx, { duration: 0.12, type: 'sine', freq: 160, freqEnd: 58, gain: 0.16, attack: 0.004, lpFreq: 420 });
      this._playNoise(ctx, { when: 0.01, duration: 0.34, gain: 0.16, hpFreq: 380, lpFreq: 2600 });
    } else if (id === 'trick_room') {
      // Inverted arcane shimmer warp (descending-then-rising tritone)
      [622.25, 440.0, 587.33, 830.61].forEach((f, i) => {
        this._playTone(ctx, { when: i * 0.055, duration: 0.24, type: 'sine', freq: f, freqEnd: f * 0.96, gain: 0.095, attack: 0.008, lpFreq: 3400 });
      });
    } else if (id === 'bottled_favor') {
      // Bright radiant blessing arpeggio
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        this._playTone(ctx, { when: i * 0.05, duration: 0.34, type: 'sine', freq: f, gain: 0.1, attack: 0.008, lpFreq: 4200 });
      });
    } else if (id === 'wedding_ring') {
      // Romantic golden chapel bell triad
      [587.33, 739.99, 880.0, 1174.66].forEach((f, i) => {
        this._playTone(ctx, { when: i * 0.07, duration: 0.55, type: 'sine', freq: f, gain: 0.09, attack: 0.006, lpFreq: 4800 });
      });
    } else if (id === 'seekers_lantern') {
      // Brass latch click + piercing golden-white revealing beam chime
      this._playNoise(ctx, { duration: 0.04, gain: 0.09, hpFreq: 2200, lpFreq: 5800 });
      this._playTone(ctx, { when: 0.03, duration: 0.42, type: 'triangle', freq: 587.33, freqEnd: 880.0, gain: 0.11, attack: 0.012, lpFreq: 3600 });
      this._playTone(ctx, { when: 0.12, duration: 0.48, type: 'sine', freq: 1174.66, gain: 0.085, attack: 0.015, lpFreq: 4800 });
    } else {
      this._playTone(ctx, { duration: 0.2, type: 'triangle', freq: 480, freqEnd: 640, gain: 0.1, attack: 0.008, lpFreq: 2400 });
    }
  }

  evadeDodge() {
    const ctx = this._ready('evadeDodge', 100);
    if (!ctx) return;
    // Nimble cloak whoosh + swift airy zip
    this._playNoise(ctx, { duration: 0.19, gain: 0.14, hpFreq: 950, lpFreq: 4400 });
    this._playTone(ctx, { duration: 0.16, type: 'sine', freq: 540, freqEnd: 920, gain: 0.085, attack: 0.006, lpFreq: 3200 });
  }

  bossBattleStart() {
    const ctx = this._ready('bossBattleStart', 350);
    if (!ctx) return;
    // Deep dread brass horn + thunderous war drum impact
    this._playTone(ctx, { duration: 1.15, type: 'sawtooth', freq: 73.42, freqEnd: 69.3, gain: 0.15, attack: 0.03, lpFreq: 360 });
    this._playTone(ctx, { when: 0.03, duration: 1.0, type: 'triangle', freq: 146.83, freqEnd: 138.59, gain: 0.14, attack: 0.025, lpFreq: 840 });
    this._playTone(ctx, { when: 0.08, duration: 0.9, type: 'sawtooth', freq: 220.0, freqEnd: 207.65, gain: 0.09, attack: 0.03, lpFreq: 1200 });
    this._playTone(ctx, { when: 0.0, duration: 0.36, type: 'sine', freq: 115, freqEnd: 38, gain: 0.24, attack: 0.005, lpFreq: 320 });
  }

  campRevealBuild() {
    const ctx = this._ready('campRevealBuild', 220);
    if (!ctx) return;
    // Rising suspenseful harp sweep as all 4 Camp cards flip
    [293.66, 349.23, 440.0, 523.25, 659.25].forEach((f, i) => {
      this._playTone(ctx, { when: i * 0.065, duration: 0.38, type: 'triangle', freq: f, gain: 0.09, attack: 0.01, lpFreq: 2600 });
    });
  }

  campWipeRumble() {
    const ctx = this._ready('campWipeRumble', 250);
    if (!ctx) return;
    // Witch tritone sting + camp scatter rumble
    this._playTone(ctx, { duration: 0.55, type: 'sawtooth', freq: 155.56, freqEnd: 110.0, gain: 0.13, attack: 0.015, lpFreq: 580 });
    this._playTone(ctx, { when: 0.06, duration: 0.52, type: 'triangle', freq: 311.13, freqEnd: 220.0, gain: 0.11, attack: 0.015, lpFreq: 1200 });
    this._playNoise(ctx, { when: 0.08, duration: 0.34, gain: 0.14, hpFreq: 260, lpFreq: 1500 });
  }

  pauseToggle(paused = true) {
    const ctx = this._ready('pauseToggle', 80);
    if (!ctx) return;
    if (paused) {
      this._playTone(ctx, { duration: 0.12, type: 'triangle', freq: 440, freqEnd: 330, gain: 0.075, attack: 0.005, lpFreq: 1600 });
    } else {
      this._playTone(ctx, { duration: 0.12, type: 'triangle', freq: 330, freqEnd: 466.16, gain: 0.075, attack: 0.005, lpFreq: 1800 });
    }
  }

  convergenceToll(count = 1) {
    const ctx = this._ready(`convToll:${count}`, 220);
    if (!ctx) return;
    // Escalating ominous abbey bell + crimson dread tritone as 1/3 -> 2/3 -> 3/3 bosses converge
    const base = count >= 3 ? 98.0 : count === 2 ? 110.0 : 123.47;
    this._playTone(ctx, { duration: 1.15, type: 'sawtooth', freq: base, freqEnd: base * 0.92, gain: 0.11, attack: 0.03, lpFreq: 360 });
    this._playTone(ctx, { when: 0.04, duration: 1.05, type: 'triangle', freq: base * 2, freqEnd: base * 1.94, gain: 0.13, attack: 0.02, lpFreq: 900 });
    this._playTone(ctx, { when: 0.1, duration: 0.95, type: 'sine', freq: base * 2.828, freqEnd: base * 2.74, gain: 0.085, attack: 0.03, lpFreq: 1400 });
  }

  convergenceImpact() {
    const ctx = this._ready('convImpact', 120);
    if (!ctx) return;
    // Heavy wax-seal / stone-altar lock slam
    this._playTone(ctx, { duration: 0.28, type: 'sine', freq: 130, freqEnd: 46, gain: 0.22, attack: 0.004, lpFreq: 420 });
    this._playTone(ctx, { when: 0.015, duration: 0.22, type: 'triangle', freq: 210, freqEnd: 92, gain: 0.12, attack: 0.005, lpFreq: 750 });
  }

  warriorPrincessSlash() {
    const ctx = this._ready('wpSlash', 350);
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const noiseBuf = this._getNoiseBuffer(ctx);

    // Helper: steady-pitch inharmonic metallic partial (never glides -> never whistles)
    const steelPartial = (when, freq, dur, peakGain, type = 'sine', detune = 0) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0 + when);
      if (detune) osc.detune.setValueAtTime(detune, t0 + when);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0 + when);
      env.gain.linearRampToValueAtTime(peakGain, t0 + when + 0.0025);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + when + dur);
      osc.connect(env);
      env.connect(this.master);
      osc.start(t0 + when);
      osc.stop(t0 + when + dur + 0.02);
    };

    // 1. 0.16s-0.44s: Steel scabbard draw — noise exciting 4 fixed inharmonic resonant blade modes
    //    (sounds like steel scraping steel, zero whistling sine sweep)
    const drawDur = 0.28;
    const drawSrc = ctx.createBufferSource();
    drawSrc.buffer = noiseBuf;
    const drawEnv = ctx.createGain();
    drawEnv.gain.setValueAtTime(0.0001, t0 + 0.16);
    drawEnv.gain.linearRampToValueAtTime(0.95, t0 + 0.25);
    drawEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16 + drawDur);
    drawSrc.connect(drawEnv);

    const bladeModes = [
      { freq: 2780, q: 26, gain: 0.16 },
      { freq: 4190, q: 30, gain: 0.15 },
      { freq: 5840, q: 32, gain: 0.12 },
      { freq: 7920, q: 24, gain: 0.085 },
    ];
    bladeModes.forEach((m) => {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(m.freq * 0.97, t0 + 0.16);
      bp.frequency.linearRampToValueAtTime(m.freq * 1.02, t0 + 0.16 + drawDur);
      bp.Q.value = m.q;
      const g = ctx.createGain();
      g.gain.value = m.gain;
      drawEnv.connect(bp);
      bp.connect(g);
      g.connect(this.master);
    });
    drawSrc.start(t0 + 0.16, Math.random() * 0.15, drawDur + 0.03);
    drawSrc.stop(t0 + 0.16 + drawDur + 0.04);

    // Crisp dry steel-on-scabbard hiss + metallic tsuba latch "tink" at 0.18s
    this._playNoise(ctx, { when: 0.16, duration: 0.24, filterType: 'highpass', freq: 3800, freqEnd: 6800, q: 0.9, gain: 0.065 });
    [1490, 2310, 3420, 4870, 6510].forEach((f, i) => {
      steelPartial(0.18 + i * 0.003, f, 0.16 - i * 0.015, 0.038 - i * 0.005, i === 0 ? 'triangle' : 'sine');
    });

    // 2. 0.50s: Anime razor blade-tear whip ("ZASHHK!") — hard-clipped high-drive rip + crisp edge hiss
    this._playCrunchBurst(ctx, {
      when: 0.50,
      duration: 0.14,
      drive: 8.5,
      filterType: 'bandpass',
      freq: 7600,
      freqEnd: 520,
      q: 1.05,
      gain: 0.36,
    });
    this._playCrunchBurst(ctx, {
      when: 0.515,
      duration: 0.16,
      drive: 7.2,
      filterType: 'highpass',
      freq: 3600,
      freqEnd: 1100,
      q: 0.9,
      gain: 0.24,
    });

    // Hard-clipped FM metallic tear burst (classic anime steel-ripping-through-air crunch)
    const fmStart = t0 + 0.515;
    const fmDur = 0.135;
    const fmCar = ctx.createOscillator();
    const fmMod = ctx.createOscillator();
    const fmDepth = ctx.createGain();
    fmCar.type = 'sawtooth';
    fmMod.type = 'square';
    fmCar.frequency.setValueAtTime(920, fmStart);
    fmCar.frequency.exponentialRampToValueAtTime(210, fmStart + fmDur);
    fmMod.frequency.setValueAtTime(1430, fmStart);
    fmMod.frequency.exponentialRampToValueAtTime(410, fmStart + fmDur);
    fmDepth.gain.setValueAtTime(2600, fmStart);
    fmDepth.gain.exponentialRampToValueAtTime(140, fmStart + fmDur);
    const fmDrive = ctx.createWaveShaper();
    fmDrive.curve = this._getCrunchCurve(7.5);
    fmDrive.oversample = '2x';
    const fmHp = ctx.createBiquadFilter();
    fmHp.type = 'highpass';
    fmHp.frequency.value = 680;
    const fmEnv = ctx.createGain();
    fmEnv.gain.setValueAtTime(0.0001, fmStart);
    fmEnv.gain.linearRampToValueAtTime(0.24, fmStart + 0.004);
    fmEnv.gain.exponentialRampToValueAtTime(0.0001, fmStart + fmDur);
    fmMod.connect(fmDepth);
    fmDepth.connect(fmCar.frequency);
    fmCar.connect(fmDrive);
    fmDrive.connect(fmHp);
    fmHp.connect(fmEnv);
    fmEnv.connect(this.master);
    fmCar.start(fmStart);
    fmMod.start(fmStart);
    fmCar.stop(fmStart + fmDur + 0.02);
    fmMod.stop(fmStart + fmDur + 0.02);

    // 3. 0.555s: Heavy anime cleave snap (micro-double bite + saturated shockwave bass drop + razor steel tail)
    this._playCrunchBurst(ctx, {
      when: 0.552,
      duration: 0.11,
      drive: 9.0,
      filterType: 'bandpass',
      freq: 3400,
      freqEnd: 780,
      q: 1.25,
      gain: 0.34,
    });
    this._playNoise(ctx, {
      when: 0.555,
      duration: 0.24,
      filterType: 'highpass',
      freq: 4800,
      freqEnd: 2400,
      q: 0.75,
      gain: 0.15,
    });
    // Punchy anime crit-slash sub shockwave
    this._playTone(ctx, { when: 0.545, duration: 0.25, type: 'triangle', freq: 250, freqEnd: 38, gain: 0.32, attack: 0.0025, lpFreq: 520 });
    this._playTone(ctx, { when: 0.55, duration: 0.28, type: 'sine', freq: 142, freqEnd: 34, gain: 0.28, attack: 0.003, lpFreq: 260 });
    this._playCrunchBurst(ctx, { when: 0.555, duration: 0.12, drive: 5.8, filterType: 'lowpass', freq: 1650, freqEnd: 220, q: 0.95, gain: 0.25 });

    // Razor cold-steel anime after-ring (bright beating inharmonic partials)
    [
      { f: 1820, d: 0.28, g: 0.06, t: 'triangle' },
      { f: 2690, d: 0.36, g: 0.058, t: 'sine' },
      { f: 3890, d: 0.44, g: 0.056, t: 'sine' },
      { f: 3926, d: 0.42, g: 0.044, t: 'sine' },
      { f: 5240, d: 0.36, g: 0.046, t: 'sine' },
      { f: 7180, d: 0.28, g: 0.034, t: 'sine' },
      { f: 9240, d: 0.20, g: 0.022, t: 'sine' },
    ].forEach((p, idx) => {
      steelPartial(0.548 + idx * 0.002, p.f, p.d, p.g, p.t);
    });
  }
}

export const sfx = new SoundEngine();
