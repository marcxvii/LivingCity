/**
 * Spatial Web Audio Engine for the Cathedral of Sacred Light.
 * Loads real CC0 / Public Domain / CC BY-SA 3.0 Wikimedia Commons recordings:
 *  - J. S. Bach BWV 639 (Heilig-Geist pipe organ, CC0) spatialized from West Organ Loft
 *  - Schola Gregoriana - Ave Maria (Gregorian chant, CC BY-SA 3.0) spatialized from Apse Sanctuary
 *  - Cathedral bells (CC0 / PD) gently tolling across the twilight plaza
 *  - Outdoor wind/night ambience (PD), smoothly low-passed & hushed as player crosses the portal!
 * Lush 5.2s procedural stone-hall convolution reverb transforms footsteps, organ, & choir inside.
 */
export class CathedralAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private reverb: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;

  private outdoorFilter: BiquadFilterNode | null = null;
  private outdoorGain: GainNode | null = null;
  private organGain: GainNode | null = null;
  private choirGain: GainNode | null = null;

  private initialized = false;
  private enabled = true;
  private active = false;
  private masterVolume = 0.85;
  private musicVolume = 0.72;
  private bellTimer: number | null = null;
  private sources: AudioBufferSourceNode[] = [];
  private bellBuffer: AudioBuffer | null = null;
  private chimeBuffer: AudioBuffer | null = null;

  async init(): Promise<void> {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;

    this.ctx = new AC();
    if (this.ctx.state === 'suspended') await this.ctx.resume();

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0; // faded in when Cathedral scene activates
    this.masterGain.connect(this.ctx.destination);

    // Grand 5.2-second stone-vaulted Cathedral impulse response reverb
    this.reverb = this.buildCathedralIR(5.2, 2.35);
    this.reverbSend = this.ctx.createGain();
    this.reverbSend.gain.value = 0.62;
    this.reverbSend.connect(this.reverb);
    this.reverb.connect(this.masterGain);

    // Load real classical recordings in parallel (including St. Nicholas chime bells!)
    const [organBuf, choirBuf, bellBuf, chimeBuf, windBuf] = await Promise.all([
      this.loadAudio('/audio/organ_bach_bwv639.ogg'),
      this.loadAudio('/audio/choir_ave_maria.ogg'),
      this.loadAudio('/audio/bell_downs.ogg'),
      this.loadAudio('/audio/bell_cathedral_chime.ogg'),
      this.loadAudio('/audio/ambience_wind_night.ogg'),
    ]);
    this.bellBuffer = bellBuf;
    this.chimeBuffer = chimeBuf;

    // 1. Outdoor twilight wind/city ambience (low-passed inside stone walls!)
    if (windBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = windBuf;
      src.loop = true;
      this.outdoorFilter = this.ctx.createBiquadFilter();
      this.outdoorFilter.type = 'lowpass';
      this.outdoorFilter.frequency.value = 2600;
      this.outdoorGain = this.ctx.createGain();
      this.outdoorGain.gain.value = 0.36;
      src.connect(this.outdoorFilter);
      this.outdoorFilter.connect(this.outdoorGain);
      this.outdoorGain.connect(this.masterGain);
      src.start();
      this.sources.push(src);
    }

    // 2. Pipe Organ spatialized softly at West Organ Loft (0, 12, +20)
    if (organBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = organBuf;
      src.loop = true;
      const panner = this.ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 14;
      panner.maxDistance = 95;
      panner.rolloffFactor = 0.7;
      panner.positionX.value = 0;
      panner.positionY.value = 12;
      panner.positionZ.value = 20;

      this.organGain = this.ctx.createGain();
      this.organGain.gain.value = 0.08;
      src.connect(panner);
      panner.connect(this.organGain);
      this.organGain.connect(this.masterGain);
      this.organGain.connect(this.reverbSend);
      src.start();
      this.sources.push(src);
    }

    // 3. Gregorian Choir spatialized subtly near Apse Sanctuary (0, 6, -48)
    if (choirBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = choirBuf;
      src.loop = true;
      const panner = this.ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 18;
      panner.maxDistance = 100;
      panner.rolloffFactor = 0.55;
      panner.positionX.value = 0;
      panner.positionY.value = 6;
      panner.positionZ.value = -48;

      this.choirGain = this.ctx.createGain();
      this.choirGain.gain.value = 0.0;
      src.connect(panner);
      panner.connect(this.choirGain);
      this.choirGain.connect(this.masterGain);
      this.choirGain.connect(this.reverbSend);
      src.start();
      this.sources.push(src);
    }

    // Distant serene cathedral bell toll every 42 seconds
    this.bellTimer = window.setInterval(() => {
      if (this.active && this.enabled) this.playBell();
    }, 42000);

    this.initialized = true;
    this.setActive(this.active);
  }

  private async loadAudio(url: string): Promise<AudioBuffer | null> {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      return await this.ctx!.decodeAudioData(arr);
    } catch {
      return null;
    }
  }

  private buildCathedralIR(duration: number, decay: number): ConvolverNode {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        // Soft initial swell (mimicking massive stone gallery reflections!)
        const swell = Math.min(1, i / (ctx.sampleRate * 0.08));
        data[i] = (Math.random() * 2 - 1) * swell * Math.pow(1 - t, decay) * 0.55;
      }
    }
    const conv = ctx.createConvolver();
    conv.buffer = buf;
    return conv;
  }

  setVolumes(master: number, music: number): void {
    this.masterVolume = Math.max(0, Math.min(1, master));
    this.musicVolume = Math.max(0, Math.min(1, music));
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(this.active && this.enabled ? 0.78 * this.masterVolume : 0.0, this.ctx.currentTime, 0.2);
  }

  setActive(active: boolean): void {
    this.active = active;
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const target = active && this.enabled ? 0.78 * this.masterVolume : 0.0;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.8);
    if (active && this.enabled) {
      window.setTimeout(() => {
        if (this.active && this.enabled) this.playBell(0.28);
      }, 2400);
    }
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(this.active && on ? 0.78 * this.masterVolume : 0.0, this.ctx.currentTime, 0.45);
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Update listener position & smooth Death Stranding / Journey entrance transition:
   *  Z > 26: Twilight plaza (wind/bells clear, organ barely whispered through thick stone!)
   *  Z 24..16: Hushed Narthex vestibule (wind drops, organ begins blooming!)
   *  Z < 16: Soaring Grand Nave (rich organ + luminous Apse choir + deep reverb!)
   */
  updateListener(pos: { x: number; y: number; z: number }, forward: { x: number; y: number; z: number }): void {
    if (!this.initialized || !this.ctx || !this.active) return;
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = pos.x;
      l.positionY.value = pos.y;
      l.positionZ.value = pos.z;
      l.forwardX.value = forward.x;
      l.forwardY.value = forward.y;
      l.forwardZ.value = forward.z;
    }
    const t = this.ctx.currentTime;
    // indoorBlend: 0 on plaza (z >= 27), 1 inside nave (z <= 16)
    const indoor = Math.max(0, Math.min(1, (27.0 - pos.z) / 11.0));
    const deep = Math.max(0, Math.min(1, (8.0 - pos.z) / 36.0));

    this.outdoorFilter?.frequency.setTargetAtTime(2800 * (1 - indoor) + 340 * indoor, t, 0.35);
    this.outdoorGain?.gain.setTargetAtTime(0.34 * (1 - indoor * 0.78), t, 0.35);
    this.organGain?.gain.setTargetAtTime((0.05 + indoor * 0.44) * this.musicVolume, t, 0.6);
    this.choirGain?.gain.setTargetAtTime(indoor * (0.14 + deep * 0.28) * this.musicVolume, t, 0.8);
    this.reverbSend?.gain.setTargetAtTime(0.18 + indoor * 0.56, t, 0.5);
  }

  playBell(volume = 0.24): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const buf = this.chimeBuffer || this.bellBuffer;
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = volume;
    src.connect(g);
    g.connect(this.masterGain);
    if (this.reverbSend) g.connect(this.reverbSend);
    src.start();
    if (buf === this.chimeBuffer) src.stop(this.ctx.currentTime + 11.0);
  }

  playStoneStep(inside: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime((inside ? 132 : 108) + Math.random() * 24, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.065);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(inside ? 0.045 : 0.038, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
    osc.connect(g);
    g.connect(this.masterGain);
    if (inside && this.reverbSend) g.connect(this.reverbSend);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playPewCreak(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.linearRampToValueAtTime(122, now + 0.22);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 340;
    bp.Q.value = 3.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.025, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    osc.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  playCandleLight(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    // Soft warm airy bloom (like lighting a small wax taper!)
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * 0.4), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.2);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(900, now);
    bp.frequency.exponentialRampToValueAtTime(2400, now + 0.28);
    const g = this.ctx.createGain();
    g.gain.value = 0.085;
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    if (this.reverbSend) g.connect(this.reverbSend);
    src.start(now);
  }

  dispose(): void {
    if (this.bellTimer !== null) clearInterval(this.bellTimer);
    this.sources.forEach((s) => {
      try { s.stop(); } catch {}
    });
    this.ctx?.close().catch(() => {});
  }
}
