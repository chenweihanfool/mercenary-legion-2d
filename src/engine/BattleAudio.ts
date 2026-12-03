type BankKey =
  | 'metal_clash'
  | 'shield_impact'
  | 'armor_cleave'
  | 'spear_pierce'
  | 'cavalry_crash'
  | 'hoof_thud'
  | 'war_horn';

export class BattleAudio {
  private ctx: AudioContext | null = null;
  private masterBus: AudioNode | null = null;
  private muted = false;
  private lastPlayed: Record<string, number> = {};
  private banks: Partial<Record<BankKey, AudioBuffer[]>> = {};

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-15, ctx.currentTime);
      compressor.knee.setValueAtTime(14, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, ctx.currentTime);
      compressor.release.setValueAtTime(0.14, ctx.currentTime);

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.9, ctx.currentTime);

      const dryGain = ctx.createGain();
      dryGain.gain.setValueAtTime(0.86, ctx.currentTime);
      masterGain.connect(dryGain);
      dryGain.connect(compressor);

      // Outdoor battlefield convolution reverb (early valley rock/fortress reflections + diffuse tail)
      const convolver = ctx.createConvolver();
      convolver.buffer = this.buildBattlefieldIr(ctx);
      const wetGain = ctx.createGain();
      wetGain.gain.setValueAtTime(0.26, ctx.currentTime);
      masterGain.connect(convolver);
      convolver.connect(wetGain);
      wetGain.connect(compressor);

      compressor.connect(ctx.destination);
      this.masterBus = masterGain;
      this.bakePhysicalBanks(ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private buildBattlefieldIr(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 1.15);
    const buf = ctx.createBuffer(2, len, sr);
    const l = buf.getChannelData(0);
    const r = buf.getChannelData(1);

    // Distinct early reflections (14ms, 29ms, 52ms, 86ms) + exponential HF-damped diffuse tail
    const taps = [0.014, 0.029, 0.052, 0.086];
    for (const tapSec of taps) {
      const idx = Math.floor(tapSec * sr);
      if (idx < len - 1) {
        l[idx] += 0.42;
        r[idx + 1] += 0.42;
      }
    }

    let lpL = 0;
    let lpR = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.exp(-t * 3.8) * Math.min(1, t * 40);
      const damp = Math.exp(-t * 2.2) * 0.35 + 0.12;
      lpL = lpL * (1 - damp) + (Math.random() * 2 - 1) * damp;
      lpR = lpR * (1 - damp) + (Math.random() * 2 - 1) * damp;
      l[i] += lpL * env * 0.45;
      r[i] += lpR * env * 0.45;
    }
    return buf;
  }

  private bakePhysicalBanks(ctx: AudioContext) {
    const sr = ctx.sampleRate;
    const makeBuf = (dur: number, fn: (data: Float32Array, sr: number) => void) => {
      const len = Math.max(1, Math.floor(sr * dur));
      const b = ctx.createBuffer(1, len, sr);
      fn(b.getChannelData(0), sr);
      // Normalize safely below 0.92 peak
      const d = b.getChannelData(0);
      let peak = 0;
      for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
      if (peak > 0.01) {
        const sc = 0.88 / peak;
        for (let i = 0; i < len; i++) d[i] *= sc;
      }
      return b;
    };

    // 1. Stiff-bar Euler-Bernoulli inharmonic steel blade clash (4 variants)
    const barModes = [1.0, 2.756, 5.404, 8.933, 13.34];
    this.banks.metal_clash = [510, 595, 670, 745].map((f0, v) =>
      makeBuf(0.42, (d, r) => {
        const phases = barModes.map((_, k) => (v * 1.7 + k * 0.9) % (Math.PI * 2));
        for (let i = 0; i < d.length; i++) {
          const t = i / r;
          // 3.5ms hard-clipped steel impact exciter + scrape chirp
          const transient = t < 0.0045 ? Math.tanh((Math.random() * 2 - 1) * 4.2) * Math.exp(-t * 720) : 0;
          const scrape =
            t < 0.035 ? (Math.random() * 2 - 1) * Math.exp(-t * 95) * Math.sin(2 * Math.PI * (2400 + t * 28000) * t) * 0.45 : 0;
          let modal = 0;
          for (let k = 0; k < barModes.length; k++) {
            const freq = f0 * barModes[k];
            if (freq > r * 0.44) continue;
            const decay = Math.exp(-t * (6.5 + k * 5.2));
            const amp = 1 / (1 + k * 0.65);
            modal += Math.sin(2 * Math.PI * freq * t + phases[k]) * decay * amp;
          }
          d[i] = Math.tanh((transient * 1.6 + scrape + modal * 0.65) * 1.25);
        }
      })
    );

    // 2. Heater/Kite shield impact: oak wood core thump + steel boss & rim resonance (4 variants)
    this.banks.shield_impact = [1.0, 0.94, 1.07, 1.13].map((pitch) =>
      makeBuf(0.32, (d, r) => {
        const steelModes = [760, 1390, 2410, 3680];
        for (let i = 0; i < d.length; i++) {
          const t = i / r;
          const woodThump = Math.sin(2 * Math.PI * (128 * pitch - 42 * Math.min(1, t * 22)) * t) * Math.exp(-t * 28) * 1.1;
          const impactNoise = (Math.random() * 2 - 1) * Math.exp(-t * 85) * 0.55;
          let ring = 0;
          for (let k = 0; k < steelModes.length; k++) {
            ring += Math.sin(2 * Math.PI * steelModes[k] * pitch * t) * Math.exp(-t * (14 + k * 8)) * (0.45 / (k + 1));
          }
          d[i] = Math.tanh((woodThump + impactNoise + ring) * 1.15);
        }
      })
    );

    // 3. Armor/mail cleave: wind-cut slice lead-in + metallic mail & plate crunch (4 variants)
    this.banks.armor_cleave = [0.92, 1.0, 1.09, 1.18].map((pitch) =>
      makeBuf(0.28, (d, r) => {
        let bp1 = 0;
        let bp2 = 0;
        for (let i = 0; i < d.length; i++) {
          const t = i / r;
          const hitT = t - 0.016;
          // 16ms blade air-cut swoosh before impact
          const swish = t < 0.028 ? (Math.random() * 2 - 1) * Math.sin((t / 0.028) * Math.PI) * 0.42 : 0;
          if (hitT < 0) {
            d[i] = swish;
            continue;
          }
          const body = Math.sin(2 * Math.PI * (96 * pitch - 30 * Math.min(1, hitT * 18)) * hitT) * Math.exp(-hitT * 26) * 0.95;
          const platePing =
            Math.sin(2 * Math.PI * 1120 * pitch * hitT) * Math.exp(-hitT * 22) * 0.48 +
            Math.sin(2 * Math.PI * 1870 * pitch * hitT) * Math.exp(-hitT * 31) * 0.34;
          const rawN = (Math.random() * 2 - 1) * Math.exp(-hitT * 42);
          bp1 = bp1 * 0.65 + rawN * 0.35;
          bp2 = bp2 * 0.35 + (rawN - bp1) * 0.65;
          d[i] = Math.tanh((swish + body + platePing + bp2 * 0.95) * 1.2);
        }
      })
    );

    // 4. Spear / Lance high-velocity puncture & rivet crack (3 variants)
    this.banks.spear_pierce = [0.95, 1.04, 1.14].map((pitch) =>
      makeBuf(0.22, (d, r) => {
        for (let i = 0; i < d.length; i++) {
          const t = i / r;
          const crack = (Math.random() * 2 - 1) * Math.exp(-t * 95) * 0.85;
          const steelSnap =
            Math.sin(2 * Math.PI * 1340 * pitch * t) * Math.exp(-t * 32) * 0.55 +
            Math.sin(2 * Math.PI * 2690 * pitch * t) * Math.exp(-t * 48) * 0.35;
          const thrustLow = Math.sin(2 * Math.PI * 145 * pitch * t) * Math.exp(-t * 36) * 0.7;
          d[i] = Math.tanh((crack + steelSnap + thrustLow) * 1.15);
        }
      })
    );

    // 5. Heavy warhorse charge collision (2 variants)
    this.banks.cavalry_crash = [1.0, 0.91].map((pitch) =>
      makeBuf(0.48, (d, r) => {
        for (let i = 0; i < d.length; i++) {
          const t = i / r;
          const sub = Math.sin(2 * Math.PI * (78 * pitch - 36 * Math.min(1, t * 8)) * t) * Math.exp(-t * 9.5) * 1.25;
          const barding =
            Math.sin(2 * Math.PI * 410 * pitch * t) * Math.exp(-t * 18) * 0.45 +
            Math.sin(2 * Math.PI * 980 * pitch * t) * Math.exp(-t * 24) * 0.35;
          const debris = (Math.random() * 2 - 1) * Math.exp(-t * 14) * 0.75;
          d[i] = Math.tanh((sub + barding + debris) * 1.25);
        }
      })
    );

    // 6. Earth + iron horseshoe thud (3 variants)
    this.banks.hoof_thud = [0.9, 1.0, 1.12].map((pitch) =>
      makeBuf(0.11, (d, r) => {
        for (let i = 0; i < d.length; i++) {
          const t = i / r;
          const turf = Math.sin(2 * Math.PI * 86 * pitch * t) * Math.exp(-t * 48) * 0.9;
          const shoe = Math.sin(2 * Math.PI * 1420 * pitch * t) * Math.exp(-t * 95) * 0.25;
          const grit = (Math.random() * 2 - 1) * Math.exp(-t * 72) * 0.45;
          d[i] = turf + shoe + grit;
        }
      })
    );

    // 7. Brass War Horn (lip-reed waveshaped harmonic bore, 0.95s)
    this.banks.war_horn = [
      makeBuf(0.95, (d, r) => {
        for (let i = 0; i < d.length; i++) {
          const t = i / r;
          const env = Math.min(1, t / 0.14) * Math.exp(-Math.max(0, t - 0.55) * 4.2);
          const f1 = 110 * (1 + Math.sin(2 * Math.PI * 4.5 * t) * 0.008);
          const f2 = 164.81 * (1 + Math.sin(2 * Math.PI * 4.2 * t) * 0.008);
          const lip =
            Math.sin(2 * Math.PI * f1 * t) * 0.75 +
            Math.sin(2 * Math.PI * f2 * t) * 0.52 +
            Math.sin(2 * Math.PI * f1 * 2 * t) * 0.35;
          const brass = Math.tanh(lip * 2.4);
          const breath = (Math.random() * 2 - 1) * 0.06;
          d[i] = (brass + breath) * env;
        }
      }),
    ];
  }

  private getOutput(ctx: AudioContext, pan = 0): AudioNode {
    const dest = this.masterBus ?? ctx.destination;
    if (Math.abs(pan) > 0.02 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.88, Math.min(0.88, pan));
      panner.connect(dest);
      return panner;
    }
    return dest;
  }

  private playBank(
    key: BankKey,
    volume: number,
    pan = 0,
    rateSpread = 0.08,
    baseRate = 1.0,
    delay = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const list = this.banks[key];
    if (!list || list.length === 0) return;
    const buf = list[Math.floor(Math.random() * list.length)];
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = baseRate * this.jitter(rateSpread);

    const g = ctx.createGain();
    g.gain.value = volume;
    src.connect(g);
    g.connect(this.getOutput(ctx, pan));
    src.start(ctx.currentTime + delay);
  }

  private jitter(spread = 0.08): number {
    return 1 + (Math.random() * 2 - 1) * spread;
  }

  private canPlay(key: string, cooldownMs: number): boolean {
    if (this.muted) return false;
    const now = performance.now();
    const prev = this.lastPlayed[key] ?? 0;
    if (now - prev < cooldownMs) return false;
    this.lastPlayed[key] = now;
    return true;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
    pan = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freq), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + duration);

    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(volume, t + Math.min(0.02, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    osc.connect(gain);
    gain.connect(this.getOutput(ctx, pan));
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  private playNoise(
    duration: number,
    filterFreq: number,
    q: number,
    volume: number,
    delay = 0,
    filterType: BiquadFilterType = 'bandpass',
    endFilterFreq?: number,
    pan = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const sampleRate = ctx.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    const t = ctx.currentTime + delay;
    filter.frequency.setValueAtTime(Math.max(40, filterFreq), t);
    if (endFilterFreq !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFilterFreq), t + duration);
    }
    filter.Q.value = q;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(volume, t + Math.min(0.015, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.getOutput(ctx, pan));
    src.start(t);
  }

  playHorn() {
    if (!this.canPlay('horn', 300)) return;
    this.playBank('war_horn', 0.22, 0, 0.02, 1.0, 0);
    this.playBank('war_horn', 0.14, 0, 0.02, 1.12, 0.09);
  }

  playShieldBlock(pan = 0) {
    if (!this.canPlay('block', 55)) return;
    this.playBank('shield_impact', 0.26, pan, 0.09, 1.0);
  }

  playShieldBash(pan = 0) {
    if (!this.canPlay('shield_bash', 150)) return;
    this.playBank('shield_impact', 0.34, pan, 0.06, 0.82);
    this.playTone(125, 42, 0.22, 'sine', 0.14, 0, pan);
  }

  playSwordHit(isCrit = false, isHeavy = false, pan = 0) {
    if (!this.canPlay(isCrit ? 'sword_crit' : 'sword', isCrit ? 60 : 50)) return;
    this.playBank('armor_cleave', isCrit ? 0.32 : isHeavy ? 0.25 : 0.19, pan, 0.1, isHeavy ? 0.92 : 1.04);
    if (isCrit) {
      this.playBank('metal_clash', 0.22, pan, 0.08, 1.08, 0.012);
    }
  }

  playSpearThrust(pan = 0) {
    if (!this.canPlay('spear', 60)) return;
    this.playBank('spear_pierce', 0.22, pan, 0.09, 1.0);
  }

  playHoofStep(pan = 0) {
    if (!this.canPlay('hoof', 110)) return;
    this.playBank('hoof_thud', 0.11, pan, 0.12, 1.0);
  }

  playArrowVolley(pan = 0) {
    if (!this.canPlay('volley', 140)) return;
    this.playNoise(0.18, 2200, 1.8, 0.08, 0, 'bandpass', 1100, pan);
    this.playTone(460, 220, 0.1, 'triangle', 0.035, 0, pan);
  }

  playArrowThud(pan = 0) {
    if (!this.canPlay('thud', 55)) return;
    this.playBank('hoof_thud', 0.14, pan, 0.1, 1.15);
  }

  playCavalryCharge(pan = 0) {
    if (!this.canPlay('charge', 320)) return;
    this.playBank('war_horn', 0.15, pan, 0.04, 1.25);
    this.playBank('hoof_thud', 0.18, pan, 0.08, 0.95, 0.04);
    this.playBank('hoof_thud', 0.18, pan, 0.08, 1.05, 0.12);
  }

  playCavalryImpact(pan = 0) {
    if (!this.canPlay('cav_impact', 90)) return;
    this.playBank('cavalry_crash', 0.36, pan, 0.08, 1.0);
    this.playBank('metal_clash', 0.18, pan, 0.09, 0.88, 0.01);
  }

  playSkillCast() {
    if (!this.canPlay('skill', 200)) return;
    this.playBank('metal_clash', 0.2, 0, 0.05, 1.18, 0);
    this.playTone(98, 44, 0.26, 'sine', 0.13, 0);
    this.playTone(440, 660, 0.22, 'triangle', 0.07);
    this.playNoise(0.22, 1600, 1.4, 0.055, 0, 'bandpass', 3600);
  }

  playMagicCast(element: 'fire' | 'holy' | 'frost' | 'shadow' | 'wind') {
    if (!this.canPlay(`magic_${element}`, 140)) return;
    if (element === 'holy') {
      this.playTone(523.25, 523.25, 0.24, 'sine', 0.08, 0);
      this.playTone(659.25, 659.25, 0.26, 'sine', 0.075, 0.04);
      this.playTone(783.99, 1046.5, 0.34, 'triangle', 0.08, 0.08);
    } else if (element === 'frost') {
      this.playTone(1568, 2093, 0.16, 'sine', 0.065, 0);
      this.playTone(2093, 2637, 0.22, 'sine', 0.06, 0.04);
      this.playNoise(0.24, 4800, 2.6, 0.065, 0.02, 'highpass');
    } else if (element === 'shadow') {
      this.playTone(320, 96, 0.22, 'sawtooth', 0.075, 0);
      this.playNoise(0.18, 2800, 2.2, 0.08, 0, 'bandpass', 650);
    } else if (element === 'wind') {
      this.playNoise(0.24, 900, 3.2, 0.075, 0, 'bandpass', 3400);
      this.playTone(660, 1180, 0.16, 'triangle', 0.055, 0.03);
    } else {
      this.playTone(180, 74, 0.26, 'sawtooth', 0.09, 0);
      this.playNoise(0.26, 620, 1.2, 0.09, 0, 'lowpass', 2400);
    }
  }

  playMeteorImpact(pan = 0) {
    if (!this.canPlay('meteor_impact', 110)) return;
    this.playBank('cavalry_crash', 0.34, pan, 0.06, 0.66);
    this.playTone(118, 28, 0.48, 'sine', 0.22, 0, pan);
    this.playNoise(0.45, 920, 0.85, 0.16, 0, 'lowpass', 180, pan);
    this.playNoise(0.22, 2600, 1.4, 0.08, 0.04, 'bandpass', 650, pan);
  }

  playCannonExplosion(pan = 0) {
    if (!this.canPlay('cannon_boom', 100)) return;
    this.playBank('cavalry_crash', 0.28, pan, 0.08, 0.78);
    this.playTone(136, 32, 0.38, 'sine', 0.2, 0, pan);
    this.playNoise(0.32, 1450, 0.95, 0.15, 0, 'lowpass', 240, pan);
    this.playNoise(0.16, 3400, 1.8, 0.065, 0.04, 'highpass', undefined, pan);
  }

  playFrostShatter(pan = 0) {
    if (!this.canPlay('frost_shatter', 140)) return;
    this.playBank('metal_clash', 0.2, pan, 0.06, 1.9);
    this.playTone(135, 48, 0.28, 'sine', 0.14, 0, pan);
    this.playTone(2217, 3136, 0.22, 'sine', 0.065, 0.02, pan);
    this.playTone(2793, 3951, 0.26, 'sine', 0.055, 0.06, pan);
    this.playNoise(0.28, 4600, 1.4, 0.1, 0, 'highpass', undefined, pan);
  }

  playAssassinBlink(pan = 0) {
    if (!this.canPlay('assassin_blink', 140)) return;
    this.playBank('spear_pierce', 0.18, pan, 0.08, 1.35);
    this.playNoise(0.14, 3800, 2.4, 0.075, 0, 'bandpass', 800, pan);
  }

  playBossTelegraph() {
    if (!this.canPlay('boss_warn', 600)) return;
    this.playBank('war_horn', 0.24, 0, 0.03, 0.72);
    this.playTone(88, 126, 0.55, 'sawtooth', 0.07, 0);
  }

  playBossSlam(pan = 0) {
    if (!this.canPlay('boss_slam', 200)) return;
    this.playBank('cavalry_crash', 0.4, pan, 0.05, 0.75);
    this.playTone(94, 28, 0.4, 'sine', 0.2, 0, pan);
    this.playNoise(0.36, 900, 0.8, 0.14, 0, 'lowpass', 180, pan);
  }

  playHeroReady() {
    if (!this.canPlay('hero_ready', 1600)) return;
    this.playTone(880, 1174.66, 0.14, 'sine', 0.045, 0);
    this.playTone(1318.5, 1760, 0.18, 'sine', 0.04, 0.06);
  }

  playRallyOrder() {
    if (!this.canPlay('rally', 140)) return;
    this.playBank('war_horn', 0.14, 0, 0.03, 1.32);
    this.playTone(587.33, 659.25, 0.16, 'triangle', 0.06, 0.05);
  }

  playStanceSwitch() {
    if (!this.canPlay('stance', 80)) return;
    this.playBank('metal_clash', 0.1, 0, 0.04, 1.4);
  }

  playGunshot(pan = 0) {
    if (!this.canPlay('gunshot', 90)) return;
    this.playTone(170, 48, 0.19, 'sawtooth', 0.12, 0, pan);
    this.playNoise(0.16, 850, 0.9, 0.11, 0, 'bandpass', undefined, pan);
  }

  playKatanaSlash(pan = 0) {
    if (!this.canPlay('katana', 55)) return;
    this.playBank('armor_cleave', 0.24, pan, 0.08, 1.24);
    this.playBank('metal_clash', 0.12, pan, 0.07, 1.35, 0.008);
  }

  playParryClang(pan = 0) {
    if (!this.canPlay('parry', 65)) return;
    this.playBank('metal_clash', 0.34, pan, 0.07, 1.08);
    this.playBank('shield_impact', 0.16, pan, 0.06, 1.12, 0.01);
  }

  playWarDrum() {
    if (!this.canPlay('wardrum', 250)) return;
    this.playTone(110, 52, 0.28, 'sine', 0.15, 0);
    this.playTone(124, 56, 0.28, 'sine', 0.14, 0.16);
    this.playBank('cavalry_crash', 0.14, 0, 0.04, 0.85, 0.04);
  }

  playPointCapture(isAlly: boolean) {
    if (!this.canPlay('capture', 250)) return;
    if (isAlly) {
      this.playBank('war_horn', 0.18, 0, 0.02, 1.18);
      this.playTone(523.25, 523.25, 0.16, 'triangle', 0.07, 0);
      this.playTone(783.99, 783.99, 0.28, 'sine', 0.08, 0.14);
    } else {
      this.playTone(311.13, 277.18, 0.22, 'sawtooth', 0.07, 0);
      this.playTone(233.08, 196.0, 0.28, 'sawtooth', 0.07, 0.14);
    }
  }

  playBattleEnd(victory: boolean) {
    if (!this.canPlay('end', 500)) return;
    if (victory) {
      this.playBank('war_horn', 0.24, 0, 0.02, 1.05);
      this.playTone(392.0, 392.0, 0.18, 'triangle', 0.08, 0);
      this.playTone(587.33, 587.33, 0.22, 'triangle', 0.08, 0.18);
      this.playTone(783.99, 783.99, 0.45, 'sine', 0.1, 0.34);
    } else {
      this.playTone(261.63, 246.94, 0.25, 'sawtooth', 0.07, 0);
      this.playTone(220.0, 196.0, 0.35, 'sawtooth', 0.07, 0.22);
    }
  }
}
