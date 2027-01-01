import type { Course } from '../terrains/course';
import type { RigSpec } from '../rigs/specs';
import type { Controls } from './vehicle';
import { STEP, Vehicle } from './vehicle';
import { pickAnchor } from './winch';

export type RunEvent = 'gate' | 'finish' | 'recover' | 'hooked' | 'released' | 'no-anchor' | 'lock' | 'shift';

/** One rig on one course: gates, time, winch and recovery. */
export class Run {
  readonly vehicle: Vehicle;
  /** Gates passed, in order. */
  passed = 0;
  time = 0;
  /** True once an obstacle was jumped to, so the time no longer counts as a full run. */
  practice = false;
  /** Where along the trail the rig last was. */
  s = 0;
  readonly events: RunEvent[] = [];
  private owed = 0;
  private overT = 0;

  constructor(readonly course: Course, spec: RigSpec) {
    this.vehicle = new Vehicle(spec, course.surface, course.ground);
    this.setDown(8);
  }

  get finished(): boolean { return this.passed === this.course.gates.length; }
  /** Play time received but not simulated yet, s. */
  get ahead(): number { return this.owed; }

  /** Runs whole physics steps for `dt` seconds of play. */
  update(dt: number, controls: Controls): void {
    this.owed = Math.min(this.owed + dt, 0.1);
    while (this.owed >= STEP) {
      this.owed -= STEP;
      this.tick(controls);
    }
  }

  tick(controls: Controls): void {
    const v = this.vehicle, hooked = v.winch.state === 'hooked';
    v.step(controls);
    if (!hooked && v.winch.state === 'hooked') this.events.push('hooked');
    if (hooked && v.winch.state === 'stowed') this.events.push('released');
    if (!this.finished && (this.time > 0 || Math.abs(v.speed) > 0.3)) this.time += STEP;
    const near = this.course.trail.nearest(v.pos.x, v.pos.z, this.s);
    if (Math.abs(near.d) < 14) this.s = near.s;
    this.gates();
    // On its side or roof and no longer moving: put it back on its wheels.
    const bank = Math.abs(v.bank);
    this.overT = bank > 1.15 && v.vel.length() < 1.5 && v.winch.state === 'stowed' ? this.overT + STEP : 0;
    const edge = this.course.surface.half - 3;
    if (this.overT > 2.5 || Math.abs(v.pos.x) > edge || Math.abs(v.pos.z) > edge || v.pos.y < this.course.surface.height(v.pos.x, v.pos.z) - 2 || !Number.isFinite(v.pos.x + v.quat.w)) this.recover();
  }

  private gates(): void {
    const g = this.course.gates[this.passed];
    if (!g) return;
    const { pos } = this.vehicle, dx = pos.x - g.x, dz = pos.z - g.z;
    if (Math.abs(dx * g.dx + dz * g.dz) > 2 || Math.abs(dz * g.dx - dx * g.dz) > g.half || Math.abs(pos.y - g.y) > 7) return;
    this.passed++;
    this.events.push(this.finished ? 'finish' : 'gate');
  }

  private setDown(s: number): void {
    const p = this.course.trail.at(s);
    this.s = p.s;
    this.owed = this.overT = 0;
    this.vehicle.place(p.x, p.z, p.dx, p.dz);
  }

  /** Back on its wheels at the nearest point of the trail, facing the right way. */
  recover(): void {
    this.setDown(Math.max(2, this.s));
    this.events.push('recover');
  }

  /** Jumps to a place on the trail; the gates before it count as passed. */
  jump(s: number): void {
    this.setDown(s);
    this.practice = true;
    this.passed = this.course.gates.filter((g) => g.s < s).length;
  }

  toggleWinch(): void {
    const { winch } = this.vehicle;
    if (winch.state !== 'stowed') { winch.release(); this.events.push('released'); return; }
    const anchor = pickAnchor(this.course.anchors, this.vehicle.pos, this.vehicle.forward());
    if (anchor) winch.attach(anchor); else this.events.push('no-anchor');
  }
}
