import { clamp, ease } from '../core/math';
import type { Controls } from '../physics/vehicle';

export type Action = 'locks' | 'mode' | 'winch' | 'camera' | 'wheel' | 'reset' | 'photo' | 'pause' | 'mute' | 'tune' | 'save' | 'hud';

const KEYS: Record<string, Action> = {
  KeyL: 'locks', KeyG: 'mode', KeyE: 'winch', KeyC: 'camera', KeyV: 'wheel', KeyR: 'reset', KeyP: 'photo', Escape: 'pause', KeyM: 'mute', KeyT: 'tune', Enter: 'save', KeyH: 'hud',
};
/** Standard gamepad buttons. */
const PAD: [number, Action][] = [[1, 'winch'], [2, 'locks'], [3, 'mode'], [4, 'camera'], [5, 'wheel'], [8, 'reset'], [9, 'pause'], [12, 'photo'], [13, 'tune']];
const DEAD = 0.12;
const stick = (x: number) => (Math.abs(x) < DEAD ? 0 : (Math.abs(x) - DEAD) / (1 - DEAD) * Math.sign(x));

/** Keyboard, gamepad and touch, combined into one set of controls. */
export class Input {
  readonly controls: Controls = { drive: 0, steer: 0, handbrake: false };
  /** Written by the on-screen pads. */
  readonly touch = { drive: 0, steer: 0, handbrake: false };
  onOrbit: (dx: number, dy: number) => void = () => {};
  onZoom: (factor: number) => void = () => {};
  private readonly held = new Set<string>();
  private readonly pressed = new Set<number>();
  private keySteer = 0;

  constructor(canvas: HTMLElement, private readonly act: (a: Action) => void) {
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const slider = e.target instanceof HTMLInputElement;
      if (/^Arrow|^Space$/.test(e.code) && !slider && !(e.target instanceof HTMLButtonElement && e.code === 'Space')) e.preventDefault();
      if (slider && e.code.startsWith('Arrow')) return;
      // Enter and Space still press a focused button.
      if (e.target instanceof HTMLButtonElement && (e.code === 'Enter' || e.code === 'Space')) return;
      this.held.add(e.code);
      const a = KEYS[e.code];
      if (a && !e.repeat) this.act(a);
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => this.clear());

    const fingers = new Map<number, [number, number]>();
    canvas.addEventListener('pointerdown', (e) => { fingers.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
      const at = fingers.get(e.pointerId);
      if (!at) return;
      const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a![0] - b![0], a![1] - b![1]); };
      if (fingers.size === 2) {
        const before = spread();
        fingers.set(e.pointerId, [e.clientX, e.clientY]);
        this.onZoom(before / Math.max(1, spread()));
        return;
      }
      this.onOrbit((e.clientX - at[0]) * 0.006, (e.clientY - at[1]) * 0.005);
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
    });
    for (const n of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(n, (e) => fingers.delete(e.pointerId));
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.onZoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0012)); }, { passive: false });
  }

  clear(): void {
    this.held.clear();
    Object.assign(this.touch, { drive: 0, steer: 0, handbrake: false });
  }

  read(dt: number): Controls {
    const on = (...k: string[]) => (k.some((c) => this.held.has(c)) ? 1 : 0);
    let drive = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') + this.touch.drive;
    // Keys are on or off, so the wheel is turned at a steady rate and centres faster.
    const aim = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft');
    this.keySteer += (aim - this.keySteer) * ease(aim === 0 ? 9 : 5, dt);
    let steer = this.keySteer + this.touch.steer, handbrake = on('Space') > 0 || this.touch.handbrake;
    for (const pad of navigator.getGamepads?.() ?? []) {
      if (!pad?.connected || pad.mapping !== 'standard') continue;
      const b = (i: number) => pad.buttons[i]?.value ?? 0;
      drive += b(7) - b(6);
      steer += stick(pad.axes[0] ?? 0);
      handbrake ||= b(0) > 0.5;
      const ox = stick(pad.axes[2] ?? 0), oy = stick(pad.axes[3] ?? 0);
      if (ox || oy) this.onOrbit(ox * 2.4 * dt, oy * 1.6 * dt);
      for (const [i, a] of PAD) {
        if (b(i) > 0.5) { if (!this.pressed.has(i)) { this.pressed.add(i); this.act(a); } } else this.pressed.delete(i);
      }
      break;
    }
    this.controls.drive = clamp(drive, -1, 1);
    this.controls.steer = clamp(steer, -1, 1);
    this.controls.handbrake = handbrake;
    return this.controls;
  }
}
