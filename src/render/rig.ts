import { CylinderGeometry, type BufferGeometry, Group, type Material, Mesh, type MeshStandardMaterial, Quaternion, SphereGeometry, TorusGeometry, TubeGeometry, Curve, Vector3, Float32BufferAttribute } from 'three';
import type { Vehicle } from '../physics/vehicle';
import { makeBody } from './bodies';
import { Kit, makeWheel, type Paints } from './parts';

const Y = new Vector3(0, 1, 0), d = new Vector3(), q = new Quaternion();

/** Lays a unit-long part, built along +y from 0 to 1, between two points. */
function span(o: Mesh | Group, a: Vector3, b: Vector3, stretch = true): number {
  d.subVectors(b, a);
  const l = d.length() || 1e-6;
  o.position.copy(a);
  o.quaternion.copy(q.setFromUnitVectors(Y, d.divideScalar(l)));
  if (stretch) o.scale.y = l;
  return l;
}

const TURNS = 8;
/** A helical spring of unit length. The wire keeps its thickness: only the pitch follows `length`. */
class Coil {
  readonly mesh: Mesh;
  readonly length = { value: 0.4 };

  constructor(radius: number, wire: number, source: MeshStandardMaterial) {
    class Helix extends Curve<Vector3> {
      override getPoint(t: number, out = new Vector3()) {
        const a = t * TURNS * Math.PI * 2;
        return out.set(Math.cos(a) * radius, t, Math.sin(a) * radius);
      }
    }
    const around = 7, steps = TURNS * 18, curve = new Helix(), g = new TubeGeometry(curve, steps, wire, around);
    // Rebuild each ring upright around the wire so that it does not depend on the unit pitch.
    const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), rise = new Float32Array(pos.count), c = new Vector3();
    for (let i = 0; i <= steps; i++) for (let j = 0; j <= around; j++) {
      const k = i * (around + 1) + j, t = i / steps, a = (j / around) * Math.PI * 2;
      curve.getPoint(t, c);
      const nx = (c.x / radius) * Math.cos(a), ny = Math.sin(a), nz = (c.z / radius) * Math.cos(a);
      pos.setXYZ(k, c.x + nx * wire, ny * wire, c.z + nz * wire);
      nor.setXYZ(k, nx, ny, nz);
      rise[k] = t;
    }
    g.setAttribute('rise', new Float32BufferAttribute(rise, 1));
    const m = source.clone();
    m.onBeforeCompile = (s) => {
      s.uniforms.coil = this.length;
      s.vertexShader = s.vertexShader.replace('#include <common>', 'attribute float rise; uniform float coil;\n#include <common>').replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y += rise * coil;');
    };
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }
}

interface Corner {
  side: number; i: number;
  hub: Group; spin: Group;
  coil: Coil; body: Mesh; shaft: Mesh; seat: Mesh; half: Mesh; tie: Mesh | null;
  lower: Group; upper: Group | null;
  /** Fixed points on the chassis. */
  lowIn: Vector3; highIn: Vector3; top: Vector3; diff: Vector3; rack: Vector3;
}

const bolt = new Vector3(), ball = new Vector3(), high = new Vector3(), foot = new Vector3(), seatAt = new Vector3(), t = new Vector3();

/** The whole visible rig: body, wheels, and suspension links that follow the physics. */
export class RigModel {
  readonly group = new Group();
  readonly paints: Paints;
  private readonly corners: Corner[];

