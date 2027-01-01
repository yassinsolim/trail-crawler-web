import { Matrix4, Quaternion, Vector3 } from 'three';
import { clamp, ease, lerp } from '../core/math';
import type { RigSpec } from '../rigs/specs';
import type { Ground } from '../terrains/course';
import type { Collider } from '../terrains/surface';
import { Drivetrain } from './drivetrain';
import { Winch } from './winch';

export const STEP = 1 / 120;
const SUBSTEPS = 4;
export const GRAVITY = 9.81;

/** What the vehicle needs from a course. `Surface` provides it; tests use simpler ones. */
export interface Terrain {
  height(x: number, z: number): number;
  normal(x: number, z: number, out: Vector3): Vector3;
  top?(x: number, z: number): Collider | null;
  /** Grip multiplier at a spot, for split-friction tests. */
  grip?(x: number, z: number): number;
}

export interface Controls {
  /** -1 to 1. Opposite to the direction of travel it brakes. */
  drive: number;
  /** -1 to 1, positive to the right. */
  steer: number;
  handbrake: boolean;
}

export interface Tuning { /** Ride height change, m. */ ride: number; /** Multipliers. */ spring: number; damping: number; grip: number }
export const STOCK: Readonly<Tuning> = { ride: 0, spring: 1, damping: 1, grip: 1 };

export interface Wheel {
  /** Offset from the centre of mass: right and back. */
  x: number; z: number;
  /** Suspension compression from full droop, m, and its rate. */
  comp: number; rate: number;
  omega: number; angle: number; steer: number;
  /** Load on the tyre, N, and share of it, N, pushing along the tread. */
  load: number; push: number;
  /** Speed of the tread over the ground, m/s. */
  slip: number;
  /** Tread stretch along and across, m. */
  sx: number; sy: number;
  /** Seconds since last touching the ground. */
  air: number;
  /** What the tyre stands on. */
  on: 'ground' | 'rock' | 'log';
  readonly contact: Vector3;
}

/** Tyre: carcass spring and damper, tread stiffness and damping, relaxation length. */
const TYRE = { k: 230_000, c: 2600, tread: 190_000, treadC: 1400, relax: 0.3, slide: 0.82 };
const RAYS = Array.from({ length: 13 }, (_, i) => { const t = ((i - 6) * 17 * Math.PI) / 180; return [Math.cos(t), Math.sin(t)] as const; });
const HULL = { k: 160_000, c: 7000, grip: 0.42 };
const BRAKE = 4200;

const up = new Vector3(), right = new Vector3(), ahead = new Vector3(), axle = new Vector3(), fore = new Vector3(), down = new Vector3();
const centre = new Vector3(), arm = new Vector3(), vel = new Vector3(), n = new Vector3(), sum = new Vector3(), along = new Vector3(), side = new Vector3();
const point = new Vector3(), force = new Vector3(), total = new Vector3(), moment = new Vector3(), tmp = new Vector3(), pull = new Vector3(), hook = new Vector3();
const spin = new Quaternion(), inverse = new Quaternion(), basis = new Matrix4();

/**
 * A rigid chassis on four independently sprung wheels. Each wheel has its own mass, moves along its strut,
 * and touches whatever the rim of the tyre reaches, so it climbs ledges rather than being dragged up them.
 */
export class Vehicle {
  readonly pos = new Vector3();
  readonly quat = new Quaternion();
  readonly vel = new Vector3();
  /** World-space rotation rate, rad/s. */
  readonly spin = new Vector3();
  readonly wheels: Wheel[];
  readonly drivetrain: Drivetrain;
  readonly winch = new Winch();
  readonly tuning: Tuning = { ...STOCK };
  /** Largest force on the body shell in the last step, N. */
  scrape = 0;
  /** Hardest suspension compression speed in the last step, m/s. */
  hit = 0;
  /** Share of full pedal now applied, -1 to 1. */
  pedal = 0;
  braking = false;
  private readonly omega = new Float64Array(4);
  private readonly torque = new Float64Array(4);
  private readonly fu = new Float64Array(4);
  private readonly lift = new Float64Array(4);
  private readonly roll = new Float64Array(4);
  private readonly inertia: Vector3;

