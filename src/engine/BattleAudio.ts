export class BattleAudio {
  private ctx: AudioContext | null = null;
  private masterBus: AudioNode | null = null;
  private muted = false;
  private lastPlayed: Record<string, number> = {};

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
      compressor.threshold.setValueAtTime(-16, ctx.currentTime);
      compressor.knee.setValueAtTime(14, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.004, ctx.currentTime);
      compressor.release.setValueAtTime(0.14, ctx.currentTime);

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.88, ctx.currentTime);
      masterGain.connect(compressor);
      compressor.connect(ctx.destination);
      this.masterBus = masterGain;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getOutput(ctx: AudioContext): AudioNode {
    return this.masterBus ?? ctx.destination;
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
    delay = 0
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
    gain.connect(this.getOutput(ctx));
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
    endFilterFreq?: number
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
    gain.connect(this.getOutput(ctx));
    src.start(t);
  }

  playHorn() {
    if (!this.canPlay('horn', 300)) return;
    this.playTone(146.83, 146.83, 0.45, 'sawtooth', 0.08, 0);
    this.playTone(220.0, 220.0, 0.55, 'sawtooth', 0.07, 0.08);
    this.playTone(293.66, 293.66, 0.65, 'triangle', 0.09, 0.16);
  }

  playShieldBlock() {
    if (!this.canPlay('block', 55)) return;
    const p = this.jitter(0.06);
    // Crisp metallic clang + shield body thump + high harmonic ring
    this.playTone(1380 * p, 920 * p, 0.14, 'triangle', 0.09);
    this.playTone(2380 * p, 1740 * p, 0.1, 'sine', 0.065, 0.008);
    this.playTone(165 * p, 72, 0.09, 'sine', 0.075);
    this.playNoise(0.065, 3100, 3.2, 0.055);
  }

  playShieldBash() {
    if (!this.canPlay('shield_bash', 150)) return;
    this.playTone(130, 44, 0.24, 'sine', 0.16);
    this.playTone(720, 410, 0.17, 'triangle', 0.09, 0.01);
    this.playTone(1680, 1220, 0.15, 'sine', 0.06, 0.02);
    this.playNoise(0.14, 1800, 1.4, 0.09, 0, 'lowpass', 420);
  }

  playSwordHit(isCrit = false, isHeavy = false) {
    if (!this.canPlay(isCrit ? 'sword_crit' : 'sword', isCrit ? 60 : 50)) return;
    const p = this.jitter(0.08);
    this.playNoise(
      isCrit ? 0.09 : 0.065,
      (isCrit ? 3400 : 2200) * p,
      1.3,
      isCrit ? 0.095 : 0.055,
      0,
      'bandpass',
      900
    );
    this.playTone(
      (isCrit ? 480 : isHeavy ? 310 : 260) * p,
      isCrit ? 95 : 88,
      isCrit ? 0.13 : 0.1,
      'sawtooth',
      isCrit ? 0.085 : 0.045
    );
    if (isCrit || isHeavy) {
      this.playTone(118 * p, 46, 0.12, 'sine', isCrit ? 0.11 : 0.07);
    }
    if (isCrit) {
      this.playTone(1040 * p, 1480 * p, 0.14, 'sine', 0.055, 0.015);
    }
  }

  playSpearThrust() {
    if (!this.canPlay('spear', 60)) return;
    const p = this.jitter(0.07);
    this.playNoise(0.07, 4100 * p, 2.0, 0.055, 0, 'bandpass', 1400);
    this.playTone(580 * p, 210 * p, 0.085, 'triangle', 0.055);
  }

  playArrowVolley() {
    if (!this.canPlay('volley', 140)) return;
    this.playNoise(0.18, 1900, 1.8, 0.08);
    this.playTone(420, 210, 0.12, 'triangle', 0.04);
  }

  playArrowThud() {
    if (!this.canPlay('thud', 55)) return;
    this.playTone(150, 62, 0.07, 'sine', 0.045);
  }

  playCavalryCharge() {
    if (!this.canPlay('charge', 320)) return;
    this.playTone(196, 294, 0.25, 'sawtooth', 0.06);
    this.playNoise(0.22, 420, 1.2, 0.06);
  }

  playCavalryImpact() {
    if (!this.canPlay('cav_impact', 90)) return;
    this.playTone(135, 42, 0.22, 'sine', 0.14);
    this.playNoise(0.16, 600, 0.9, 0.11);
  }

  playSkillCast() {
    if (!this.canPlay('skill', 200)) return;
    this.playTone(98, 44, 0.28, 'sine', 0.14, 0);
    this.playTone(392, 587, 0.22, 'triangle', 0.085);
    this.playTone(587, 880, 0.28, 'sine', 0.075, 0.05);
    this.playNoise(0.22, 1600, 1.4, 0.06, 0, 'bandpass', 3600);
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

  playMeteorImpact() {
    if (!this.canPlay('meteor_impact', 110)) return;
    this.playTone(112, 34, 0.34, 'sine', 0.17);
    this.playTone(185, 58, 0.25, 'sawtooth', 0.09, 0.01);
    this.playNoise(0.32, 1150, 0.9, 0.13, 0, 'lowpass', 280);
  }

  playCannonExplosion() {
    if (!this.canPlay('cannon_boom', 100)) return;
    this.playTone(128, 38, 0.28, 'sine', 0.16);
    this.playNoise(0.24, 1500, 1.0, 0.12, 0, 'lowpass', 340);
    this.playNoise(0.12, 3200, 1.8, 0.05, 0.05, 'highpass');
  }

  playFrostShatter() {
    if (!this.canPlay('frost_shatter', 140)) return;
    this.playTone(135, 52, 0.22, 'sine', 0.13);
    this.playTone(1860, 1420, 0.14, 'sine', 0.07, 0.01);
    this.playTone(2540, 2120, 0.18, 'triangle', 0.06, 0.03);
    this.playTone(3180, 2680, 0.16, 'sine', 0.05, 0.06);
    this.playNoise(0.22, 4200, 1.5, 0.085, 0, 'highpass');
  }

  playAssassinBlink() {
    if (!this.canPlay('assassin_blink', 140)) return;
    this.playNoise(0.14, 3800, 2.4, 0.08, 0, 'bandpass', 800);
    this.playTone(980, 420, 0.09, 'triangle', 0.07, 0.03);
    this.playTone(1320, 560, 0.09, 'sawtooth', 0.065, 0.09);
    this.playTone(1640, 640, 0.11, 'triangle', 0.07, 0.15);
  }

  playBossTelegraph() {
    if (!this.canPlay('boss_warn', 600)) return;
    this.playTone(88, 126, 0.55, 'sawtooth', 0.09, 0);
    this.playTone(132, 186, 0.5, 'triangle', 0.075, 0.08);
    this.playNoise(0.45, 420, 1.6, 0.07, 0, 'lowpass', 980);
  }

  playBossSlam() {
    if (!this.canPlay('boss_slam', 200)) return;
    this.playTone(94, 28, 0.4, 'sine', 0.2);
    this.playTone(160, 42, 0.32, 'sawtooth', 0.12, 0.01);
    this.playNoise(0.36, 900, 0.8, 0.14, 0, 'lowpass', 180);
  }

  playHeroReady() {
    if (!this.canPlay('hero_ready', 1600)) return;
    this.playTone(880, 1174.66, 0.14, 'sine', 0.045, 0);
    this.playTone(1318.5, 1760, 0.18, 'sine', 0.04, 0.06);
  }

  playRallyOrder() {
    if (!this.canPlay('rally', 140)) return;
    this.playTone(440, 440, 0.11, 'triangle', 0.07, 0);
    this.playTone(587.33, 659.25, 0.18, 'triangle', 0.08, 0.09);
  }

  playStanceSwitch() {
    if (!this.canPlay('stance', 80)) return;
    this.playTone(680, 920, 0.07, 'triangle', 0.05);
  }

  playGunshot() {
    if (!this.canPlay('gunshot', 90)) return;
    this.playTone(170, 48, 0.19, 'sawtooth', 0.12);
    this.playNoise(0.16, 850, 0.9, 0.11);
  }

  playKatanaSlash() {
    if (!this.canPlay('katana', 55)) return;
    const p = this.jitter(0.09);
    this.playNoise(0.085, 4500 * p, 2.3, 0.075, 0, 'bandpass', 1600);
    this.playTone(920 * p, 310 * p, 0.095, 'triangle', 0.06);
  }

  playParryClang() {
    if (!this.canPlay('parry', 65)) return;
    const p = this.jitter(0.05);
    this.playTone(1880 * p, 1280 * p, 0.18, 'triangle', 0.1);
    this.playTone(2860 * p, 2240 * p, 0.14, 'sine', 0.08, 0.01);
    this.playTone(145, 58, 0.1, 'sine', 0.08);
  }

  playWarDrum() {
    if (!this.canPlay('wardrum', 250)) return;
    this.playTone(110, 52, 0.28, 'sine', 0.15, 0);
    this.playTone(124, 56, 0.28, 'sine', 0.14, 0.16);
    this.playTone(220, 293.66, 0.35, 'triangle', 0.08, 0.24);
  }

  playPointCapture(isAlly: boolean) {
    if (!this.canPlay('capture', 250)) return;
    if (isAlly) {
      this.playTone(523.25, 523.25, 0.16, 'triangle', 0.08, 0);
      this.playTone(659.25, 659.25, 0.18, 'triangle', 0.08, 0.09);
      this.playTone(783.99, 783.99, 0.28, 'sine', 0.09, 0.18);
    } else {
      this.playTone(311.13, 277.18, 0.22, 'sawtooth', 0.07, 0);
      this.playTone(233.08, 196.0, 0.28, 'sawtooth', 0.07, 0.14);
    }
  }

  playBattleEnd(victory: boolean) {
    if (!this.canPlay('end', 500)) return;
    if (victory) {
      this.playTone(392.0, 392.0, 0.18, 'triangle', 0.09, 0);
      this.playTone(493.88, 493.88, 0.18, 'triangle', 0.09, 0.12);
      this.playTone(587.33, 587.33, 0.2, 'triangle', 0.09, 0.24);
      this.playTone(783.99, 783.99, 0.45, 'sine', 0.11, 0.36);
    } else {
      this.playTone(261.63, 246.94, 0.25, 'sawtooth', 0.07, 0);
      this.playTone(220.0, 196.0, 0.35, 'sawtooth', 0.07, 0.22);
    }
  }
}
