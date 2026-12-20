// Pathmaker Procedural Phase Music Engine (Web Audio API)
// Distinct medieval fantasy loops per game phase with smooth crossfades, shared reverb bus, and tab-visibility pause.

const STORAGE_KEY = 'pathmaker_music_muted';

// Musical frequencies (Hz) in D Dorian / D Minor / D Phrygian
const N = {
  D2: 73.42,
  E2: 82.41,
  F2: 87.31,
  G2: 98.0,
  A2: 110.0,
  Bb2: 116.54,
  B2: 123.47,
  C3: 130.81,
  D3: 146.83,
  Eb3: 155.56,
  E3: 164.81,
  F3: 174.61,
  Fs3: 185.0,
  G3: 196.0,
  A3: 220.0,
  Bb3: 233.08,
  B3: 246.94,
  C4: 261.63,
  Cs4: 277.18,
  D4: 293.66,
  Eb4: 311.13,
  E4: 329.63,
  F4: 349.23,
  Fs4: 369.99,
  G4: 392.0,
  A4: 440.0,
  Bb4: 466.16,
  B4: 493.88,
  C5: 523.25,
  Cs5: 554.37,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  Fs5: 739.99,
  G5: 783.99,
  A5: 880.0,
};

// Phase track definitions (16-step or 32-step patterns, 8th-note grid)
const TRACKS = {
  // Cozy tavern hearth & preparation (D Dorian, 78 BPM)
  lobby: {
    bpm: 78,
    steps: 32,
    padChords: {
      0: [N.D2, N.A2, N.F3],
      8: [N.C3, N.G3, N.E3],
      16: [N.G2, N.D3, N.B3],
      24: [N.A2, N.E3, N.C4],
    },
    harp: [
      N.D4, 0, N.A4, 0, N.F4, 0, N.A4, N.E4,
      N.C4, 0, N.G4, 0, N.E4, 0, N.G4, 0,
      N.G3, 0, N.D4, 0, N.B4, 0, N.A4, N.G4,
      N.A3, 0, N.E4, 0, N.C4, 0, N.E4, 0,
    ],
    flute: [
      0, 0, 0, 0, N.A4, 0, 0, N.G4,
      N.E4, 0, 0, 0, 0, 0, N.G4, 0,
      N.B4, 0, 0, N.A4, N.G4, 0, N.F4, 0,
      N.E4, 0, 0, 0, 0, 0, 0, 0,
    ],
    drum: null,
    bass: null,
  },

  // Prologue: Shadow Council — slow, ominous D Phrygian dark drones, abbey bells & spectral choir (58 BPM)
  prologue: {
    bpm: 58,
    steps: 32,
    darkDrone: {
      0: [N.D2, N.A2],
      8: [N.D2, N.Eb3],
      16: [N.D2, N.G2, N.Bb2],
      24: [N.A2, N.Eb3],
    },
    bell: [
      N.D3, 0, 0, 0, 0, 0, 0, 0,
      N.Eb3, 0, 0, 0, 0, 0, N.Bb2, 0,
      N.G3, 0, 0, 0, 0, 0, 0, 0,
      N.A3, 0, 0, 0, N.Eb3, 0, 0, 0,
    ],
    choir: [
      0, 0, N.A4, 0, 0, 0, N.Bb4, 0,
      0, 0, N.A4, 0, 0, 0, 0, 0,
      0, 0, N.G4, 0, 0, 0, N.F4, 0,
      N.E4, 0, 0, 0, N.Cs4, 0, 0, 0,
    ],
    harp: [
      N.D3, 0, 0, N.A3, 0, 0, N.F3, 0,
      N.Eb3, 0, 0, N.Bb3, 0, 0, N.G3, 0,
      N.D3, 0, 0, N.G3, 0, 0, N.Bb3, 0,
      N.A3, 0, 0, N.Eb4, 0, 0, N.Cs4, 0,
    ],
    drum: [
      'timpani', 0, 0, 0, 0, 0, 'soft', 0,
      0, 0, 0, 0, 0, 0, 0, 0,
      'timpani', 0, 0, 0, 0, 0, 'soft', 0,
      'timpani', 0, 0, 0, 'soft', 0, 0, 0,
    ],
  },

  // Placement: Candlelit map plotting — subtle, curious, tactical (D Dorian, 90 BPM)
  placement: {
    bpm: 90,
    steps: 32,
    padChords: {
      0: [N.D2, N.A2],
      16: [N.C3, N.G2],
    },
    harp: [
      N.D4, 0, N.F4, 0, N.A4, 0, N.F4, 0,
      N.E4, 0, N.G4, 0, N.C5, 0, N.G4, 0,
      N.C4, 0, N.E4, 0, N.G4, 0, N.B4, 0,
      N.A3, 0, N.E4, 0, N.G4, 0, N.E4, 0,
    ],
    flute: [
      0, 0, 0, 0, 0, 0, N.A4, 0,
      N.G4, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, N.B4, 0, N.A4, 0,
      N.G4, 0, N.E4, 0, 0, 0, 0, 0,
    ],
    drum: [
      'soft', 0, 0, 0, 0, 0, 'tick', 0,
      'soft', 0, 0, 0, 0, 0, 'tick', 0,
      'soft', 0, 0, 0, 0, 0, 'tick', 0,
      'soft', 0, 0, 0, 'tick', 0, 0, 0,
    ],
    bass: null,
  },

  // Voting: Crossroads Council — deliberate rhythmic tension (D Minor, 102 BPM)
  voting: {
    bpm: 102,
    steps: 16,
    padChords: {
      0: [N.D2, N.A2, N.F3],
      8: [N.Bb2, N.F3, N.D3],
    },
    harp: [
      N.D4, 0, N.A4, 0, N.F4, 0, N.E4, 0,
      N.Bb3, 0, N.F4, 0, N.A4, 0, N.G4, 0,
    ],
    flute: [
      0, 0, 0, 0, N.A4, 0, 0, 0,
      0, 0, 0, 0, N.G4, 0, N.E4, 0,
    ],
    bass: [
      N.D3, 0, N.D3, 0, N.A2, 0, N.A2, 0,
      N.Bb2, 0, N.Bb2, 0, N.A2, 0, N.C3, 0,
    ],
    drum: [
      'dum', 0, 0, 'tick', 'tak', 0, 'dum', 0,
      'dum', 0, 0, 'tick', 'tak', 0, 'tick', 0,
    ],
  },

  // Pathing: Into the Wilds — brisk adventurous march (D Dorian, 112 BPM)
  pathing: {
    bpm: 112,
    steps: 32,
    padChords: {
      0: [N.D2, N.A2, N.D3],
      8: [N.F2, N.C3, N.A3],
      16: [N.G2, N.D3, N.B3],
      24: [N.A2, N.E3, N.C4],
    },
    harp: [
      N.D4, N.A4, N.F4, N.A4, N.D4, N.A4, N.G4, N.F4,
      N.F4, N.C5, N.A4, N.C5, N.F4, N.C5, N.A4, N.G4,
      N.G4, N.D5, N.B4, N.D5, N.G4, N.D5, N.C5, N.B4,
      N.A4, N.E5, N.C5, N.E5, N.A4, N.G4, N.E4, N.G4,
    ],
    flute: [
      N.A4, 0, 0, N.B4, N.C5, 0, N.A4, 0,
      N.A4, 0, N.G4, 0, N.F4, 0, 0, 0,
      N.B4, 0, 0, N.C5, N.D5, 0, N.B4, 0,
      N.A4, 0, 0, 0, 0, 0, 0, 0,
    ],
    bass: [
      N.D3, 0, 0, N.D3, N.A2, 0, 0, 0,
      N.F2, 0, 0, N.F2, N.C3, 0, 0, 0,
      N.G2, 0, 0, N.G2, N.D3, 0, 0, 0,
      N.A2, 0, 0, N.A2, N.E2, 0, N.G2, 0,
    ],
    drum: [
      'dum', 0, 'tick', 0, 'tak', 0, 'dum', 'tick',
      'dum', 0, 'tick', 0, 'tak', 0, 'tick', 0,
      'dum', 0, 'tick', 0, 'tak', 0, 'dum', 'tick',
      'dum', 0, 'tak', 0, 'dum', 'tak', 'tick', 0,
    ],
  },

  // Battle: Steel & Dice — urgent combat drums, driving bass & brass stabs (D Minor, 134 BPM)
  battle: {
    bpm: 134,
    steps: 32,
    padChords: {
      0: [N.D2, N.A2],
      8: [N.Bb2, N.F2],
      16: [N.G2, N.D3],
      24: [N.A2, N.E2],
    },
    bass: [
      N.D2, N.D2, 0, N.D2, N.A2, 0, N.D2, 0,
      N.Bb2, N.Bb2, 0, N.Bb2, N.F2, 0, N.Bb2, 0,
      N.G2, N.G2, 0, N.G2, N.D3, 0, N.G2, 0,
      N.A2, N.A2, 0, N.A2, N.E2, 0, N.G2, N.A2,
    ],
    harp: [
      N.D4, N.F4, N.A4, N.F4, N.D4, N.F4, N.A4, N.D5,
      N.Bb3, N.D4, N.F4, N.D4, N.Bb3, N.D4, N.F4, N.A4,
      N.G3, N.Bb3, N.D4, N.Bb3, N.G3, N.Bb3, N.D4, N.G4,
      N.A3, N.Cs4, N.E4, N.Cs4, N.A3, N.E4, N.G4, N.E4,
    ],
    brass: [
      N.D4, 0, 0, 0, N.F4, 0, N.E4, 0,
      N.D4, 0, 0, 0, 0, 0, N.C4, 0,
      N.Bb3, 0, 0, 0, N.D4, 0, N.C4, 0,
      N.A3, 0, 0, 0, N.E4, 0, 0, 0,
    ],
    drum: [
      'timpani', 0, 'tick', 'dum', 'tak', 0, 'timpani', 'tick',
      'timpani', 0, 'tick', 'dum', 'tak', 0, 'dum', 'tak',
      'timpani', 0, 'tick', 'dum', 'tak', 0, 'timpani', 'tick',
      'timpani', 'dum', 'tak', 'dum', 'timpani', 'tak', 'dum', 'tak',
    ],
  },

  // Boss Battle: The Final Reckoning — dramatic Phrygian intensity (D Phrygian, 144 BPM)
  boss_battle: {
    bpm: 144,
    steps: 32,
    padChords: {
      0: [N.D2, N.A2, N.D3],
      8: [N.Eb3, N.Bb2, N.G2],
      16: [N.C3, N.G2, N.Eb3],
      24: [N.A2, N.E2, N.Cs4],
    },
    bass: [
      N.D2, N.D2, N.D2, 0, N.Eb3, 0, N.D2, N.A2,
      N.Eb3, N.Eb3, N.Bb2, 0, N.G2, 0, N.Bb2, N.Eb3,
      N.C3, N.C3, N.G2, 0, N.Bb2, 0, N.C3, N.G2,
      N.A2, N.A2, N.A2, 0, N.Bb2, 0, N.A2, N.E2,
    ],
    harp: [
      N.D4, N.A4, N.F4, N.A4, N.Eb4, N.A4, N.D4, N.A4,
      N.Eb4, N.Bb4, N.G4, N.Bb4, N.Eb4, N.Bb4, N.G4, N.F4,
      N.C4, N.G4, N.Eb4, N.G4, N.C4, N.G4, N.F4, N.Eb4,
      N.A3, N.E4, N.Cs4, N.E4, N.A4, N.G4, N.F4, N.E4,
    ],
    brass: [
      N.D4, 0, 0, N.Eb4, N.F4, 0, N.D4, 0,
      N.G4, 0, 0, N.F4, N.Eb4, 0, 0, 0,
      N.C4, 0, 0, N.D4, N.Eb4, 0, N.F4, 0,
      N.E4, 0, 0, 0, N.A4, 0, N.G4, 0,
    ],
    drum: [
      'timpani', 'tick', 'dum', 'timpani', 'tak', 'dum', 'timpani', 'tak',
      'timpani', 'tick', 'dum', 'timpani', 'tak', 'dum', 'tak', 'dum',
      'timpani', 'tick', 'dum', 'timpani', 'tak', 'dum', 'timpani', 'tak',
      'timpani', 'dum', 'tak', 'timpani', 'tak', 'dum', 'timpani', 'tak',
    ],
  },

  // Victory: Crown of Dawn — radiant D-Major triumphant fanfare (D -> G -> Bm -> A, 116 BPM)
  victory: {
    bpm: 116,
    steps: 32,
    padChords: {
      0: [N.D2, N.A2, N.Fs3],
      8: [N.G2, N.D3, N.B3],
      16: [N.B2, N.Fs3, N.D3],
      24: [N.A2, N.E3, N.Cs4],
    },
    bass: [
      N.D3, 0, 0, N.A2, N.D3, 0, N.Fs3, 0,
      N.G2, 0, 0, N.D3, N.G2, 0, N.B2, 0,
      N.B2, 0, 0, N.Fs3, N.B2, 0, N.D3, 0,
      N.A2, 0, 0, N.E3, N.A2, 0, N.Cs4, N.A2,
    ],
    harp: [
      N.D4, N.Fs4, N.A4, N.D5, N.Fs4, N.A4, N.D5, N.A4,
      N.G4, N.B4, N.D5, N.G5, N.D5, N.B4, N.G4, N.D5,
      N.B4, N.D5, N.Fs5, N.D5, N.B4, N.Fs4, N.D5, N.B4,
      N.A4, N.Cs5, N.E5, N.A5, N.E5, N.Cs5, N.A4, N.E5,
    ],
    brass: [
      N.D4, 0, N.Fs4, 0, N.A4, 0, 0, N.A4,
      N.B4, 0, 0, N.G4, N.D5, 0, 0, 0,
      N.D5, 0, N.B4, 0, N.Fs4, 0, 0, N.B4,
      N.Cs5, 0, N.A4, 0, N.E5, 0, N.Cs5, 0,
    ],
    flute: [
      N.Fs5, 0, 0, N.E5, N.D5, 0, N.A4, 0,
      N.B4, 0, N.D5, 0, N.G5, 0, N.Fs5, N.E5,
      N.Fs5, 0, 0, N.E5, N.D5, 0, N.B4, 0,
      N.Cs5, 0, N.E5, 0, N.A5, 0, N.E5, 0,
    ],
    drum: [
      'timpani', 0, 'tick', 'tak', 'dum', 0, 'tak', 'tick',
      'timpani', 0, 'tick', 'tak', 'dum', 0, 'tick', 0,
      'timpani', 0, 'tick', 'tak', 'dum', 0, 'tak', 'tick',
      'timpani', 'tick', 'dum', 'tak', 'timpani', 'tak', 'dum', 'tak',
    ],
  },

  // Defeat: Ashes of the Crossroads — somber D-minor elegy (Dm -> Bb -> Gm -> A7, 64 BPM)
  defeat: {
    bpm: 64,
    steps: 32,
    darkDrone: {
      0: [N.D2, N.A2],
      8: [N.Bb2 / 2, N.F2],
      16: [N.G2, N.D3],
      24: [N.A2, N.E3],
    },
    padChords: {
      0: [N.D2, N.F2, N.A2],
      8: [N.Bb2 / 2, N.D3, N.F3],
      16: [N.G2, N.Bb2, N.D3],
      24: [N.A2, N.Cs3 || 138.59, N.E3],
    },
    choir: [
      N.D3, 0, 0, 0, 0, 0, 0, 0,
      N.F3, 0, 0, 0, 0, 0, 0, 0,
      N.G3, 0, 0, 0, 0, 0, 0, 0,
      N.E3, 0, 0, 0, N.Cs4, 0, 0, 0,
    ],
    bell: [
      N.D4, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0,
      N.G3, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, N.A3, 0, 0, 0,
    ],
    harp: [
      N.D4, 0, N.A3, 0, N.F4, 0, N.E4, 0,
      N.D4, 0, N.Bb3, 0, N.F4, 0, N.D4, 0,
      N.Bb3, 0, N.G3, 0, N.D4, 0, N.C4, 0,
      N.A3, 0, N.E4, 0, N.Cs4, 0, 0, 0,
    ],
    flute: [
      0, 0, N.A4, 0, 0, N.G4, N.F4, 0,
      N.D4, 0, 0, 0, 0, 0, N.F4, 0,
      N.G4, 0, 0, N.F4, N.E4, 0, N.D4, 0,
      N.E4, 0, 0, 0, 0, 0, 0, 0,
    ],
  },
};

class MusicEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.reverbSend = null;
    this.noiseBuffer = null;
    this.muted = this._loadMuted();
    this.desiredPhase = 'lobby';
    this.activePhase = null;
    this.activeBus = null;
    this.stepIndex = 0;
    this.nextStepTime = 0;
    this.timerId = null;
    this.tabHidden = typeof document !== 'undefined' ? document.hidden : false;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        this.tabHidden = document.hidden;
        if (this.tabHidden) {
          this._suspendPlayback();
        } else if (!this.muted && this.desiredPhase) {
          this._resumePlayback();
        }
      });
    }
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

  getPhase() {
    return this.activePhase || this.desiredPhase;
  }

  setMuted(next) {
    this.muted = Boolean(next);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, this.muted ? '1' : '0');
      }
    } catch {}
    if (this.muted) {
      this._suspendPlayback();
    } else {
      this.unlock();
      this._resumePlayback();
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
        comp.threshold.value = -16;
        comp.knee.value = 20;
        comp.ratio.value = 5;
        comp.attack.value = 0.008;
        comp.release.value = 0.2;

        this.master = this.ctx.createGain();
        this.master.gain.value = 0.22;
        this.master.connect(comp);
        comp.connect(this.ctx.destination);

        // Warm chamber reverb / subtle echo bus
        const delay = this.ctx.createDelay(0.6);
        delay.delayTime.value = 0.24;
        const fb = this.ctx.createGain();
        fb.gain.value = 0.34;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1350;
        const wet = this.ctx.createGain();
        wet.gain.value = 0.28;

        this.reverbSend = this.ctx.createGain();
        this.reverbSend.gain.value = 1.0;
        this.reverbSend.connect(delay);
        delay.connect(lp);
        lp.connect(fb);
        fb.connect(delay);
        lp.connect(wet);
        wet.connect(this.master);
      } catch {
        this.ctx = null;
        return null;
      }
    }
    if (this.ctx.state === 'suspended' && !this.tabHidden) {
      this.ctx.resume().then(() => {
        if (!this.muted && !this.tabHidden && this.desiredPhase && !this.timerId) {
          this._startTrack(this.desiredPhase);
        }
      }).catch(() => {});
    }
    if (this.ctx.state === 'running' && !this.tabHidden && this.desiredPhase && !this.timerId) {
      this._startTrack(this.desiredPhase);
    }
    return this.ctx;
  }

  setPhase(phaseName) {
    // phaseName: 'lobby' | 'placement' | 'voting' | 'pathing' | 'battle' | 'boss_battle' | 'silent'
    const normalized = phaseName === 'silent' ? 'silent' : TRACKS[phaseName] ? phaseName : 'lobby';
    this.desiredPhase = normalized;
    if (this.muted || this.tabHidden) return;
    if (!this.ctx || this.ctx.state !== 'running') return;

    if (normalized === 'silent') {
      this._fadeOutActive(0.75);
      return;
    }
    if (this.activePhase === normalized && this.timerId) return;
    this._startTrack(normalized);
  }

  _suspendPlayback() {
    this._fadeOutActive(0.25);
  }

  _resumePlayback() {
    if (this.muted || this.tabHidden) return;
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this.desiredPhase && this.desiredPhase !== 'silent') {
      this._startTrack(this.desiredPhase);
    }
  }

  _fadeOutActive(fadeSec = 0.55) {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.activeBus && this.ctx) {
      const oldBus = this.activeBus;
      const t = this.ctx.currentTime;
      try {
        oldBus.gain.cancelScheduledValues(t);
        oldBus.gain.setValueAtTime(Math.max(0.0001, oldBus.gain.value), t);
        oldBus.gain.linearRampToValueAtTime(0.0001, t + fadeSec);
        setTimeout(() => {
          try {
            oldBus.disconnect();
          } catch {}
        }, Math.round((fadeSec + 0.15) * 1000));
      } catch {}
    }
    this.activeBus = null;
    this.activePhase = null;
  }

  _startTrack(phaseName) {
    const track = TRACKS[phaseName];
    if (!track || !this.ctx || this.ctx.state !== 'running') return;

    // Crossfade out previous track bus
    this._fadeOutActive(0.55);

    const bus = this.ctx.createGain();
    const t0 = this.ctx.currentTime;
    bus.gain.setValueAtTime(0.0001, t0);
    bus.gain.linearRampToValueAtTime(1.0, t0 + 0.55);
    bus.connect(this.master);
    if (this.reverbSend) bus.connect(this.reverbSend);

    this.activeBus = bus;
    this.activePhase = phaseName;
    this.stepIndex = 0;
    this.nextStepTime = t0 + 0.06;

    const scheduleAhead = () => {
      if (!this.ctx || this.ctx.state !== 'running' || !this.activeBus || this.activePhase !== phaseName) return;
      const stepDur = 60 / track.bpm / 2; // 8th-note grid
      const lookahead = 0.18;
      while (this.nextStepTime < this.ctx.currentTime + lookahead) {
        this._scheduleStep(track, this.stepIndex, this.nextStepTime, stepDur, bus);
        this.stepIndex = (this.stepIndex + 1) % track.steps;
        this.nextStepTime += stepDur;
      }
    };

    scheduleAhead();
    this.timerId = setInterval(scheduleAhead, 70);
  }

  _getNoiseBuffer() {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === this.ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(this.ctx.sampleRate * 0.4);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;
    return buf;
  }

  _scheduleStep(track, step, t, stepDur, bus) {
    // 1. Warm strings / drone pad on chord-change beats
    if (track.padChords && track.padChords[step]) {
      const chord = track.padChords[step];
      const padDur = stepDur * 8.2;
      for (const freq of chord) {
        this._playPadNote(freq, t, padDur, 0.065, bus);
      }
    }

    // 1b. Deep ominous bowed shadow drone (Prologue)
    if (track.darkDrone && track.darkDrone[step]) {
      const chord = track.darkDrone[step];
      const droneDur = stepDur * 8.4;
      for (const freq of chord) {
        this._playDarkDroneNote(freq, t, droneDur, 0.072, bus);
      }
    }

    // 1c. Distant abbey / funeral bell toll (Prologue)
    const bellFreq = track.bell?.[step];
    if (bellFreq) {
      this._playAbbeyBellNote(bellFreq, t, Math.min(2.8, stepDur * 5.2), 0.13, bus);
    }

    // 1d. Haunting spectral choir / glass harmonic (Prologue)
    const choirFreq = track.choir?.[step];
    if (choirFreq) {
      this._playWhisperChoirNote(choirFreq, t, stepDur * 3.6, 0.078, bus);
    }

    // 2. Plucked lute / harp
    const harpFreq = track.harp?.[step];
    if (harpFreq) {
      const harpGain = track.darkDrone ? 0.095 : 0.15;
      this._playHarpNote(harpFreq, t, Math.min(0.82, stepDur * 2.4), harpGain, bus);
    }

    // 3. Soft wooden flute melody
    const fluteFreq = track.flute?.[step];
    if (fluteFreq) {
      this._playFluteNote(fluteFreq, t, stepDur * 2.6, 0.11, bus);
    }

    // 4. Driving bass (Voting / Pathing / Battle / Boss)
    const bassFreq = track.bass?.[step];
    if (bassFreq) {
      this._playBassNote(bassFreq, t, stepDur * 1.15, 0.17, bus);
    }

    // 5. Combat brass stabs (Battle / Boss)
    const brassFreq = track.brass?.[step];
    if (brassFreq) {
      this._playBrassNote(brassFreq, t, stepDur * 2.1, 0.11, bus);
    }

    // 6. Medieval percussion (frame drum / war timpani)
    const hit = track.drum?.[step];
    if (hit) {
      this._playDrumHit(hit, t, bus);
    }
  }

  _playDarkDroneNote(freq, t, dur, gain, bus) {
    // Detuned dual bowed-contrabass sawtooth + sub-sine through slowly breathing dark lowpass
    const oscA = this.ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.setValueAtTime(freq, t);

    const oscB = this.ctx.createOscillator();
    oscB.type = 'sawtooth';
    oscB.frequency.setValueAtTime(freq * 0.995, t);

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq * 0.5, t);
    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.65, t);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.setValueAtTime(2.4, t);
    lp.frequency.setValueAtTime(150, t);
    lp.frequency.linearRampToValueAtTime(340, t + dur * 0.45);
    lp.frequency.exponentialRampToValueAtTime(140, t + dur);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + Math.min(0.65, dur * 0.28));
    env.gain.setValueAtTime(gain * 0.88, t + dur * 0.72);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    oscA.connect(lp);
    oscB.connect(lp);
    sub.connect(subGain);
    subGain.connect(lp);
    lp.connect(env);
    env.connect(bus);

    oscA.start(t);
    oscB.start(t);
    sub.start(t);
    oscA.stop(t + dur + 0.06);
    oscB.stop(t + dur + 0.06);
    sub.stop(t + dur + 0.06);
  }

  _playAbbeyBellNote(freq, t, dur, gain, bus) {
    // Dark cathedral bell: fundamental + characteristic minor-third partial (1.2x) + metallic overtone (2.4x)
    const partials = [
      { mult: 1.0, vol: 1.0, decay: dur },
      { mult: 1.2, vol: 0.48, decay: dur * 0.72 },
      { mult: 2.0, vol: 0.28, decay: dur * 0.52 },
      { mult: 2.4, vol: 0.16, decay: dur * 0.34 },
    ];
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1650, t);
    lp.frequency.exponentialRampToValueAtTime(420, t + dur);
    lp.connect(bus);

    for (const p of partials) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * p.mult, t);
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(gain * p.vol, t + 0.009);
      env.gain.exponentialRampToValueAtTime(0.0001, t + p.decay);
      osc.connect(env);
      env.connect(lp);
      osc.start(t);
      osc.stop(t + p.decay + 0.04);
    }
  }

  _playWhisperChoirNote(freq, t, dur, gain, bus) {
    // Hollow spectral choir swell with slow eerie vibrato
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);

    const osc5 = this.ctx.createOscillator();
    osc5.type = 'triangle';
    osc5.frequency.setValueAtTime(freq * 1.5, t);
    const g5 = this.ctx.createGain();
    g5.gain.setValueAtTime(0.14, t);

    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 3.4;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 3.2;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'lowpass';
    bp.frequency.setValueAtTime(1250, t);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + Math.min(0.42, dur * 0.32));
    env.gain.setValueAtTime(gain * 0.78, t + dur * 0.68);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(bp);
    osc5.connect(g5);
    g5.connect(bp);
    bp.connect(env);
    env.connect(bus);

    osc.start(t);
    osc5.start(t);
    lfo.start(t);
    osc.stop(t + dur + 0.05);
    osc5.stop(t + dur + 0.05);
    lfo.stop(t + dur + 0.05);
  }

  _playPadNote(freq, t, dur, gain, bus) {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(720, t);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + Math.min(0.32, dur * 0.25));
    env.gain.setValueAtTime(gain * 0.85, t + dur * 0.72);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(lp);
    lp.connect(env);
    env.connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.04);
  }

  _playHarpNote(freq, t, dur, gain, bus) {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, t);

    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.18, t);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2200, t);
    lp.frequency.exponentialRampToValueAtTime(620, t + dur);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(lp);
    osc2.connect(g2);
    g2.connect(lp);
    lp.connect(env);
    env.connect(bus);

    osc.start(t);
    osc2.start(t);
    osc.stop(t + dur + 0.04);
    osc2.stop(t + dur + 0.04);
  }

  _playFluteNote(freq, t, dur, gain, bus) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);

    // Subtle warm vibrato
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 5.2;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 2.6;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.055);
    env.gain.setValueAtTime(gain * 0.82, t + dur * 0.72);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(env);
    env.connect(bus);
    osc.start(t);
    lfo.start(t);
    osc.stop(t + dur + 0.04);
    lfo.stop(t + dur + 0.04);
  }

  _playBassNote(freq, t, dur, gain, bus) {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, t);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(lp);
    lp.connect(env);
    env.connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  _playBrassNote(freq, t, dur, gain, bus) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, t);
    lp.frequency.linearRampToValueAtTime(1250, t + Math.min(0.08, dur * 0.3));
    lp.frequency.exponentialRampToValueAtTime(540, t + dur);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.035);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(lp);
    lp.connect(env);
    env.connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.04);
  }

  _playDrumHit(kind, t, bus) {
    if (kind === 'timpani' || kind === 'dum' || kind === 'soft') {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      const f0 = kind === 'timpani' ? 128 : kind === 'dum' ? 142 : 118;
      const f1 = kind === 'timpani' ? 48 : 62;
      const dur = kind === 'timpani' ? 0.24 : 0.14;
      const vol = kind === 'timpani' ? 0.24 : kind === 'dum' ? 0.16 : 0.08;
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + dur);

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vol, t + 0.005);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(env);
      env.connect(bus);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    } else if (kind === 'tak' || kind === 'tick') {
      const src = this.ctx.createBufferSource();
      src.buffer = this._getNoiseBuffer();

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = kind === 'tak' ? 1450 : 2800;
      bp.Q.value = kind === 'tak' ? 2.2 : 3.5;

      const dur = kind === 'tak' ? 0.06 : 0.032;
      const vol = kind === 'tak' ? 0.12 : 0.055;

      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(vol, t + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      src.connect(bp);
      bp.connect(env);
      env.connect(bus);
      src.start(t, Math.random() * 0.1, dur + 0.02);
      src.stop(t + dur + 0.03);
    }
  }
}

export const music = new MusicEngine();
