import { Vector3 } from 'three';
import type { Anchor } from '../terrains/course';
import { clamp } from '../core/math';

export const WINCH_RANGE = 38;
const SHOOT_SPEED = 45, LINE_SPEED = 1.5, RELEASE = 2.6;
/** Cable stretch and damping. */
const STIFFNESS = 45_000, DAMPING = 5200;

/** The nearest anchor in range and ahead of the rig. */
export function pickAnchor(anchors: readonly Anchor[], from: Vector3, forward: Vector3, range = WINCH_RANGE): Anchor | null {
  let best: Anchor | null = null, near = range;
  for (const a of anchors) {
    const dx = a.x - from.x, dy = a.y - from.y, dz = a.z - from.z, d = Math.hypot(dx, dy, dz);
    const flat = Math.hypot(dx, dz) * Math.hypot(forward.x, forward.z);
    if (d < near && d > RELEASE && dx * forward.x + dz * forward.z > 0.35 * flat) { best = a; near = d; }
  }
  return best;
}

export class Winch {
  state: 'stowed' | 'shooting' | 'hooked' = 'stowed';
  anchor: Anchor | null = null;
  /** Cable paid out, m. */
  length = 0;
  tension = 0;
  /** Distance the hook has flown. */
  flown = 0;
  readonly point = new Vector3();

  attach(anchor: Anchor): void {
    this.anchor = anchor;
    this.point.set(anchor.x, anchor.y, anchor.z);
    this.state = 'shooting';
    this.flown = this.tension = 0;
  }

  release(): void {
    this.state = 'stowed';
    this.anchor = null;
    this.tension = this.length = this.flown = 0;
  }

  /** Reels in and writes the pull on the fairlead. `limit` is the motor's strongest pull, N. */
  step(dt: number, from: Vector3, velocity: Vector3, limit: number, out: Vector3): Vector3 {
    out.subVectors(this.point, from);
    const d = out.length();
    if (this.state === 'stowed' || d < 1e-6) return out.set(0, 0, 0);
    out.divideScalar(d);
    if (this.state === 'shooting') {
      this.flown += SHOOT_SPEED * dt;
      if (this.flown >= d) { this.state = 'hooked'; this.length = d + 0.05; }
      return out.set(0, 0, 0);
    }
    if (d < RELEASE) { this.release(); return out.set(0, 0, 0); }
    // The motor slows under load and stops at its limit.
    this.length -= LINE_SPEED * clamp(1.25 - this.tension / limit, 0, 1) * dt;
    this.length = Math.min(this.length, d + 0.3);
    const stretch = d - this.length;
    this.tension = stretch > 0 ? clamp(stretch * STIFFNESS - velocity.dot(out) * DAMPING, 0, limit) : 0;
    // The drum slips rather than let the cable store more than the limit.
    if (stretch * STIFFNESS > limit) this.length = d - limit / STIFFNESS;
    return out.multiplyScalar(this.tension);
  }
}
