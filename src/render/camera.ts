import { PerspectiveCamera, Vector3 } from 'three';
import { clamp, ease, lerp } from '../core/math';
import type { RigId } from '../rigs/specs';
import type { Vehicle } from '../physics/vehicle';
import type { Surface } from '../terrains/surface';
import type { RigModel } from './rig';

export type View = 'chase' | 'wheel' | 'hood';
export const VIEWS: readonly View[] = ['chase', 'wheel', 'hood'];
export const VIEW_NAMES: Record<View, string> = { chase: 'Chase orbit', wheel: 'Suspension cam', hood: 'Hood cam' };
const HOOD: Record<RigId, [number, number]> = { nomad: [0.86, -0.56], dune: [1.06, -0.9], atlas: [0.98, -1.05] };
const WHEELS = ['front left', 'front right', 'rear left', 'rear right'];

const f = new Vector3(), want = new Vector3(), look = new Vector3();

export class CameraRig {
  readonly camera = new PerspectiveCamera(50, 1, 0.08, 2600);
  view: View = 'chase';
  /** Which wheel the suspension camera watches. */
  wheel = 0;
  /** Orbit set by the player, relative to the rig's heading. */
  yaw = 0.35; tilt = 0.26; distance = 6.6;
  private heading = 0;
  private idle = 9;
  private readonly at = new Vector3();
  private readonly target = new Vector3();
  private fresh = true;
  /** Upward shift of the picture, as a share of its height. */
  private lift = 0;

  next(): string {
    this.view = VIEWS[(VIEWS.indexOf(this.view) + 1) % VIEWS.length]!;
    this.fresh = true;
    return this.label();
  }
  label(): string { return this.view === 'wheel' ? `${VIEW_NAMES.wheel}, ${WHEELS[this.wheel]}` : VIEW_NAMES[this.view]; }
  cut(): void { this.fresh = true; }

  orbit(dx: number, dy: number): void {
    this.yaw -= dx;
    this.tilt = clamp(this.tilt + dy, -0.12, 1.35);
    this.idle = 0;
  }
  zoom(k: number): void { this.distance = clamp(this.distance * k, 3.2, 22); }

  /** `free` orbits at a fixed heading: used by photo mode and the menu. */
  update(dt: number, vehicle: Vehicle, model: RigModel, surface: Surface, free: boolean): void {
    const { camera } = this, pos = model.group.position, speed = vehicle.vel.length();
    vehicle.forward(f);
    const heading = Math.atan2(-f.x, -f.z), snap = this.fresh;
    this.fresh = false;
    let turn = heading - this.heading;
    turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
    if (!free) this.heading += turn * (snap ? 1 : ease(2.6, dt));
    camera.up.set(0, 1, 0);
    let fov = 50;
    if (this.view === 'chase' || free) {
      this.idle += dt;
      // After a while without input the view drifts back behind the rig when moving.
      if (!free && this.idle > 3.5 && speed > 3) { this.yaw *= 1 - ease(0.7, dt); this.tilt = lerp(this.tilt, 0.24, ease(0.5, dt)); }
      const a = this.heading + this.yaw, flat = Math.cos(this.tilt) * this.distance;
      look.copy(pos).y += 0.32;
      if (snap) this.target.copy(look); else { this.target.x = look.x; this.target.z = look.z; this.target.y = lerp(this.target.y, look.y, ease(9, dt)); }
      want.set(this.target.x + Math.sin(a) * flat, this.target.y + Math.sin(this.tilt) * this.distance, this.target.z + Math.cos(a) * flat);
      want.y = Math.max(want.y, surface.height(want.x, want.z) + 0.45);
      // Stay in front of anything standing between the camera and the rig.
      for (let t = 0.25; t < 1; t += 0.15) {
        const y = surface.height(lerp(this.target.x, want.x, t), lerp(this.target.z, want.z, t)) + 0.35;
        const line = lerp(this.target.y, want.y, t);
        if (y > line) want.y += (y - line) / t;
      }
      if (snap) this.at.copy(want); else { this.at.x = want.x; this.at.z = want.z; this.at.y = lerp(this.at.y, want.y, ease(7, dt)); }
      camera.position.copy(this.at);
      camera.lookAt(this.target);
      fov = 50 + clamp(speed - 8, 0, 22) * 0.6;
    } else if (this.view === 'wheel') {
      const w = vehicle.wheels[this.wheel]!, side = Math.sign(w.x), end = this.wheel < 2 ? -1 : 1;
      // Mounted on the body just ahead of the wheel, looking in past the tyre at the coilover.
      want.set(w.x - side * 0.02, -vehicle.spec.droop + vehicle.sag(0) + 0.14, w.z + end * 1.62).applyQuaternion(vehicle.quat).add(pos);
      want.y = Math.max(want.y, surface.height(want.x, want.z) + 0.2);
      model.coilover(this.wheel, look);
      camera.up.set(0, 1, 0).applyQuaternion(vehicle.quat).lerp(f.set(0, 1, 0), 0.5).normalize();
      camera.position.copy(want);
      camera.lookAt(look);
      fov = 58;
    } else {
      const [y, z] = HOOD[vehicle.spec.id];
      camera.position.set(0, y, z).applyQuaternion(vehicle.quat).add(pos);
      look.set(0, y - 1.1, z - 9).applyQuaternion(vehicle.quat).add(pos);
      camera.up.set(0, 1, 0).applyQuaternion(vehicle.quat);
      camera.lookAt(look);
      fov = 66;
    }
    // Narrow screens need a wider view to keep the rig in frame.
    if (camera.aspect < 1) fov *= 1 + (1 - camera.aspect) * 0.5;
    // While driving, lift the picture so the instruments along the bottom do not hide the wheels.
    const lift = free ? 0 : this.view === 'chase' ? 0.1 : this.view === 'wheel' ? 0.06 : 0;
    if (lift !== this.lift) { this.lift = lift; camera.setViewOffset(camera.aspect, 1, 0, lift, camera.aspect, 1); }
    if (Math.abs(camera.fov - fov) > 0.02) { camera.fov = snap ? fov : lerp(camera.fov, fov, ease(5, dt)); camera.updateProjectionMatrix(); }
  }
}