  constructor(readonly vehicle: Vehicle) {
    const { spec } = vehicle, { group, paints: p } = makeBody(spec);
    this.paints = p;
    this.group.add(group);
    const truck = spec.id === 'dune', rest = vehicle.sag(0) - spec.droop, lowY = rest - 0.03;
    const rod = new CylinderGeometry(1, 1, 1, 10).translate(0, 0.5, 0);
    const mesh = (g: BufferGeometry, m: Material, r: number) => { const o = new Mesh(g, m); o.scale.set(r, 1, r); o.castShadow = o.receiveShadow = true; this.group.add(o); return o; };

    // Differentials, shafts and the transfer case under the floor.
    const under = new Kit();
    for (const z of [-spec.front, spec.rear]) {
      under.add(p.frame, new SphereGeometry(0.135, 18, 12).scale(1, 1, 0.95), [0.06, lowY + 0.1, z]).drum(p.frame, 0.05, 0.42, [0, lowY + 0.1, z]);
      under.add(p.steel, new TorusGeometry(0.125, 0.014, 8, 20), [0.06, lowY + 0.1, z + 0.02]);
      under.box(p.frame, 0.56, 0.05, 0.5, [0, lowY - 0.02, z]).box(p.frame, 0.07, 0.3, 0.3, [-0.27, lowY + 0.12, z]).box(p.frame, 0.07, 0.3, 0.3, [0.27, lowY + 0.12, z]);
    }
    under.box(p.frame, 0.26, 0.2, 0.34, [0.06, lowY + 0.14, 0.1]).rod(p.steel, 0.026, [0.06, lowY + 0.1, -spec.front + 0.1], [0.06, lowY + 0.13, -0.06]).rod(p.steel, 0.026, [0.06, lowY + 0.13, 0.26], [0.06, lowY + 0.1, spec.rear - 0.1]);
    this.group.add(under.build());

    const wheel = makeWheel(p, spec.radius, spec.width);
    this.corners = vehicle.wheels.map((w, i) => {
      const side = i % 2 ? 1 : -1, trailing = truck && i > 1;
      const hub = new Group(), spin = new Group(), face = wheel.clone();
      if (side < 0) face.rotation.y = Math.PI;
      spin.add(face);
      const inner = -side * spec.width * 0.24;
      // Knuckle, hub carrier and brake caliper turn with the steering but do not spin.
      const knuckle = new Kit().box(p.frame, 0.07, 0.34, 0.1, [inner - side * 0.06, 0.01, 0]).drum(p.steel, 0.075, 0.13, [inner, 0, 0]).box(p.spring, 0.07, 0.13, 0.09, [inner + side * 0.04, 0.1, 0.13], [-0.6, 0, 0]).rod(p.frame, 0.022, [inner - side * 0.06, 0.02, 0], [inner - side * 0.07, 0.03, 0.2]);
      hub.add(spin, knuckle.build());
      this.group.add(hub);

      const lowIn = trailing ? new Vector3(side * 0.56, lowY + 0.08, w.z - 1.2) : new Vector3(side * 0.28, lowY, w.z), highIn = new Vector3(side * 0.31, lowY + 0.26, w.z);
      // Control arms, built unit length along +y, so `span` can aim them.
      const arm = (spread: number, r: number, m: Material) => {
        const k = new Kit();
        k.both((s) => { k.rod(m, r, [0, 0, s * spread], [0, 0.9, s * 0.05]).drum(p.frame, r * 1.7, 0.07, [0, 0, s * spread], 12); });
        k.add(p.steel, new SphereGeometry(r * 1.55, 12, 8), [0, 0.96, 0]).rod(m, r * 0.7, [0, 0.55, -spread * 0.5], [0, 0.55, spread * 0.5]);
        const g = k.build();
        this.group.add(g);
        return g;
      };
      const lower = trailing
        ? (() => { const g = new Kit().rod(p.frame, 0.05, [0, 0, 0], [0, 1, 0], 12).box(p.frame, 0.1, 0.5, 0.06, [0, 0.62, 0.05]).build(); this.group.add(g); return g; })()
        : arm(0.2, 0.024, p.frame);
      const upper = trailing ? null : arm(0.14, 0.018, p.steel);

      const reach = spec.travel + 0.34;
      const top = trailing ? new Vector3(side * 0.57, 0.95, w.z - 0.42) : new Vector3(side * 0.47, lowY + reach + (truck ? 0.02 : 0.06), w.z + (i < 2 ? 0.1 : -0.1));
      // Shock tower.
      const tower = new Kit();
      if (!trailing) {
        tower.rod(p.frame, 0.026, [side * 0.3, lowY + 0.24, top.z - 0.12], [top.x, top.y, top.z - 0.05]).rod(p.frame, 0.026, [side * 0.3, lowY + 0.24, top.z + 0.12], [top.x, top.y, top.z + 0.05]);
        tower.drum(p.frame, 0.032, 0.11, [top.x, top.y, top.z]);
      } else tower.rod(p.frame, 0.03, [side * 0.57, 0.95, w.z - 0.42], [side * 0.5, 0.2, w.z - 0.5]);
      // Remote reservoir.
      const rz = top.z + 0.12;
      tower.rod(p.shock, 0.03, [top.x - side * 0.05, top.y - 0.3, rz], [top.x - side * 0.05, top.y - 0.04, rz], 14);
      this.group.add(tower.build());
      const coil = new Coil(truck ? 0.078 : 0.07, truck ? 0.0125 : 0.0115, p.spring);
      this.group.add(coil.mesh);
      return {
        side, i, hub, spin, coil, lower, upper, lowIn, highIn, top, diff: new Vector3(side * 0.2 + 0.02, lowY + 0.1, w.z), rack: new Vector3(side * 0.22, lowY + 0.13, w.z + 0.2),
        body: mesh(rod, p.shock, 0.04), shaft: mesh(rod, p.steel, 0.016), seat: mesh(new CylinderGeometry(1, 1, 0.024, 20), p.frame, truck ? 0.095 : 0.087),
        half: mesh(rod, p.frame, 0.026), tie: i < 2 ? mesh(rod, p.steel, 0.014) : null,
      };
    });
    this.update();
  }

