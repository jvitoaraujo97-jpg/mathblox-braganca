export type BgmTheme = 'plaza' | 'race' | 'tower' | 'none';
export type EngineVehicleKind = 'car' | 'moto';

export interface AudioSettingsState {
  bgmEnabled: boolean;
  bgmVolume: number; // 0 to 100
  sfxEnabled: boolean;
  sfxVolume: number; // 0 to 100
  muted: boolean;
}

const STORAGE_KEY = 'mathblox_audio_settings';

const DEFAULT_SETTINGS: AudioSettingsState = {
  bgmEnabled: true,
  bgmVolume: 55,
  sfxEnabled: true,
  sfxVolume: 80,
  muted: false,
};

function loadInitialSettings(): AudioSettingsState {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      bgmEnabled:
        typeof parsed.bgmEnabled === 'boolean' ? parsed.bgmEnabled : DEFAULT_SETTINGS.bgmEnabled,
      bgmVolume:
        typeof parsed.bgmVolume === 'number'
          ? Math.max(0, Math.min(100, parsed.bgmVolume))
          : DEFAULT_SETTINGS.bgmVolume,
      sfxEnabled:
        typeof parsed.sfxEnabled === 'boolean' ? parsed.sfxEnabled : DEFAULT_SETTINGS.sfxEnabled,
      sfxVolume:
        typeof parsed.sfxVolume === 'number'
          ? Math.max(0, Math.min(100, parsed.sfxVolume))
          : DEFAULT_SETTINGS.sfxVolume,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_SETTINGS.muted,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private echoSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Continuous vehicle engine loop nodes (car / moto)
  private engineActive = false;
  private engineKind: EngineVehicleKind = 'car';
  private engineOscMain: OscillatorNode | null = null;
  private engineOscSub: OscillatorNode | null = null;
  private engineLfo: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Subtle Plaza / Orla ambience (breeze + distant bird chirp)
  private ambienceActive = false;
  private ambienceNoiseSrc: AudioBufferSourceNode | null = null;
  private ambienceGain: GainNode | null = null;
  private birdTimer: number | null = null;

  private settings: AudioSettingsState = loadInitialSettings();
  private listeners = new Set<(state: AudioSettingsState) => void>();

  private currentTheme: BgmTheme = 'none';
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmSpeedMultiplier = 1.0;
  private towerHighIntensity = false;

  private lastEngineTick = 0;
  private lastStepTick = 0;
  private coinComboCount = 0;
  private lastCoinMs = 0;
  private unlockBound = false;

  constructor() {
    if (typeof window !== 'undefined') {
      this.bindMobileUnlock();
    }
  }

  private bindMobileUnlock(): void {
    if (this.unlockBound) return;
    this.unlockBound = true;
    const unlock = () => {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      if (this.currentTheme !== 'none' && this.bgmTimer === null) {
        this.scheduleBgmLoop();
      }
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        this.stopEngineLoop();
        if (this.ctx && this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        }
      } else if (this.ctx && this.ctx.state === 'suspended' && !this.settings.muted) {
        this.ctx.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    document.addEventListener('visibilitychange', onVisibilityChange);
  }

  public get muted(): boolean {
    return this.settings.muted;
  }

  public set muted(val: boolean) {
    this.updateSettings({ muted: val });
  }

  public getSettings(): AudioSettingsState {
    return { ...this.settings };
  }

  public subscribe(listener: (state: AudioSettingsState) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSettings());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public updateSettings(partial: Partial<AudioSettingsState>): void {
    this.settings = {
      ...this.settings,
      ...partial,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage quota errors
    }
    this.syncGainNodes();
    if (this.settings.muted || !this.settings.sfxEnabled) {
      this.stopEngineLoop();
    }
    const snapshot = this.getSettings();
    this.listeners.forEach((fn) => fn(snapshot));
  }

  public toggleMuteAll(): boolean {
    const nextMuted = !this.settings.muted;
    this.updateSettings({ muted: nextMuted });
    return nextMuted;
  }

  private syncGainNodes(): void {
    if (!this.ctx || !this.bgmGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const effectiveBgm =
      this.settings.muted || !this.settings.bgmEnabled
        ? 0.0001
        : Math.max(0.0001, (this.settings.bgmVolume / 100) * 0.3);
    const effectiveSfx =
      this.settings.muted || !this.settings.sfxEnabled
        ? 0.0001
        : Math.max(0.0001, (this.settings.sfxVolume / 100) * 0.92);

    this.bgmGain.gain.setTargetAtTime(effectiveBgm, now, 0.03);
    this.sfxGain.gain.setTargetAtTime(effectiveSfx, now, 0.02);

    if (this.ambienceGain) {
      const ambLevel =
        this.settings.muted || !this.settings.sfxEnabled
          ? 0.0001
          : Math.max(0.0001, (this.settings.sfxVolume / 100) * 0.032);
      this.ambienceGain.gain.setTargetAtTime(ambLevel, now, 0.15);
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      // Master Mastering Chain: masterGain -> soft lowpass (12kHz) -> DynamicsCompressor -> destination
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.92, this.ctx.currentTime);

      this.masterFilter = this.ctx.createBiquadFilter();
      this.masterFilter.type = 'lowpass';
      this.masterFilter.frequency.setValueAtTime(12000, this.ctx.currentTime);
      this.masterFilter.Q.setValueAtTime(0.5, this.ctx.currentTime);

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(5, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.006, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.14, this.ctx.currentTime);

      this.masterGain.connect(this.masterFilter);
      this.masterFilter.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      this.bgmGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.bgmGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);

      // Subtle spatial echo bus (DelayNode 145ms + feedback 0.18 + warm lowpass 2800Hz)
      const delayNode = this.ctx.createDelay(0.5);
      delayNode.delayTime.setValueAtTime(0.145, this.ctx.currentTime);
      const echoFilter = this.ctx.createBiquadFilter();
      echoFilter.type = 'lowpass';
      echoFilter.frequency.setValueAtTime(2800, this.ctx.currentTime);
      const echoFeedback = this.ctx.createGain();
      echoFeedback.gain.setValueAtTime(0.18, this.ctx.currentTime);
      const echoWet = this.ctx.createGain();
      echoWet.gain.setValueAtTime(0.22, this.ctx.currentTime);

      this.echoSend = this.ctx.createGain();
      this.echoSend.gain.setValueAtTime(1.0, this.ctx.currentTime);
      this.echoSend.connect(delayNode);
      delayNode.connect(echoFilter);
      echoFilter.connect(echoFeedback);
      echoFeedback.connect(delayNode);
      echoFilter.connect(echoWet);
      echoWet.connect(this.sfxGain);

      this.syncGainNodes();

      // Reusable 2-second smooth pink-tinted white noise buffer for wind, breeze & percussion
      const sampleRate = this.ctx.sampleRate;
      const length = sampleRate * 2;
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.95 * b2 + white * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.25) * 0.9));
      }
      this.noiseBuffer = buffer;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  // ============================================================================
  // DYNAMIC PROCEDURAL BGM ENGINE (Praça Bragantina, Corrida 132 BPM, Torre)
  // ============================================================================

  public startBgm(theme: BgmTheme): void {
    if (this.currentTheme === theme && this.bgmTimer !== null) return;
    this.currentTheme = theme;
    this.bgmStep = 0;
    this.bgmSpeedMultiplier = 1.0;
    this.towerHighIntensity = false;

    if (this.bgmTimer !== null) {
      window.clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
    if (theme === 'none') return;
    this.scheduleBgmLoop();
  }

  public stopBgm(): void {
    this.currentTheme = 'none';
    if (this.bgmTimer !== null) {
      window.clearTimeout(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  public setBgmSpeedMultiplier(mult: number): void {
    this.bgmSpeedMultiplier = Math.max(0.75, Math.min(1.35, mult));
  }

  public setTowerIntensity(high: boolean): void {
    this.towerHighIntensity = high;
  }

  private scheduleBgmLoop(): void {
    if (this.currentTheme === 'none') return;

    let stepMs = 150;
    if (this.currentTheme === 'plaza') {
      stepMs = 138;
    } else if (this.currentTheme === 'race') {
      stepMs = Math.round(113 / this.bgmSpeedMultiplier);
    } else if (this.currentTheme === 'tower') {
      stepMs = this.towerHighIntensity ? 112 : 128;
    }

    this.playBgmStep(this.currentTheme, this.bgmStep);
    this.bgmStep = (this.bgmStep + 1) % 32;

    this.bgmTimer = window.setTimeout(() => {
      this.scheduleBgmLoop();
    }, stepMs);
  }

  private playBgmStep(theme: BgmTheme, step: number): void {
    if (this.settings.muted || !this.settings.bgmEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.bgmGain || ctx.state !== 'running') return;

    if (theme === 'plaza') {
      const marimbaScale = [
        523.25, 659.25, 783.99, 880.0, 1046.5, 880.0, 783.99, 659.25,
        587.33, 739.99, 880.0, 987.77, 1174.66, 987.77, 880.0, 739.99,
      ];
      const bassNotes = [130.81, 130.81, 196.0, 196.0, 146.83, 146.83, 196.0, 246.94];

      if (step % 2 === 0 || step % 8 === 3) {
        const note = marimbaScale[(step >> 1) % marimbaScale.length];
        this.playBgmOsc(note, note, 0.14, 'sine', 0.2);
        this.playBgmOsc(note * 2, note * 2, 0.055, 'triangle', 0.055);
      }
      if (step % 4 === 0) {
        const bNote = bassNotes[(step >> 2) % bassNotes.length];
        this.playBgmOsc(bNote, bNote, 0.22, 'triangle', 0.22);
      }
      if (step % 4 === 2) {
        this.playBgmNoise(0.032, 3400, 0.06);
      }
    } else if (theme === 'race') {
      const pitchShift = this.bgmSpeedMultiplier > 1.05 ? 1.06 : 1.0;
      const bassPattern = [
        110.0, 110.0, 220.0, 110.0, 130.81, 130.81, 261.63, 130.81,
        146.83, 146.83, 293.66, 146.83, 164.81, 164.81, 329.63, 196.0,
      ];
      const leadArp = [
        440.0, 523.25, 659.25, 880.0, 659.25, 523.25, 587.33, 659.25,
        523.25, 659.25, 783.99, 1046.5, 783.99, 659.25, 587.33, 783.99,
      ];

      if (step % 2 === 0) {
        const bFreq = bassPattern[(step >> 1) % bassPattern.length] * pitchShift;
        this.playBgmOsc(bFreq, bFreq * 0.98, 0.11, 'triangle', 0.18);
      }
      if (step % 2 === 1 || step % 4 === 0) {
        const lFreq = leadArp[step % leadArp.length] * pitchShift;
        this.playBgmOsc(lFreq, lFreq, 0.09, 'triangle', 0.12);
      }
      if (step % 4 === 0) {
        this.playBgmOsc(130, 40, 0.09, 'sine', 0.26);
      }
      if (step % 4 === 2) {
        this.playBgmNoise(0.028, 5200, 0.07);
      }
    } else if (theme === 'tower') {
      const transpose = this.towerHighIntensity ? 1.122 : 1.0;
      const arpNotes = [
        392.0, 493.88, 587.33, 783.99, 587.33, 493.88, 659.25, 587.33,
        349.23, 440.0, 523.25, 698.46, 523.25, 440.0, 587.33, 523.25,
      ];
      if (step % 2 === 0) {
        const freq = arpNotes[(step >> 1) % arpNotes.length] * transpose;
        this.playBgmOsc(freq, freq, 0.13, 'triangle', 0.18);
      }
      if (step % 4 === 0) {
        const root = (step < 16 ? 196.0 : 174.61) * transpose;
        this.playBgmOsc(root, root, 0.22, 'sine', 0.2);
      }
      if (this.towerHighIntensity && step % 2 === 1) {
        this.playBgmNoise(0.024, 4500, 0.05);
      }
    }
  }

  private playBgmOsc(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    gainVal: number
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.bgmGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), now + duration);
    }

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainVal, now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(env);
    env.connect(this.bgmGain);
    osc.start(now);
    osc.stop(now + duration + 0.015);
  }

  private playBgmNoise(duration: number, filterFreq: number, gainVal: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.bgmGain || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(filterFreq, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(gainVal, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.bgmGain);
    src.start(now);
    src.stop(now + duration);
  }

  // ============================================================================
  // SUBTLE PLAZA & ORLA AMBIENCE (Breeze + Distant Birds, 0.032 low volume)
  // ============================================================================

  public startPlazaAmbience(): void {
    if (this.ambienceActive) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;

    this.ambienceActive = true;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const lp = ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.setValueAtTime(420, ctx.currentTime);
    lp.Q.setValueAtTime(0.9, ctx.currentTime);

    const gain = ctx.createGain();
    const ambLevel =
      this.settings.muted || !this.settings.sfxEnabled
        ? 0.0001
        : Math.max(0.0001, (this.settings.sfxVolume / 100) * 0.032);
    gain.gain.setValueAtTime(ambLevel, ctx.currentTime);

    src.connect(lp);
    lp.connect(gain);
    gain.connect(this.masterGain);
    src.start();

    this.ambienceNoiseSrc = src;
    this.ambienceGain = gain;

    const scheduleBird = () => {
      if (!this.ambienceActive) return;
      const delayMs = 6500 + Math.random() * 8500;
      this.birdTimer = window.setTimeout(() => {
        if (!this.ambienceActive) return;
        if (this.canPlaySfx() && this.ctx && this.ctx.state === 'running') {
          this.playDistantBirdChirp();
        }
        scheduleBird();
      }, delayMs);
    };
    scheduleBird();
  }

  public stopPlazaAmbience(): void {
    this.ambienceActive = false;
    if (this.birdTimer !== null) {
      window.clearTimeout(this.birdTimer);
      this.birdTimer = null;
    }
    if (this.ambienceNoiseSrc) {
      try {
        this.ambienceNoiseSrc.stop();
        this.ambienceNoiseSrc.disconnect();
      } catch {
        // Already stopped
      }
      this.ambienceNoiseSrc = null;
    }
    if (this.ambienceGain) {
      try {
        this.ambienceGain.disconnect();
      } catch {
        // Ignore
      }
      this.ambienceGain = null;
    }
  }

  private playDistantBirdChirp(): void {
    const base = 2150 + Math.random() * 650;
    this.playTone(base, base * 1.24, 0.085, 'sine', 0.028, 0, true);
    this.playTone(base * 1.18, base * 0.94, 0.095, 'sine', 0.024, 0.11, true);
  }

  // ============================================================================
  // CONTINUOUS VEHICLE ENGINE LOOP (Car & Sport Motorcycle + Wheelie Boost)
  // ============================================================================

  public startEngineLoop(kind: EngineVehicleKind): void {
    if (this.engineActive && this.engineKind === kind) return;
    this.stopEngineLoop();
    if (!this.canPlaySfx()) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const isMoto = kind === 'moto';

    const mainOsc = ctx.createOscillator();
    mainOsc.type = isMoto ? 'sawtooth' : 'triangle';
    mainOsc.frequency.setValueAtTime(isMoto ? 96 : 58, now);

    const subOsc = ctx.createOscillator();
    subOsc.type = isMoto ? 'triangle' : 'sine';
    subOsc.frequency.setValueAtTime(isMoto ? 48 : 29, now);

    // Subtle pulsing modulation for realistic sport motorcycle exhaust rumble
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(isMoto ? 18 : 9, now);
    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(isMoto ? 6.5 : 2.2, now);
    lfo.connect(lfoGain);
    lfoGain.connect(mainOsc.frequency);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isMoto ? 420 : 240, now);
    filter.Q.setValueAtTime(isMoto ? 2.4 : 1.2, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(isMoto ? 0.045 : 0.038, now + 0.12);

    mainOsc.connect(filter);
    subOsc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    mainOsc.start(now);
    subOsc.start(now);
    lfo.start(now);

    this.engineActive = true;
    this.engineKind = kind;
    this.engineOscMain = mainOsc;
    this.engineOscSub = subOsc;
    this.engineLfo = lfo;
    this.engineFilter = filter;
    this.engineGain = gain;
  }

  public updateEngineSound(speedRatio: number, isWheelie = false): void {
    if (!this.engineActive || !this.ctx || !this.engineOscMain || !this.engineOscSub || !this.engineFilter || !this.engineGain) {
      return;
    }
    if (!this.canPlaySfx()) {
      this.stopEngineLoop();
      return;
    }

    const now = this.ctx.currentTime;
    const ratio = Math.max(0, Math.min(1.4, speedRatio));
    const isMoto = this.engineKind === 'moto';
    const wheelieRev = isWheelie && isMoto ? 1.38 : 1.0;

    const targetFreq = (isMoto ? 92 + ratio * 155 : 54 + ratio * 74) * wheelieRev;
    const targetFilter = (isMoto ? 380 + ratio * 920 : 220 + ratio * 420) * (isWheelie ? 1.35 : 1.0);
    const targetGain = isMoto
      ? 0.032 + ratio * 0.042 + (isWheelie ? 0.025 : 0)
      : 0.028 + ratio * 0.032;

    this.engineOscMain.frequency.setTargetAtTime(targetFreq, now, 0.05);
    this.engineOscSub.frequency.setTargetAtTime(targetFreq * 0.5, now, 0.05);
    if (this.engineLfo) {
      this.engineLfo.frequency.setTargetAtTime(
        (isMoto ? 16 + ratio * 22 : 8 + ratio * 10) * (isWheelie ? 1.25 : 1),
        now,
        0.06
      );
    }
    this.engineFilter.frequency.setTargetAtTime(targetFilter, now, 0.05);
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.06);
  }

  public playWheelieBoost(): void {
    if (!this.canPlaySfx()) return;
    this.playTone(135, 310, 0.24, 'sawtooth', 0.075, 0, false, 950);
    this.playFilteredNoiseSweep(0.2, 420, 1450, 0.09);
  }

  public playExhaustPop(): void {
    if (!this.canPlaySfx()) return;
    this.playTone(170, 58, 0.085, 'triangle', 0.11, 0, false, 600);
    this.playFilteredNoiseSweep(0.065, 680, 180, 0.08);
  }

  public stopEngineLoop(): void {
    if (!this.engineActive) return;
    this.engineActive = false;
    const stopNode = (node: OscillatorNode | null) => {
      if (!node) return;
      try {
        node.stop();
        node.disconnect();
      } catch {
        // Ignore already stopped
      }
    };
    stopNode(this.engineOscMain);
    stopNode(this.engineOscSub);
    stopNode(this.engineLfo);
    try {
      this.engineFilter?.disconnect();
      this.engineGain?.disconnect();
    } catch {
      // Ignore
    }
    this.engineOscMain = null;
    this.engineOscSub = null;
    this.engineLfo = null;
    this.engineFilter = null;
    this.engineGain = null;
  }

  // ============================================================================
  // POLISHED SOUND EFFECTS (SFX) ENGINE
  // ============================================================================

  private canPlaySfx(): boolean {
    return !this.settings.muted && this.settings.sfxEnabled && this.settings.sfxVolume > 0;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainVal = 0.14,
    delay = 0,
    withEcho = false,
    lowpassHz = 6500
  ): void {
    if (!this.canPlaySfx()) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, freqEnd), now + duration);
    }

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(lowpassHz, now);
    filter.Q.setValueAtTime(0.7, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + Math.min(0.016, duration * 0.22));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    if (withEcho && this.echoSend) {
      gain.connect(this.echoSend);
    }

    osc.start(now);
    osc.stop(now + duration + 0.025);
  }

  private playFilteredNoiseSweep(
    duration: number,
    freqStart: number,
    freqEnd: number,
    gainVal = 0.14
  ): void {
    if (!this.canPlaySfx()) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.0, now);
    filter.frequency.setValueAtTime(freqStart, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(90, freqEnd), now + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainVal, now + 0.024);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.sfxGain);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  // --- Modern Tactile UI Click ---

  playClick(): void {
    this.playTone(540, 260, 0.036, 'sine', 0.085, 0, false, 1900);
  }

  // --- Classic & Upgraded Gameplay SFX ---

  playJump(): void {
    this.playFilteredNoiseSweep(0.12, 320, 1280, 0.075);
    this.playTone(230, 480, 0.13, 'triangle', 0.11, 0, false, 2400);
  }

  playCoin(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastCoinMs < 1800) {
      this.coinComboCount = Math.min(8, this.coinComboCount + 1);
    } else {
      this.coinComboCount = 0;
    }
    this.lastCoinMs = nowMs;

    // Semitone pitch rise per combo step for rewarding chain pickups
    const mult = Math.pow(2, this.coinComboCount / 12);
    const n1 = 880 * mult; // A5 base
    const n2 = 1318.51 * mult; // E6 crystalline fifth

    this.playTone(n1, n1, 0.085, 'triangle', 0.11, 0, true, 5200);
    this.playTone(n2, n2, 0.22, 'sine', 0.12, 0.055, true, 6400);
    this.playTone(n2 * 1.5, n2 * 1.5, 0.14, 'sine', 0.045, 0.065, true, 7500);
  }

  playCheckpoint(): void {
    this.playTone(523.25, 523.25, 0.11, 'triangle', 0.11, 0, true, 4200);
    this.playTone(659.25, 659.25, 0.16, 'sine', 0.12, 0.07, true, 4800);
  }

  playCorrect(): void {
    // Warm major-triad fanfare (C5 - E5 - G5 - C6) with gentle shimmer
    this.playTone(523.25, 523.25, 0.14, 'triangle', 0.13, 0, true, 4600);
    this.playTone(659.25, 659.25, 0.15, 'triangle', 0.13, 0.075, true, 4800);
    this.playTone(783.99, 783.99, 0.18, 'triangle', 0.13, 0.15, true, 5200);
    this.playTone(1046.5, 1046.5, 0.34, 'sine', 0.15, 0.22, true, 6200);
    this.playTone(523.25, 523.25, 0.32, 'sine', 0.08, 0.22, true, 3200);
  }

  /** Soft, rounded low tone for wrong answer (never harsh or irritating) */
  playWrong(): void {
    this.playTone(230, 155, 0.22, 'triangle', 0.13, 0, false, 950);
    this.playTone(165, 118, 0.26, 'sine', 0.12, 0.09, false, 780);
  }

  playJumpPad(): void {
    this.playFilteredNoiseSweep(0.22, 340, 2100, 0.1);
    this.playTone(240, 780, 0.26, 'sine', 0.14, 0, true, 4200);
  }

  playTrapFall(): void {
    this.playTone(260, 115, 0.28, 'triangle', 0.12, 0, false, 1100);
    this.playTone(170, 82, 0.26, 'sine', 0.1, 0.12, false, 850);
  }

  playVictory(): void {
    this.playFinishFanfare();
  }

  // --- Race, Rally & Boat Dedicated SFX ---

  playCountdown(isGo = false): void {
    if (isGo) {
      this.playTone(783.99, 1046.5, 0.26, 'triangle', 0.15, 0, true, 5200);
      this.playTone(1318.51, 1318.51, 0.28, 'sine', 0.13, 0.04, true, 6000);
    } else {
      this.playTone(440, 440, 0.13, 'sine', 0.13, 0, false, 3200);
    }
  }

  playStepPulse(isTurbo = false): void {
    const nowMs = performance.now();
    const minInterval = isTurbo ? 145 : 220;
    if (nowMs - this.lastStepTick < minInterval) return;
    this.lastStepTick = nowMs;

    const pitch = isTurbo ? 165 : 125;
    this.playTone(pitch, 58, 0.042, 'sine', 0.045, 0, false, 850);
  }

  /** Legacy pulse-based engine purr (used in Kart Rally mode) */
  playKartEngine(speedRatio: number, isNitro = false): void {
    const nowMs = performance.now();
    if (nowMs - this.lastEngineTick < 95) return;
    this.lastEngineTick = nowMs;

    const clamped = Math.max(0.1, Math.min(1.6, speedRatio));
    const baseFreq = (isNitro ? 90 : 62) + clamped * 64;
    this.playTone(baseFreq, baseFreq * 1.03, 0.09, 'triangle', isNitro ? 0.048 : 0.032, 0, false, 780);
  }

  playGateProximity(): void {
    this.playTone(987.77, 1174.66, 0.12, 'sine', 0.095, 0, true, 4800);
    this.playTone(1479.98, 1479.98, 0.16, 'sine', 0.085, 0.065, true, 5400);
  }

  playTurboBoost(): void {
    this.playFilteredNoiseSweep(0.38, 420, 2600, 0.14);
    this.playTone(523.25, 659.25, 0.12, 'triangle', 0.13, 0, true, 4600);
    this.playTone(659.25, 783.99, 0.12, 'triangle', 0.13, 0.065, true, 4800);
    this.playTone(783.99, 1046.5, 0.14, 'triangle', 0.14, 0.13, true, 5200);
    this.playTone(1046.5, 1318.51, 0.28, 'sine', 0.15, 0.19, true, 6200);
  }

  playSlowdownHit(): void {
    this.playFilteredNoiseSweep(0.22, 680, 170, 0.11);
    this.playWrong();
  }

  playFinishFanfare(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.51];
    const times = [0, 0.09, 0.18, 0.28, 0.42, 0.54, 0.68];
    const durs = [0.11, 0.11, 0.11, 0.16, 0.11, 0.15, 0.45];
    notes.forEach((n, idx) => {
      this.playTone(n, n, durs[idx], 'triangle', 0.14, times[idx], true, 5600);
      if (idx >= 3) {
        this.playTone(n * 0.5, n * 0.5, durs[idx], 'sine', 0.09, times[idx], true, 2800);
      }
    });
  }

  playMemeFaSound(): void {
    if (!this.canPlaySfx()) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    const now = ctx.currentTime;
    const duration = 1.15;

    const brassFilter = ctx.createBiquadFilter();
    brassFilter.type = 'lowpass';
    brassFilter.Q.setValueAtTime(4.2, now);
    brassFilter.frequency.setValueAtTime(2100, now);
    brassFilter.frequency.exponentialRampToValueAtTime(260, now + duration);

    const masterEnv = ctx.createGain();
    masterEnv.gain.setValueAtTime(0.0001, now);
    masterEnv.gain.linearRampToValueAtTime(0.32, now + 0.018);
    masterEnv.gain.setValueAtTime(0.28, now + 0.22);
    masterEnv.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    brassFilter.connect(masterEnv);
    masterEnv.connect(this.sfxGain);

    const voices: { freq: number; type: OscillatorType; detune: number; dropRatio: number }[] = [
      { freq: 174.61, type: 'sawtooth', detune: -7, dropRatio: 0.72 },
      { freq: 349.23, type: 'sawtooth', detune: 7, dropRatio: 0.72 },
      { freq: 261.63, type: 'triangle', detune: 0, dropRatio: 0.72 },
      { freq: 87.31, type: 'triangle', detune: 0, dropRatio: 0.65 },
    ];

    for (const v of voices) {
      const osc = ctx.createOscillator();
      osc.type = v.type;
      osc.detune.setValueAtTime(v.detune, now);
      osc.frequency.setValueAtTime(v.freq, now);
      osc.frequency.setValueAtTime(v.freq, now + 0.25);
      osc.frequency.exponentialRampToValueAtTime(v.freq * v.dropRatio, now + duration);
      osc.connect(brassFilter);
      osc.start(now);
      osc.stop(now + duration + 0.03);
    }

    this.playFilteredNoiseSweep(0.2, 1100, 150, 0.16);
  }

  playMayorChime(): void {
    this.playTone(349.23, 349.23, 0.16, 'triangle', 0.13, 0, true, 4200);
    this.playTone(440.0, 440.0, 0.16, 'triangle', 0.13, 0.06, true, 4400);
    this.playTone(523.25, 523.25, 0.18, 'triangle', 0.14, 0.12, true, 4800);
    this.playTone(698.46, 698.46, 0.34, 'sine', 0.15, 0.18, true, 5600);
  }

  playKickBall(): void {
    this.playTone(165, 50, 0.14, 'sine', 0.22, 0, false, 1200);
    this.playFilteredNoiseSweep(0.085, 880, 240, 0.12);
  }

  playGoalCheer(): void {
    this.playFilteredNoiseSweep(0.95, 520, 1900, 0.18);
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((n, idx) => {
      this.playTone(n, n, 0.26, 'triangle', 0.13, idx * 0.07, true, 5200);
      this.playTone(n * 0.5, n * 0.5, 0.24, 'sine', 0.07, idx * 0.07, true, 2400);
    });
  }

  playLaserBeam(): void {
    this.playTone(1480, 240, 0.24, 'triangle', 0.13, 0, true, 4200);
  }

  playMeteorExplosion(): void {
    this.playFilteredNoiseSweep(0.42, 1100, 120, 0.2);
    this.playTone(130, 36, 0.34, 'triangle', 0.18, 0, false, 650);
  }

  playDuelBolt(): void {
    this.playTone(880, 1650, 0.11, 'triangle', 0.12, 0, true, 4800);
    this.playTone(1650, 360, 0.2, 'sine', 0.11, 0.085, true, 4200);
    this.playFilteredNoiseSweep(0.16, 2000, 560, 0.1);
  }

  /** Crisp wooden/plastic ratchet peg click as each slice passes the pointer */
  playWheelTick(pitchBoost = 1.0): void {
    const f = Math.min(2600, Math.max(600, 1280 * pitchBoost));
    this.playTone(f, f * 0.48, 0.032, 'triangle', 0.13, 0, false, 4800);
    this.playTone(f * 1.9, f * 0.9, 0.018, 'sine', 0.055, 0, false, 6400);
  }

  /** Celebratory wheel prize win fanfare */
  playWheelJackpot(isBigPrize = false): void {
    const notes = isBigPrize
      ? [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98]
      : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, n, 0.18 + idx * 0.03, 'triangle', 0.13, idx * 0.065, true, 6200);
      this.playTone(n * 0.5, n * 0.5, 0.2, 'sine', 0.075, idx * 0.065, true, 3000);
    });
  }

  /** Metal detector & Prop Hunt sonar ping (proximity 0 = far, 1 = very close) */
  playSonarBeep(proximity = 0.5): void {
    const p = Math.max(0, Math.min(1, proximity));
    const freq = 520 + p * 820;
    const dur = 0.11 - p * 0.045;
    this.playTone(freq, freq * 1.04, dur, 'sine', 0.075 + p * 0.045, 0, true, 5200);
  }

  /** Crisp mechanical padlock dial tumbler click */
  playDialClick(): void {
    this.playTone(940, 420, 0.028, 'triangle', 0.09, 0, false, 3600);
  }

  /** Prop Hunt smoke bomb & disguise morph poof */
  playSmokePoof(): void {
    this.playFilteredNoiseSweep(0.32, 1600, 260, 0.16);
    this.playTone(380, 740, 0.16, 'triangle', 0.1, 0, true, 4200);
  }

  /** Pirate treasure chest padlock unlock + golden coins burst */
  playChestUnlock(): void {
    this.playTone(440, 587.33, 0.09, 'triangle', 0.13, 0, false, 3800);
    this.playTone(587.33, 880, 0.11, 'triangle', 0.13, 0.08, true, 4800);
    this.playTone(880, 1174.66, 0.14, 'sine', 0.14, 0.16, true, 5800);
    this.playTone(1318.51, 1567.98, 0.34, 'sine', 0.15, 0.24, true, 6600);
  }

  /** Light hollow plastic/metal knock when knocking cones, stools, tables or trash bins */
  playPropBump(intensity = 1.0): void {
    const scale = Math.max(0.45, Math.min(1.2, intensity));
    this.playTone(290 * scale, 115, 0.095, 'triangle', 0.12 * scale, 0, false, 1800);
    this.playTone(520 * scale, 210, 0.065, 'sine', 0.065 * scale, 0.012, false, 2400);
    this.playFilteredNoiseSweep(0.06, 920, 260, 0.07 * scale);
  }

  /** Ascending combat Level Up fanfare (C5 -> E5 -> G5 -> B5 -> C6) */
  playLevelUp(): void {
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.01, 0.16 + idx * 0.03, 'triangle', 0.14, idx * 0.055, true, 6400);
      this.playTone(n * 0.5, n * 0.5, 0.18, 'sine', 0.08, idx * 0.055, true, 3200);
    });
  }

  /** Dispersor Caeté close-range 3-pellet burst shot */
  playScatterShot(): void {
    this.playFilteredNoiseSweep(0.16, 1800, 220, 0.18);
    this.playTone(320, 110, 0.14, 'sawtooth', 0.13, 0, false, 1600);
    this.playTone(560, 190, 0.1, 'triangle', 0.09, 0.02, false, 2400);
  }

  /** Sniper Laser crisp high-energy beam */
  playSniperLaser(): void {
    this.playTone(2200, 520, 0.22, 'sawtooth', 0.12, 0, true, 6800);
    this.playTone(1480, 1860, 0.09, 'sine', 0.1, 0, true, 7200);
  }

  /** Plasma Cannon heavy energetic launch + resonance */
  playPlasmaCannon(): void {
    this.playTone(260, 620, 0.12, 'triangle', 0.15, 0, true, 3200);
    this.playTone(620, 95, 0.28, 'sawtooth', 0.14, 0.07, true, 2400);
    this.playFilteredNoiseSweep(0.24, 1200, 180, 0.14);
  }
}

export const soundEngine = new SoundEngine();