  constructor(readonly spec: RigSpec, public terrain: Terrain, public ground: Ground = { grip: 1, drag: 0.015 }) {
    const [gx, gy, gz] = spec.gyration;
    this.inertia = new Vector3(gx * gx, gy * gy, gz * gz).multiplyScalar(spec.mass);
    this.drivetrain = new Drivetrain(spec);
    const t = spec.halfTrack;
    this.wheels = [[-t, -spec.front], [t, -spec.front], [-t, spec.rear], [t, spec.rear]].map(([x, z]) => ({
      x: x!, z: z!, comp: 0, rate: 0, omega: 0, angle: 0, steer: 0, load: 0, push: 0, slip: 0, sx: 0, sy: 0, air: 0, on: 'ground' as const, contact: new Vector3(),
    }));
  }

  get springRate(): number { return this.spec.spring * this.tuning.spring; }
  /** Load each corner carries at rest on level ground. */
  corner(i: number): number {
    const { mass, front, rear } = this.spec;
    return (mass * GRAVITY * (i < 2 ? rear : front)) / (front + rear) / 2;
  }
  /** The spring collar moves the spring seat, so ride height changes without changing the rate. */
  private preload(): number { return this.spec.preload + this.tuning.ride * this.springRate; }
  /** Compression at rest on level ground. */
  sag(i: number): number { return clamp((this.corner(i) - this.preload()) / this.springRate, 0, this.spec.travel); }

  forward(out = new Vector3()): Vector3 { return out.set(0, 0, -1).applyQuaternion(this.quat); }
  get speed(): number { return this.vel.dot(this.forward(tmp)); }
  /** Nose-up angle, rad. */
  get pitch(): number { return Math.asin(clamp(this.forward(tmp).y, -1, 1)); }
  /** Right-side-down angle, rad. */
  get bank(): number { return Math.atan2(-right.set(1, 0, 0).applyQuaternion(this.quat).y, up.set(0, 1, 0).applyQuaternion(this.quat).y); }

  wheelCentre(i: number, out: Vector3): Vector3 {
    const w = this.wheels[i]!;
    return out.set(w.x, w.comp - this.spec.droop, w.z).applyQuaternion(this.quat).add(this.pos);
  }

  fairlead(out: Vector3): Vector3 { return out.fromArray(this.spec.fairlead).applyQuaternion(this.quat).add(this.pos); }

  /** Sets the rig down at rest, following the slope under its wheels. */
  place(x: number, z: number, dx: number, dz: number): void {
    const l = Math.hypot(dx, dz) || 1, fx = dx / l, fz = dz / l, { front, rear, halfTrack: t, radius } = this.spec;
    const y = [0, 1, 2, 3].map((i) => {
      const a = i < 2 ? front : -rear, b = i % 2 ? t : -t;
      return this.terrain.height(x + fx * a - fz * b, z + fz * a + fx * b);
    });
    ahead.set(fx, 0, fz).multiplyScalar(front + rear).setY((y[0]! + y[1]! - y[2]! - y[3]!) / 2).normalize();
    right.set(-fz, 0, fx).multiplyScalar(2 * t).setY((y[1]! + y[3]! - y[0]! - y[2]!) / 2).normalize();
    up.crossVectors(right, ahead).normalize();
    right.crossVectors(ahead, up).normalize();
    this.quat.setFromRotationMatrix(basis.makeBasis(right, up, tmp.copy(ahead).negate()));
    const mean = (y[0]! + y[1]! + y[2]! + y[3]!) / 4, high = Math.max(...y) - mean;
    this.pos.set(x, mean, z).addScaledVector(up, this.spec.droop - this.sag(0) + radius + Math.max(0, high - 0.15) * 0.6);
    this.vel.set(0, 0, 0);
    this.spin.set(0, 0, 0);
    this.winch.release();
    this.drivetrain.gear = 0;
    this.pedal = 0;
    for (let i = 0; i < 4; i++) Object.assign(this.wheels[i]!, { comp: this.sag(i), rate: 0, omega: 0, slip: 0, sx: 0, sy: 0, air: 0 });
  }

