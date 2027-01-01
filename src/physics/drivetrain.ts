import type { RigSpec } from '../rigs/specs';
import { clamp, ease } from '../core/math';

export type DriveMode = '2WD' | '4H' | '4L';
export const MODES: readonly DriveMode[] = ['2WD', '4H', '4L'];
/** Torque multiplication of the low-range gears. */
export const LOW_RANGE = 2.8;
/** In low range the engine is held below this share of the redline, for fine control. */
const LOW_LIMIT = 0.72;
/** Torque converter: extra torque when the wheels are held still. */
const STALL_BOOST = 1.35;
const EFFICIENCY = 0.85;

/**
 * Engine, automatic gearbox, transfer case and two differentials.
 *
 * An open differential gives both wheels the same torque, whatever their speeds. A locked one gives both wheels
 * the same speed, whatever their torques. In 4H and 4L the transfer case locks the front and rear shafts together.
 */
export class Drivetrain {
  mode: DriveMode = '4H';
  frontLock = false;
  rearLock = false;
  gear = 0;
  rpm: number;
  /** Total torque at the wheels, N m. */
  torque = 0;
  private shiftT = 0;

  constructor(readonly spec: RigSpec) { this.rpm = spec.engine.idle; }

  ratio(gear = this.gear): number {
    return this.spec.engine.gears[gear]! * this.spec.engine.final * (this.mode === '4L' ? LOW_RANGE : 1);
  }

  get redline(): number { return this.spec.engine.redline * (this.mode === '4L' ? LOW_LIMIT : 1); }

  engineTorque(rpm: number): number {
    const e = this.spec.engine, x = (rpm - e.peak) / (rpm < e.peak ? e.peak * 1.6 : (e.redline - e.peak) * 1.55);
    return e.torque * Math.max(0, 1 - x * x) * clamp((this.redline - rpm) / 150, 0, 1);
  }

  /** Mean speed of the driven shafts, rad/s. */
  shaft(omega: ArrayLike<number>): number {
    const rear = (omega[2]! + omega[3]!) / 2;
    return this.mode === '2WD' ? rear : (rear + (omega[0]! + omega[1]!) / 2) / 2;
  }

  /** Works out this step's wheel torques. `throttle` is -1 (full reverse) to 1. */
  drive(throttle: number, omega: ArrayLike<number>, dt: number, out: Float64Array): void {
    const shaft = this.shaft(omega), dir = throttle < 0 ? -1 : 1, amount = Math.abs(throttle);
    const toRpm = 60 / (2 * Math.PI), e = this.spec.engine;
    this.shiftT = Math.max(0, this.shiftT - dt);
    if (this.mode === '4L' || throttle < 0) this.gear = 0;
    else if (this.shiftT === 0) {
      const rpm = Math.abs(shaft) * this.ratio() * toRpm;
      if (rpm > e.redline * 0.88 && this.gear < e.gears.length - 1) { this.gear++; this.shiftT = 0.35; }
      else if (this.gear > 0 && Math.abs(shaft) * this.ratio(this.gear - 1) * toRpm < e.redline * (0.42 + 0.22 * amount)) { this.gear--; this.shiftT = 0.35; }
    }
    const ratio = this.ratio(), turning = shaft * dir * ratio * toRpm;
    // The converter lets the engine rev above the shaft at low speed.
    const stall = e.idle + amount * (e.peak * 0.8 - e.idle);
    const rpm = Math.max(turning, stall);
    const boost = 1 + (STALL_BOOST - 1) * clamp(1 - turning / stall, 0, 1);
    this.torque = amount * this.engineTorque(rpm) * boost * ratio * EFFICIENCY * dir;
    // Engine braking, stronger in low gears.
    const braking = (1 - amount) + clamp((turning - this.redline) / 400, 0, 2);
    this.torque -= shaft * braking * 0.0011 * e.torque * ratio * ratio * 0.18;
    this.rpm += (clamp(rpm, e.idle, e.redline) - this.rpm) * ease(14, dt);
    const share = this.mode === '2WD' ? this.torque / 2 : this.torque / 4;
    out[0] = out[1] = this.mode === '2WD' ? 0 : share;
    out[2] = out[3] = share;
  }

  /** Applies the locks as rigid couplings between equal wheels: momentum is shared, none is added. */
  couple(omega: Float64Array): void {
    if (this.frontLock && this.mode !== '2WD') omega[0] = omega[1] = (omega[0]! + omega[1]!) / 2;
    if (this.rearLock) omega[2] = omega[3] = (omega[2]! + omega[3]!) / 2;
    if (this.mode !== '2WD') {
      const half = (omega[0]! + omega[1]! - omega[2]! - omega[3]!) / 4;
      omega[0]! -= half; omega[1]! -= half;
      omega[2]! += half; omega[3]! += half;
    }
  }
}
