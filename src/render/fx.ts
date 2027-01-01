import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Points, Quaternion, ShaderMaterial, TorusGeometry, Vector3 } from 'three';
import { clamp } from '../core/math';
import type { Vehicle } from '../physics/vehicle';
import type { Course } from '../terrains/course';
import type { Theme } from './themes';

const COUNT = 1100;

/** Dust, sand and grit thrown up by the tyres. */
export class Dust {
  readonly points: Points;
  private readonly pos = new Float32Array(COUNT * 3);
  private readonly look = new Float32Array(COUNT * 4);
  private readonly vel = new Float32Array(COUNT * 3);
  private readonly life = new Float32Array(COUNT);
  private readonly span = new Float32Array(COUNT).fill(1);
  private readonly kind = new Float32Array(COUNT);
  private readonly owed = new Float32Array(4);
  private next = 0;

  constructor(theme: Theme, private readonly sand: boolean) {
    const g = new BufferGeometry(), c = new Color(theme.dust);
    g.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('look', new BufferAttribute(this.look, 4).setUsage(DynamicDrawUsage));
    const m = new ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { color: { value: c }, height: { value: 900 } },
      vertexShader: `attribute vec4 look; varying vec3 vLook; uniform float height;
        void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); vLook = look.yzw; gl_Position = projectionMatrix * p; gl_PointSize = min(look.x * height * projectionMatrix[1][1] * 0.5 / max(-p.z, 0.3), 420.0); }`,
      fragmentShader: `uniform vec3 color; varying vec3 vLook;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){ vec2 p = gl_PointCoord - 0.5; float r = length(p) * 2.0; if (r > 1.0) discard;
          float puff = smoothstep(1.0, 0.0, r) * (0.45 + 0.75 * n(p * 5.0 + vLook.z * 40.0));
          float a = vLook.x * mix(puff, smoothstep(1.0, 0.7, r), vLook.y);
          gl_FragColor = vec4(mix(color * (1.0 + 0.22 * (0.5 - gl_PointCoord.y)), color * 0.55, vLook.y), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.points = new Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  private emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, span: number, grit: boolean): void {
    const i = this.next;
    this.next = (i + 1) % COUNT;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.life[i] = this.span[i] = span;
    this.kind[i] = grit ? 1 : 0;
    this.look[i * 4 + 3] = Math.random();
  }

  update(dt: number, vehicle: Vehicle, height: number): void {
    (this.points.material as ShaderMaterial).uniforms.height!.value = height;
    const r = () => Math.random() - 0.5, f = vehicle.forward(FORE);
    vehicle.wheels.forEach((w, i) => {
      if (w.air > 0.05 || w.load < 200 || w.on === 'log') return;
      const roll = Math.abs(w.omega) * vehicle.spec.radius, spin = clamp(w.slip - 0.4, 0, 12), soft = w.on === 'rock' ? 0.35 : 1;
      this.owed[i]! += dt * soft * (spin * 9 + Math.max(0, roll - 2.5) * (this.sand ? 4.5 : 2));
      const back = Math.sign(w.omega) * Math.min(roll, 22);
      for (; this.owed[i]! > 1; this.owed[i]!--) {
        const c = w.contact, kick = this.sand ? 0.34 : 0.2, grit = Math.random() < (this.sand ? 0.3 : 0.22);
        const spread = 0.5 + back * 0.09, k = grit ? 0.5 : 0.22;
        this.emit(c.x + r() * 0.3, c.y + 0.06, c.z + r() * 0.3,
          vehicle.vel.x * 0.55 - f.x * back * k + r() * spread, 0.5 + Math.abs(back) * kick * (grit ? 1 : 0.55) * Math.random(), vehicle.vel.z * 0.55 - f.z * back * k + r() * spread,
          grit ? 0.7 + Math.random() * 0.5 : 0.9 + Math.random() * (this.sand ? 1.5 : 1.1), grit);
      }
    });
    const { pos, vel, life, look, kind } = this, drag = Math.exp(-1.9 * dt);
    for (let i = 0; i < COUNT; i++) {
      if (life[i]! <= 0) { look[i * 4] = 0; continue; }
      life[i]! -= dt;
      const t = 1 - Math.max(0, life[i]!) / this.span[i]!, grit = kind[i]!;
      const d = grit ? 1 : drag;
      vel[i * 3]! *= d;
      vel[i * 3 + 2]! *= d;
      vel[i * 3 + 1] = vel[i * 3 + 1]! * d - (grit ? 9 : 0.15) * dt;
      for (let k = 0; k < 3; k++) pos[i * 3 + k]! += vel[i * 3 + k]! * dt;
      look[i * 4] = grit ? 0.045 : 0.3 + t * 1.9;
      look[i * 4 + 1] = grit ? 0.9 * (1 - t) : 0.34 * (1 - t) * Math.min(1, t * 9);
      look[i * 4 + 2] = grit;
    }
    this.points.geometry.getAttribute('position').needsUpdate = true;
    this.points.geometry.getAttribute('look').needsUpdate = true;
  }
}
const FORE = new Vector3();

const MARKS = 320;
/** Tyre tracks pressed into the ground behind each wheel. */
export class Tracks {
  readonly mesh: Mesh;
  private readonly pos = new Float32Array(4 * MARKS * 4 * 3);
  private readonly col = new Float32Array(4 * MARKS * 4 * 4);
  private readonly last = [0, 1, 2, 3].map(() => ({ at: new Vector3(), a: new Vector3(), b: new Vector3(), on: false, n: 0 }));

  constructor(private readonly course: Course, sand: boolean) {
    const g = new BufferGeometry(), index = new Uint32Array(4 * MARKS * 6);
    for (let i = 0; i < 4 * MARKS; i++) index.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    g.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('color', new BufferAttribute(this.col, 4).setUsage(DynamicDrawUsage));
    g.setIndex(new BufferAttribute(index, 1));
    this.mesh = new Mesh(g, new MeshBasicMaterial({ vertexColors: true, color: 0x1c0f06, transparent: true, opacity: sand ? 0.42 : 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: DoubleSide }));
    this.mesh.frustumCulled = false;
  }

  reset(): void { for (const l of this.last) l.on = false; }

  update(vehicle: Vehicle): void {
    let changed = false;
    SIDE.set(1, 0, 0).applyQuaternion(vehicle.quat).setY(0).normalize();
    vehicle.wheels.forEach((w, i) => {
      const l = this.last[i]!;
      if (w.air > 0 || w.on !== 'ground') { l.on = false; return; }
      if (l.on && l.at.distanceToSquared(w.contact) < 0.045) return;
      const half = vehicle.spec.width * 0.42, c = w.contact;
      const edge = (s: number, out: Vector3) => { out.set(c.x + SIDE.x * s * half, 0, c.z + SIDE.z * s * half); out.y = this.course.surface.ground(out.x, out.z) + 0.018; return out; };
      edge(-1, A); edge(1, B);
      if (l.on && l.at.distanceToSquared(c) < 4) {
        const q = (i * MARKS + (l.n++ % MARKS)) * 4, a = clamp(w.load / 5000, 0.45, 0.8) * (l.n % 2 ? 1 : 0.88);
        [l.a, l.b, A, B].forEach((p, k) => { p.toArray(this.pos, (q + k) * 3); this.col.set([1, 1, 1, a], (q + k) * 4); });
        changed = true;
      }
      l.a.copy(A); l.b.copy(B); l.at.copy(c); l.on = true;
    });
    if (changed) { this.mesh.geometry.getAttribute('position').needsUpdate = true; this.mesh.geometry.getAttribute('color').needsUpdate = true; }
  }
}
const SIDE = new Vector3(), A = new Vector3(), B = new Vector3();

const LINKS = 14;
/** The winch cable, straight when it pulls and sagging when slack. */
export class Cable {
  readonly group = new Group();
  private readonly links: Mesh[];
  private readonly hook: Mesh;

  constructor() {
    const steel = new MeshStandardMaterial({ color: 0xc8cdd2, roughness: 0.3, metalness: 0.9 }), g = new CylinderGeometry(0.013, 0.013, 1, 6).translate(0, 0.5, 0);
    this.links = Array.from({ length: LINKS }, () => new Mesh(g, steel));
    this.hook = new Mesh(new TorusGeometry(0.085, 0.024, 8, 18), new MeshStandardMaterial({ color: 0xe0381c, roughness: 0.4, metalness: 0.4 }));
    for (const l of this.links) l.castShadow = true;
    this.group.add(...this.links, this.hook);
    this.group.visible = false;
  }

  update(vehicle: Vehicle, time: number): void {
    const { winch } = vehicle;
    this.group.visible = winch.state !== 'stowed';
    if (!this.group.visible) return;
    vehicle.fairlead(A);
    B.subVectors(winch.point, A);
    const full = B.length();
    if (winch.state === 'shooting') B.multiplyScalar(Math.min(1, winch.flown / full));
    const reach = B.length(), sag = winch.state === 'shooting' ? 0.25 : clamp(winch.length - full, 0, 0.3) * 1.6;
    const wave = winch.state === 'shooting' ? 0.12 : winch.tension > 100 ? 0.004 : 0.01;
    const at = (t: number, out: Vector3) => out.copy(A).addScaledVector(B, t).setY(A.y + B.y * t - sag * 4 * t * (1 - t) + Math.sin(t * 18 - time * 38) * wave * Math.sin(t * Math.PI));
    this.links.forEach((l, i) => {
      at(i / LINKS, FROM);
      at((i + 1) / LINKS, TO).sub(FROM);
      const d = TO.length() || 1e-6;
      l.position.copy(FROM);
      l.quaternion.copy(Q.setFromUnitVectors(UP, TO.divideScalar(d)));
      l.scale.set(1, d, 1);
    });
    this.hook.position.copy(A).add(B);
    this.hook.rotation.set(0, Math.atan2(B.x, B.z) + Math.PI / 2, 0);
    this.hook.visible = reach > 0.1;
  }
}
const FROM = new Vector3(), TO = new Vector3(), UP = new Vector3(0, 1, 0), Q = new Quaternion();
