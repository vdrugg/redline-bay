import { Caliber } from '../../shared/types';
import { settingsStore } from '../settings/SettingsManager';

class TacticalSoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambientTimer: number | null = null;

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = ctx.sampleRate * 1.5;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private sfxGain(): number {
    const a = settingsStore.get().audio;
    return a.master * a.sfx;
  }

  private uiGain(): number {
    const a = settingsStore.get().audio;
    return a.master * a.ui;
  }

  public playUiClick(pitch = 680) {
    const ctx = this.ensureCtx();
    const vol = this.uiGain() * 0.14;
    if (!ctx || vol <= 0.001) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.55, now + 0.045);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playGunshot(caliber: Caliber, suppressed: boolean, distanceMeters = 0) {
    const ctx = this.ensureCtx();
    if (!ctx || !this.noiseBuffer) return;
    const falloff = Math.max(0.06, 1 - distanceMeters / 58);
    const vol = this.sfxGain() * falloff * (suppressed ? 0.34 : 0.62);
    if (vol <= 0.002) return;

    const now = ctx.currentTime;

    // 1. Sub-bass punch transient
    const punchOsc = ctx.createOscillator();
    const punchGain = ctx.createGain();
    const baseFreq =
      caliber === '12g' ? 95 : caliber === '762x51' ? 105 : caliber === '556x45' || caliber === '545x39' ? 135 : 165;
    punchOsc.type = 'sine';
    punchOsc.frequency.setValueAtTime(suppressed ? baseFreq * 1.4 : baseFreq, now);
    punchOsc.frequency.exponentialRampToValueAtTime(36, now + (suppressed ? 0.07 : 0.14));
    punchGain.gain.setValueAtTime(vol * 0.95, now);
    punchGain.gain.exponentialRampToValueAtTime(0.0001, now + (suppressed ? 0.08 : 0.16));
    punchOsc.connect(punchGain).connect(ctx.destination);
    punchOsc.start(now);
    punchOsc.stop(now + 0.17);

    // 2. Filtered noise crack + tail
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = suppressed ? 'bandpass' : 'lowpass';
    filter.frequency.setValueAtTime(suppressed ? 1650 : caliber === '12g' ? 1900 : 2800, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + (suppressed ? 0.09 : 0.28));

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(vol * (suppressed ? 0.55 : 0.9), now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + (suppressed ? 0.1 : 0.3));

    noise.connect(filter).connect(nGain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.32);

    // 3. Brass shell casing clink after 180ms if close
    if (distanceMeters < 8) {
      setTimeout(() => this.playShellClink(), 150 + Math.random() * 70);
    }
  }

  private playShellClink() {
    const ctx = this.ensureCtx();
    const vol = this.sfxGain() * 0.06;
    if (!ctx || vol <= 0.001) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(3900 + Math.random() * 800, now);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public playHitMarker(armorAbsorbed: boolean) {
    const ctx = this.ensureCtx();
    const vol = this.sfxGain() * 0.22;
    if (!ctx || vol <= 0.001) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = armorAbsorbed ? 'square' : 'triangle';
    osc.frequency.setValueAtTime(armorAbsorbed ? 520 : 1240, now);
    osc.frequency.exponentialRampToValueAtTime(armorAbsorbed ? 240 : 620, now + 0.055);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playDecoderBeep(success: boolean) {
    const ctx = this.ensureCtx();
    const vol = this.sfxGain() * 0.2;
    if (!ctx || vol <= 0.001) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(success ? 1080 : 290, now);
    osc.frequency.setValueAtTime(success ? 1460 : 210, now + 0.06);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playAlarmSiren() {
    const ctx = this.ensureCtx();
    const vol = this.sfxGain() * 0.26;
    if (!ctx || vol <= 0.001) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.linearRampToValueAtTime(880, now + 0.35);
    osc.frequency.linearRampToValueAtTime(520, now + 0.7);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.78);
  }

  public startAmbientLoop() {
    if (this.ambientTimer !== null) return;
    this.ambientTimer = window.setInterval(() => {
      const ctx = this.ctx;
      if (!ctx || !this.noiseBuffer || ctx.state !== 'running') return;
      const a = settingsStore.get().audio;
      const vol = a.master * a.ambient * 0.035;
      if (vol <= 0.001) return;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 320;
      const g = ctx.createGain();
      const now = ctx.currentTime;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol, now + 0.5);
      g.gain.linearRampToValueAtTime(0.0001, now + 1.45);
      src.connect(lp).connect(g).connect(ctx.destination);
      src.start(now);
      src.stop(now + 1.48);
    }, 1400);
  }
}

export const soundEngine = new TacticalSoundEngine();
