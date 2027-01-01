import { clamp } from '../core/math';
import type { Trail } from '../terrains/trail';
import type { Controls, Vehicle } from './vehicle';

const LOOK = 4.5;

/** Follows the trail at a steady speed. Drives the scene behind the menu, and proves in tests that every course can be finished. */
export class Autopilot {
  s = 0;
  private held = 0;
  readonly controls: Controls = { drive: 0, steer: 0, handbrake: false };

  steer(vehicle: Vehicle, trail: Trail, speed: number): Controls {
    const { pos } = vehicle, f = vehicle.forward();
    const near = trail.nearest(pos.x, pos.z, this.s);
    this.s = near.s;
    const v = vehicle.speed, aim = trail.at(near.s + LOOK + Math.abs(v) * 0.7);
    const dx = aim.x - pos.x, dz = aim.z - pos.z, flat = Math.hypot(f.x, f.z) || 1;
    const across = (dz * f.x - dx * f.z) / flat, ahead = (dx * f.x + dz * f.z) / flat;
    const bend = (2 * across) / (dx * dx + dz * dz);
    this.controls.steer = clamp((Math.atan(bend * (vehicle.spec.front + vehicle.spec.rear)) / vehicle.spec.steer) * (1 + (v / 13) ** 2) * (ahead < 0 ? 3 : 1.15), -1, 1);
    // Slow for bends; build up pedal while held back.
    const far = trail.at(near.s + 10 + Math.abs(v) * 1.2), turn = Math.abs(far.dx * f.z - far.dz * f.x) / flat;
    const want = speed / (1 + turn * speed * 0.16), error = want - v;
    this.held = clamp(this.held + error * 0.012, 0, 1);
    this.controls.drive = clamp(error * 0.45 + this.held, error < -1.5 ? -0.6 : 0, 1);
    return this.controls;
  }
}
