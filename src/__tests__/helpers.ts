import { Vector3 } from 'three';
import { STEP, Vehicle, type Controls, type Terrain } from '../physics/vehicle';
import { RIGS, type RigId } from '../rigs/specs';

export const IDLE: Controls = { drive: 0, steer: 0, handbrake: false };
export const GAS: Controls = { drive: 1, steer: 0, handbrake: false };

/** A plane climbing towards -z, which is straight ahead for a rig placed by `on`. */
export function slope(degrees: number, grip: (x: number, z: number) => number = () => 1): Terrain {
  const k = Math.tan((degrees * Math.PI) / 180);
  return { height: (_x, z) => -z * k, normal: (_x, _z, out: Vector3) => out.set(0, 1, k).normalize(), grip };
}
export const flat = slope(0);

export function on(terrain: Terrain, id: RigId = 'nomad'): Vehicle {
  const v = new Vehicle(RIGS.find((r) => r.id === id)!, terrain);
  v.place(0, 0, 0, -1);
  return v;
}

export function drive(v: Vehicle, seconds: number, c: Controls = IDLE, each?: () => void): void {
  for (let i = 0; i < seconds / STEP; i++) { v.step(c); each?.(); }
}

export const finite = (v: Vehicle) => [...v.pos.toArray(), ...v.quat.toArray(), ...v.vel.toArray(), ...v.spin.toArray(), ...v.wheels.flatMap((w) => [w.comp, w.omega, w.load])].every(Number.isFinite);