  step(c: Controls): void {
    this.scrape = this.hit = 0;
    const fast = Math.abs(this.speed);
    // Steering eases off with speed; the pedal and the rack take a moment to move.
    const lock = this.spec.steer / (1 + (fast / 13) ** 2);
    const aim = clamp(c.steer, -1, 1) * lock, k = ease(7, STEP);
    const mid = lerp((this.wheels[0]!.steer + this.wheels[1]!.steer) / 2, aim, k);
    const wheelbase = this.spec.front + this.spec.rear, turn = Math.tan(mid) / wheelbase;
    this.wheels[0]!.steer = Math.atan((wheelbase * turn) / (1 + turn * this.spec.halfTrack));
    this.wheels[1]!.steer = Math.atan((wheelbase * turn) / (1 - turn * this.spec.halfTrack));
    const want = clamp(c.drive, -1, 1), v = this.speed;
    const against = (want < 0 && v > 0.7) || (want > 0 && v < -0.7);
    // Rolling back slowly on a hill, the pedal builds up against the brakes, so letting go of them does not lose more ground.
    this.pedal = against && fast > 2 ? 0 : lerp(this.pedal, want, ease(Math.abs(want) < Math.abs(this.pedal) ? 14 : 5, STEP));
    if (this.pedal * want < 0) this.pedal = 0;
    // Left alone at walking pace, the rig holds itself, unless the winch is pulling it.
    const hold = Math.abs(want) < 0.02 && fast < 0.7 && this.winch.state !== 'hooked';
    this.braking = against || c.handbrake;
    const brake = c.handbrake ? BRAKE : against ? BRAKE * 0.75 * Math.abs(want) : hold ? BRAKE * 0.8 : 0;
    for (let i = 0; i < SUBSTEPS; i++) this.advance(STEP / SUBSTEPS, brake);
  }

