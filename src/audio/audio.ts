import { clamp } from '../core/math';
import type { RunEvent } from '../physics/run';
import type { Vehicle } from '../physics/vehicle';

/** All sound is made here from oscillators and noise; there are no audio files. */
export class Audio {
  muted = false;
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private engine!: { tones: OscillatorNode[]; gain: GainNode; filter: BiquadFilterNode; clatter: GainNode };
  private gravel!: { gain: GainNode; filter: BiquadFilterNode };
  private winch!: { tone: OscillatorNode; gain: GainNode };
  private quietUntil = 0;

  /** Browsers only allow sound after a click or key press. */
  start(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext());
    this.out = c.createGain();
    this.out.gain.value = this.muted ? 0 : 0.5;
    const limit = c.createDynamicsCompressor();
    this.out.connect(limit).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // Engine: firing pulses at several orders, roughened and low-passed like an exhaust.
    const shaper = c.createWaveShaper(), curve = new Float32Array(257);
    for (let i = 0; i < 257; i++) curve[i] = Math.tanh(((i - 128) / 128) * 3.2);
    shaper.curve = curve;
    const filter = c.createBiquadFilter(), gain = c.createGain(), mix = c.createGain();
    filter.type = 'lowpass';
    filter.Q.value = 1.4;
    gain.gain.value = 0;
    mix.gain.value = 0.55;
    const tones = [['sawtooth', 0.5], ['square', 0.24], ['sawtooth', 0.34], ['triangle', 0.3]].map(([type, level]) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = type as OscillatorType;
      g.gain.value = level as number;
      o.connect(g).connect(mix);
      o.start();
      return o;
    });
    mix.connect(shaper).connect(filter).connect(gain).connect(this.out);
    const clatter = c.createGain(), rattle = this.loop('bandpass', 2300, 2.2, clatter);
    clatter.gain.value = 0;
    // The noise is gated by the firing pulses, which gives the diesel its knock.
    const gate = c.createGain();
    gate.gain.value = 0;
    tones[1]!.connect(gate.gain);
    rattle.disconnect();
    rattle.connect(gate).connect(clatter);
    clatter.connect(this.out);
    this.engine = { tones, gain, filter, clatter };

    const g = c.createGain();
    g.gain.value = 0;
    g.connect(this.out);
    this.gravel = { gain: g, filter: this.loop('bandpass', 700, 0.6, g) };

    const wg = c.createGain(), wf = c.createBiquadFilter(), tone = c.createOscillator();
    wg.gain.value = 0;
    wf.type = 'bandpass';
    wf.frequency.value = 900;
    wf.Q.value = 2.5;
    tone.type = 'sawtooth';
    tone.start();
    tone.connect(wf).connect(wg).connect(this.out);
    this.winch = { tone, gain: wg };
  }

  private loop(type: BiquadFilterType, freq: number, q: number, to: AudioNode): BiquadFilterNode {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter();
    s.buffer = this.noise;
    s.loop = true;
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    s.connect(f).connect(to);
    s.start();
    return f;
  }

  toggle(): boolean {
    this.muted = !this.muted;
    if (this.ctx) this.out.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.03);
    return this.muted;
  }

  /** Follows the rig. `live` is false when paused, which fades the steady sounds out. */
  update(v: Vehicle, live: boolean): void {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime, set = (p: AudioParam, x: number, k = 0.05) => p.setTargetAtTime(x, t, k);
    const { rpm, spec } = v.drivetrain, load = Math.abs(v.pedal), diesel = spec.id === 'atlas';
    const fire = (rpm / 60) * (spec.engine.cylinders / 2), rough = 1 + Math.sin(t * 31) * 0.012;
    [0.5, 1, 0.25, 2].forEach((k, i) => set(this.engine.tones[i]!.frequency, fire * k * rough * (1 + i * 0.003), 0.03));
    set(this.engine.filter.frequency, (diesel ? 180 : 240) + load * 850 + rpm * 0.16);
    set(this.engine.gain.gain, live ? 0.15 + load * 0.2 : 0);
    set(this.engine.clatter.gain, live && diesel ? 0.1 + load * 0.1 : 0);
    let crunch = 0, slip = 0;
    for (const w of v.wheels) if (w.air < 0.05) { crunch += Math.min(Math.abs(w.omega) * spec.radius, 20) / 20; slip += Math.min(w.slip, 8) / 8; }
    set(this.gravel.gain.gain, live ? clamp(crunch * 0.1 + slip * 0.11, 0, 0.5) * (0.75 + Math.random() * 0.5) : 0, 0.03);
    set(this.gravel.filter.frequency, 420 + crunch * 320 + slip * 500);
    const pulling = live && v.winch.state === 'hooked', strain = clamp(v.winch.tension / (spec.mass * 18), 0, 1);
    set(this.winch.gain.gain, pulling ? 0.16 : 0, 0.04);
    set(this.winch.tone.frequency, 320 - strain * 130 + Math.sin(t * 47) * 7);
    if (live && v.hit > 1.5 && t > this.quietUntil) {
      this.quietUntil = t + 0.22;
      const k = clamp((v.hit - 1.3) / 4, 0.1, 1);
      // Oil forced through the shock valves, then the thud of the landing.
      this.burst(2600, 1.1, 0.34 * k, 0.28);
      if (v.hit > 2.4) this.thud(74, 0.55 * k, 0.2);
    }
    if (live && v.scrape > 9000 && t > this.quietUntil) { this.quietUntil = t + 0.15; this.burst(420, 2.5, 0.4, 0.14); this.ping(310, 0.06, 0.12); }
  }

  event(e: RunEvent): void {
    if (!this.ctx) return;
    if (e === 'gate') { this.ping(660, 0.16, 0.25); this.ping(990, 0.14, 0.4, 0.09); }
    else if (e === 'finish') [523, 659, 784, 1047].forEach((f, i) => this.ping(f, 0.17, 0.5, i * 0.12));
    else if (e === 'lock') { this.burst(1500, 4, 0.5, 0.05); this.ping(205, 0.28, 0.13); this.ping(1240, 0.08, 0.16, 0.02); this.thud(95, 0.4, 0.09); }
    else if (e === 'shift') { this.burst(800, 3, 0.35, 0.06); this.thud(120, 0.35, 0.1); }
    else if (e === 'hooked') { this.ping(880, 0.14, 0.18); this.burst(3000, 5, 0.3, 0.05); }
    else if (e === 'released') this.burst(1900, 3, 0.25, 0.08);
    else if (e === 'recover') this.thud(60, 0.5, 0.25);
    else this.ping(170, 0.12, 0.16);
  }

  private burst(freq: number, q: number, level: number, length: number): void {
    const c = this.ctx!, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise;
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(freq * 0.45, t + length);
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + length);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random());
    s.stop(t + length);
  }

  private ping(freq: number, level: number, length: number, delay = 0, type: OscillatorType = 'triangle'): void {
    const c = this.ctx!, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0005, t + length);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + length + 0.02);
  }

  private thud(freq: number, level: number, length: number): void {
    const c = this.ctx!, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(freq * 1.7, t);
    o.frequency.exponentialRampToValueAtTime(freq * 0.6, t + length);
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + length);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + length);
  }
}