  /** `ahead` is play time the physics has not stepped yet; moving on by it keeps motion smooth on any display. */
  update(ahead = 0): void {
    const { vehicle } = this, { spec } = vehicle;
    this.group.position.copy(vehicle.pos).addScaledVector(vehicle.vel, ahead);
    this.group.quaternion.copy(vehicle.quat);
    for (const c of this.corners) {
      const w = vehicle.wheels[c.i]!, { side } = c;
      c.hub.position.set(w.x, w.comp - spec.droop, w.z);
      c.hub.rotation.y = -w.steer;
      c.spin.rotation.x = -w.angle;
      const ballX = -side * (spec.width * 0.24 + 0.06);
      ball.set(ballX, -0.13, 0).add(c.hub.position);
      high.set(ballX, 0.15, 0).add(c.hub.position);
      if (c.upper) {
        this.aim(c.lower, c.lowIn, ball);
        this.aim(c.upper, c.highIn, high);
      } else { ball.y += 0.1; span(c.lower, c.lowIn, ball); }
      // Half shaft to the hub, steering link to the knuckle.
      span(c.half, c.diff, t.set(ballX + side * 0.02, 0, 0).add(c.hub.position));
      if (c.tie) { t.set(-side * (spec.width * 0.24 + 0.07), 0.03, 0.2).applyAxisAngle(Y, -w.steer).add(c.hub.position); span(c.tie, c.rack, t); }
      // The coilover stands on the lower arm.
      foot.lerpVectors(c.lowIn, ball, c.upper ? 0.66 : 0.8).y += 0.035;
      const l = d.subVectors(c.top, foot).length(), fixed = spec.travel * (c.upper ? 0.5 : 0.6) + 0.1;
      span(c.shaft, foot, c.top, false);
      c.shaft.scale.y = l - 0.06;
      bolt.copy(d.subVectors(foot, c.top).divideScalar(l));
      t.copy(c.top).addScaledVector(bolt, Math.min(fixed, l - 0.08));
      span(c.body, c.top, t);
      seatAt.copy(foot).addScaledVector(bolt, -0.05);
      c.seat.position.copy(seatAt);
      c.seat.quaternion.copy(c.shaft.quaternion);
      c.coil.mesh.position.copy(seatAt);
      c.coil.mesh.quaternion.copy(c.shaft.quaternion);
      c.coil.length.value = l - 0.05 - 0.075;
    }
  }

  /** Swings an arm about its fore-and-aft pivot. The flat side stays level with the pivot axis. */
  private aim(arm: Group, from: Vector3, to: Vector3): void {
    arm.position.copy(from);
    const dx = to.x - from.x, dy = to.y - from.y;
    arm.rotation.set(0, 0, Math.atan2(-dx, dy));
    arm.scale.y = Math.hypot(dx, dy);
  }

  /** World position of a coilover, for the suspension camera. */
  coilover(i: number, out: Vector3): Vector3 {
    const c = this.corners[i]!;
    return out.lerpVectors(c.top, c.hub.position, 0.62).applyQuaternion(this.group.quaternion).add(this.group.position);
  }

  dispose(): void {
    this.group.traverse((o) => { if (o instanceof Mesh) o.geometry.dispose(); });
    for (const m of Object.values(this.paints)) m.dispose();
    for (const c of this.corners) (c.coil.mesh.material as Material).dispose();
  }
}
