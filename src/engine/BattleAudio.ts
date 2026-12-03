export class BattleAudio {
  private ctx: AudioContext | null = null;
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
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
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
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  private playNoise(duration: number, filterFreq: number, q: number, volume: number, delay = 0) {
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
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = q;

    const gain = ctx.createGain();
    const t = ctx.currentTime + delay;
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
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
    // Metallic clang + high resonance ping
    this.playTone(1420, 980, 0.13, 'triangle', 0.08);
    this.playTone(2350, 1760, 0.09, 'sine', 0.06, 0.01);
    this.playNoise(0.06, 2800, 3.0, 0.05);
  }

  playSwordHit(isCrit = false) {
    if (!this.canPlay(isCrit ? 'sword_crit' : 'sword', isCrit ? 60 : 50)) return;
    this.playNoise(0.07, isCrit ? 3200 : 2100, 1.4, isCrit ? 0.09 : 0.055);
    this.playTone(isCrit ? 480 : 280, isCrit ? 110 : 95, 0.11, 'sawtooth', isCrit ? 0.08 : 0.045);
    if (isCrit) {
      this.playTone(960, 1380, 0.12, 'sine', 0.05, 0.02);
    }
  }

  playSpearThrust() {
    if (!this.canPlay('spear', 60)) return;
    this.playNoise(0.06, 3600, 2.2, 0.05);
    this.playTone(540, 220, 0.08, 'triangle', 0.05);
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
    this.playTone(98, 46, 0.26, 'sine', 0.13, 0);
    this.playTone(392, 587, 0.22, 'triangle', 0.08);
    this.playTone(587, 880, 0.28, 'sine', 0.07, 0.05);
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
    this.playNoise(0.08, 4200, 2.4, 0.07);
    this.playTone(880, 320, 0.09, 'triangle', 0.055);
  }

  playParryClang() {
    if (!this.canPlay('parry', 65)) return;
    this.playTone(1880, 1280, 0.16, 'triangle', 0.09);
    this.playTone(2860, 2240, 0.12, 'sine', 0.07, 0.01);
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
