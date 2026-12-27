/**
 * Lightweight procedural Web Audio synthesizer for Phase 1 tactile city-building feedback.
 * Zero external asset downloads needed; keeps Phase 5 Cathedral spatial audio cleanly isolated.
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private volume = 0.65;

  private ensure(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private wind?: { source: AudioBufferSourceNode; gain: GainNode };
  private open = false;

  setWindowOpen(open: boolean) {
    this.open = open;
    if (!open || !this.enabled) {
      if (this.wind && this.ctx) {
        const now = this.ctx.currentTime;
        this.wind.gain.gain.setTargetAtTime(0, now, 0.06);
        this.wind.source.stop(now + 0.35);
        this.wind = undefined;
      }
      return;
    }
    const ctx = this.ensure();
    if (!ctx) return;
    if (!this.wind) {
      const buffer = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate);
      const samples = buffer.getChannelData(0);
      let v = 0;
      for (let i = 0; i < samples.length; i++) {
        v = v * 0.96 + (Math.random() - 0.5) * 0.16;
        samples[i] = v * (0.7 - 0.3 * Math.cos(i * 4 * Math.PI / samples.length));
      }
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = buffer;
      source.loop = true;
      gain.gain.value = 0;
      source.connect(gain).connect(ctx.destination);
      source.start();
      this.wind = { source, gain };
    }
    this.wind.gain.gain.setTargetAtTime(0.13 * this.volume, ctx.currentTime, 0.12);
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    this.setWindowOpen(this.open);
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    this.setWindowOpen(this.open);
  }

  playPlace(pitchScale = 1): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(260 * pitchScale, now);
    osc.frequency.exponentialRampToValueAtTime(520 * pitchScale, now + 0.08);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14 * this.volume, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playDemolish(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.14);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.12 * this.volume, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playError(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 480;
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.linearRampToValueAtTime(140, now + 0.12);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.08 * this.volume, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(f);
    f.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playMilestone(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const now = ctx.currentTime + idx * 0.09;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.11 * this.volume, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.58);
    });
  }

  playClick(): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.05 * this.volume, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }
}