  private advance(dt: number, brake: number): void {
    const { spec, wheels, omega, tuning } = this;
    const mw = spec.wheelMass, R = spec.radius, rate = this.springRate, preload = this.preload();
    const iw = 0.85 * mw * R * R;
    up.set(0, 1, 0).applyQuaternion(this.quat);
    right.set(1, 0, 0).applyQuaternion(this.quat);
    ahead.set(0, 0, -1).applyQuaternion(this.quat);
    total.set(0, -spec.mass * GRAVITY, 0);
    moment.set(0, 0, 0);
    for (let i = 0; i < 4; i++) omega[i] = wheels[i]!.omega;
    this.drivetrain.drive(this.pedal, omega, dt, this.torque);

    for (let i = 0; i < 4; i++) {
      const w = wheels[i]!;
      // Strut force on the body, along the strut.
      const other = wheels[i ^ 1]!;
      let strut = Math.max(0, rate * w.comp + preload) + (w.rate > 0 ? spec.bump : spec.rebound) * tuning.damping * w.rate + spec.bar * (w.comp - other.comp);
      const over = w.comp - spec.travel * 0.86;
      if (over > 0) strut += rate * 5 * over * (1 + (over / (spec.travel * 0.14)) ** 2) + 1500 * Math.max(0, w.rate);
      if (w.comp < 0) strut += 120_000 * w.comp + 1800 * w.rate;
      this.hit = Math.max(this.hit, w.rate);

      axle.copy(right).multiplyScalar(Math.cos(w.steer)).addScaledVector(ahead, -Math.sin(w.steer));
      arm.set(0, 0, 0).addScaledVector(right, w.x).addScaledVector(up, w.comp - spec.droop).addScaledVector(ahead, -w.z);
      centre.addVectors(this.pos, arm);
      // Look all round the lower tyre for the ground, in the wheel's own plane.
      down.set(0, -1, 0).addScaledVector(axle, axle.y);
      if (down.lengthSq() < 0.05) down.copy(up).negate();
      down.normalize();
      fore.crossVectors(axle, down).normalize();
      let deep = 0, weight = 0;
      sum.set(0, 0, 0);
      w.contact.set(0, 0, 0);
      for (let edge = -1; edge <= 1; edge += 2) for (const [cos, sin] of RAYS) {
        point.copy(centre).addScaledVector(axle, edge * spec.width * 0.36).addScaledVector(down, cos * R).addScaledVector(fore, sin * R);
        const gap = this.terrain.height(point.x, point.z) - point.y;
        if (gap <= 0) continue;
        this.terrain.normal(point.x, point.z, n);
        const d = gap * n.y;
        sum.addScaledVector(n, d);
        w.contact.addScaledVector(point, d);
        weight += d;
        if (d > deep) deep = d;
      }
      w.load = w.push = w.slip = 0;
      let fx = 0;
      force.set(0, 0, 0);
      if (weight > 1e-9) {
        w.contact.divideScalar(weight);
        n.copy(sum).normalize();
        arm.subVectors(w.contact, this.pos);
        vel.crossVectors(this.spin, arm).add(this.vel).addScaledVector(up, w.rate);
        const load = Math.max(0, TYRE.k * Math.min(deep, 0.25) - TYRE.c * vel.dot(n));
        along.crossVectors(n, axle).normalize();
        side.crossVectors(along, n);
        const long = vel.dot(along), slip = long - w.omega * R, lat = vel.dot(side);
        const flow = Math.max(Math.abs(long), Math.abs(w.omega * R)) / TYRE.relax;
        // Tread blocks stretch until they slide, and relax as they roll out of the contact patch.
        w.sx = (w.sx + slip * dt) / (1 + flow * dt);
        w.sy = (w.sy + lat * dt) / (1 + flow * dt);
        fx = -TYRE.tread * w.sx - TYRE.treadC * slip;
        let fy = -TYRE.tread * w.sy - TYRE.treadC * lat;
        const kind = this.terrain.top?.(w.contact.x, w.contact.z)?.kind;
        w.on = kind ?? 'ground';
        const surface = (kind === 'rock' ? 1.02 : kind === 'log' ? 0.85 : this.ground.grip) * (this.terrain.grip?.(w.contact.x, w.contact.z) ?? 1);
        const sliding = Math.hypot(slip, lat);
        const most = surface * spec.grip * tuning.grip * (TYRE.slide + (1 - TYRE.slide) * Math.exp(-((sliding / 2.2) ** 2))) * load;
        const size = Math.hypot(fx, fy);
        if (size > most) {
          const s = most / size;
          fx *= s; fy *= s;
          w.sx = -fx / TYRE.tread;
          w.sy = -fy / TYRE.tread;
        }
        force.addScaledVector(n, load).addScaledVector(along, fx).addScaledVector(side, fy);
        w.load = load;
        w.push = fx;
        w.slip = sliding;
        w.air = 0;
      } else {
        w.sx = w.sy = 0;
        w.air += dt;
        w.contact.copy(centre).addScaledVector(down, R);
        arm.subVectors(w.contact, this.pos);
      }
      // Along the strut the tyre pushes the wheel; across it, straight into the body.
      const fu = force.dot(up);
      this.fu[i] = (fu - strut) / mw - GRAVITY * up.y;
      force.addScaledVector(up, strut - fu);
      // The body also carries the wheel's weight across the strut.
      force.y -= mw * GRAVITY * (1 - up.y * up.y);
      force.x += mw * GRAVITY * up.y * up.x;
      force.z += mw * GRAVITY * up.y * up.z;
      total.add(force);
      moment.add(tmp.crossVectors(arm, force));
      this.roll[i] = (brake * (i < 2 ? 1 : 0.9) + w.load * R * this.ground.drag + 2) * dt / iw;
      omega[i] = w.omega + ((this.torque[i]! - fx * R) / iw) * dt;
    }

    this.drivetrain.couple(omega);
    for (let i = 0; i < 4; i++) {
      const o = omega[i]!, r = this.roll[i]!;
      omega[i] = Math.abs(o) <= r ? 0 : clamp(o - Math.sign(o) * r, -250, 250);
    }
    if (brake === 0) this.drivetrain.couple(omega);
    for (let i = 0; i < 4; i++) {
      const w = wheels[i]!;
      // Spinning a wheel up twists the body the other way; that is how throttle changes pitch in the air.
      moment.addScaledVector(right, (iw * (omega[i]! - w.omega)) / dt * Math.cos(w.steer));
      w.omega = omega[i]!;
      w.angle = (w.angle + w.omega * dt) % (Math.PI * 2);
      this.lift[i] = this.pointUp(w);
    }

    // Body shell against the ground.
    for (const h of spec.hull) {
      point.set(h[0], h[1], h[2]).applyQuaternion(this.quat);
      const gap = this.terrain.height(point.x + this.pos.x, point.z + this.pos.z) - point.y - this.pos.y;
      if (gap <= 0) continue;
      this.terrain.normal(point.x + this.pos.x, point.z + this.pos.z, n);
      vel.crossVectors(this.spin, point).add(this.vel);
      const vn = vel.dot(n), press = clamp(HULL.k * gap * n.y - HULL.c * vn, 0, 90_000);
      vel.addScaledVector(n, -vn);
      force.copy(n).multiplyScalar(press).addScaledVector(vel, (-HULL.grip * press) / (vel.length() + 0.25));
      this.scrape = Math.max(this.scrape, press);
      total.add(force);
      moment.add(tmp.crossVectors(point, force));
    }

    this.fairlead(hook);
    arm.subVectors(hook, this.pos);
    vel.crossVectors(this.spin, arm).add(this.vel);
    this.winch.step(dt, hook, vel, spec.mass * GRAVITY * 1.9, pull);
    total.add(pull);
    moment.add(tmp.crossVectors(arm, pull));

    total.addScaledVector(this.vel, -spec.drag * this.vel.length() - 12);
    this.vel.addScaledVector(total, dt / spec.mass);
    // Rotation, in the body's own axes.
    inverse.copy(this.quat).invert();
    moment.applyQuaternion(inverse);
    tmp.copy(this.spin).applyQuaternion(inverse);
    const I = this.inertia;
    force.set((I.y - I.z) * tmp.y * tmp.z, (I.z - I.x) * tmp.z * tmp.x, (I.x - I.y) * tmp.x * tmp.y).add(moment);
    tmp.set(tmp.x + (force.x / I.x) * dt, tmp.y + (force.y / I.y) * dt, tmp.z + (force.z / I.z) * dt).multiplyScalar(1 - 0.12 * dt);
    this.spin.copy(tmp.applyQuaternion(this.quat)).clampLength(0, 14);
    this.vel.clampLength(0, 90);

    for (let i = 0; i < 4; i++) {
      const w = wheels[i]!;
      // The wheel keeps its own momentum: whatever the body gained at the strut, the wheel did not.
      w.rate = clamp(w.rate + this.fu[i]! * dt - (this.pointUp(w) - this.lift[i]!), -12, 12);
      w.comp += w.rate * dt;
      if (w.comp < -0.05) { w.comp = -0.05; w.rate = Math.max(0, w.rate); }
      if (w.comp > spec.travel + 0.05) { w.comp = spec.travel + 0.05; w.rate = Math.min(0, w.rate); }
    }
    this.pos.addScaledVector(this.vel, dt);
    const s = this.spin;
    spin.set(s.x * dt * 0.5, s.y * dt * 0.5, s.z * dt * 0.5, 0).multiply(this.quat);
    this.quat.set(this.quat.x + spin.x, this.quat.y + spin.y, this.quat.z + spin.z, this.quat.w + spin.w).normalize();
  }

  /** Speed of the body at a wheel's strut, along the strut. */
  private pointUp(w: Wheel): number {
    tmp.set(0, 0, 0).addScaledVector(right, w.x).addScaledVector(up, w.comp - this.spec.droop).addScaledVector(ahead, -w.z);
    return vel.crossVectors(this.spin, tmp).add(this.vel).dot(up);
  }
}
