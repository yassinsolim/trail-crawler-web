import { AdditiveBlending, BoxGeometry, BufferAttribute, type BufferGeometry, Color, CircleGeometry, ConeGeometry, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, Sprite, SpriteMaterial, TorusGeometry, Vector3, type Texture } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise, random } from '../core/math';
import type { Course, PropKind } from '../terrains/course';
import { painted } from './shared';

type Painted = [BufferGeometry, number];
const merge = (list: Painted[]): BufferGeometry => mergeGeometries(list.map(([g, color]) => {
  const f = g.index ? g.toNonIndexed() : g, n = f.getAttribute('position').count, c = new Color(color), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  f.setAttribute('color', new BufferAttribute(a, 3));
  return f;
}))!;
const stick = (r0: number, r1: number, a: Vector3, b: Vector3, sides = 5): BufferGeometry => {
  const d = b.clone().sub(a), l = d.length(), g = new CylinderGeometry(r1, r0, l, sides, 1);
  return g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
};
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** A lump of foliage with an uneven outline. */
const tuft = (r: number, x: number, y: number, z: number, seed: number, flat = 0.75): BufferGeometry => {
  const g = new IcosahedronGeometry(r, 2), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const k = 1 + 0.42 * noise(p.getX(i) * 4.5 / r + seed, p.getZ(i) * 4.5 / r + p.getY(i) * 5 / r, 3); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * flat, p.getZ(i) * k); }
  g.computeVertexNormals();
  return g.translate(x, y, z);
};

const SHAPES: Record<PropKind, () => BufferGeometry> = {
  shrub: () => merge([[tuft(0.42, 0, 0.25, 0, 1), 0x6d7444], [tuft(0.3, 0.34, 0.18, 0.12, 2), 0x7d8350], [tuft(0.27, -0.28, 0.2, 0.2, 3), 0x5f683c]]),
  pinyon: () => merge([[stick(0.13, 0.08, v(0, -0.3, 0), v(0.12, 1.1, 0.05)), 0x5c4433], [tuft(0.8, 0.1, 1.5, 0, 4), 0x46552f], [tuft(0.62, 0.62, 1.15, 0.3, 5), 0x506036], [tuft(0.6, -0.5, 1.25, -0.25, 6), 0x3d4c2a], [tuft(0.48, 0, 2.05, 0.15, 7), 0x56673b]]),
  snag: () => merge([[stick(0.14, 0.09, v(0, -0.3, 0), v(0.1, 1.3, 0.1), 6), 0x8b7a69], [stick(0.09, 0.03, v(0.1, 1.2, 0.1), v(0.75, 2.3, 0.2)), 0x93826f], [stick(0.08, 0.02, v(0.08, 1, 0.1), v(-0.7, 1.9, -0.2)), 0x93826f], [stick(0.05, 0.015, v(0.4, 1.7, 0.15), v(0.3, 2.6, 0.6)), 0x9a8a77], [stick(0.05, 0.015, v(-0.35, 1.5, -0.05), v(-0.9, 1.6, 0.5)), 0x9a8a77]]),
  grass: () => merge(Array.from({ length: 13 }, (_, i): Painted => { const a = i * 2.4, r = 0.06 + (i % 4) * 0.05, h = 0.45 + (i % 3) * 0.16; return [new ConeGeometry(0.022, h, 3, 1).translate(0, h / 2, 0).rotateX(Math.cos(a) * 0.4).rotateZ(Math.sin(a) * 0.4).translate(Math.sin(a) * -r, -0.03, Math.cos(a) * r), i % 2 ? 0xa59a58 : 0x8c8c4b]; })),
  palm: () => {
    const list: Painted[] = [], top = v(0.9, 6.2, 0);
    let p = v(0, -0.4, 0);
    for (let i = 1; i <= 6; i++) { const t = i / 6, q = v(0.9 * t * t, -0.4 + 6.6 * t, 0); list.push([stick(0.2 - t * 0.06, 0.19 - t * 0.06, p, q, 7), i % 2 ? 0x7c6248 : 0x6c543c]); p = q; }
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2, droop = 0.25 + (i % 3) * 0.28, g = new PlaneGeometry(0.62, 2.9, 2, 7), q = g.getAttribute('position');
      for (let k = 0; k < q.count; k++) { const t = (q.getY(k) + 1.45) / 2.9, w = Math.sin(Math.min(1, t * 1.15 + 0.08) * Math.PI) * 0.9 + 0.1, x = q.getX(k) * w; q.setXYZ(k, x, 0.7 * t * (1 - droop) - t * t * (0.9 + droop) - Math.abs(x) * 0.45, t * 2.7); }
      g.computeVertexNormals();
      list.push([g.rotateY(a).translate(top.x, top.y, top.z), i % 2 ? 0x5d7434 : 0x6f8540]);
    }
    return merge(list);
  },
  pine: () => merge([[stick(0.16, 0.08, v(0, -0.3, 0), v(0, 3, 0), 6), 0x57432f], ...[0, 1, 2, 3, 4].map((i): Painted => [new ConeGeometry(1.35 - i * 0.24, 1.5, 9, 2).translate(0, 1.5 + i * 0.82, 0).rotateY(i), i % 2 ? 0x36502f : 0x2e4629])]),
  cone: () => merge([[new ConeGeometry(0.15, 0.55, 14).translate(0, 0.3, 0), 0xe8571c], [new CylinderGeometry(0.083, 0.115, 0.13, 14).translate(0, 0.3, 0), 0xf3eee4], [new BoxGeometry(0.4, 0.05, 0.4).translate(0, 0.02, 0), 0x1f1f1f]]),
  tyres: () => merge(Array.from({ length: 4 }, (_, i): Painted => [new TorusGeometry(0.34, 0.13, 8, 18).rotateX(Math.PI / 2).translate((i % 2) * 0.04, 0.13 + i * 0.24, 0), i === 3 ? 0xe9e4d8 : i === 1 ? 0xd94b20 : 0x202122])),
  barrier: () => merge([[new BoxGeometry(5, 0.3, 0.12).translate(0, 0.75, 0), 0xe7e1d2], [new BoxGeometry(5, 0.12, 0.13).translate(0, 0.75, 0), 0xd8401a], [new BoxGeometry(0.14, 1.2, 0.14).translate(-2.1, 0.3, 0), 0x6a5540], [new BoxGeometry(0.14, 1.2, 0.14).translate(2.1, 0.3, 0), 0x6a5540]]),
};

/** Plants, logs, water and course furniture. */
export function buildScenery(course: Course): Group {
  const group = new Group(), m = new Matrix4(), q = new Quaternion(), up = v(0, 1, 0), c = new Color(), rnd = random(5);
  const leaf = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: DoubleSide, envMapIntensity: 0.5 });
  for (const kind of Object.keys(SHAPES) as PropKind[]) {
    const list = course.props.filter((p) => p.kind === kind);
    if (!list.length) continue;
    // Plants near each other share a mesh, so those out of view are skipped.
    const places = new Map<string, typeof list>(), shape = SHAPES[kind]();
    for (const p of list) { const key = `${Math.floor(p.x / 80)},${Math.floor(p.z / 80)}`; places.set(key, [...(places.get(key) ?? []), p]); }
    for (const some of places.values()) {
      const mesh = new InstancedMesh(shape, leaf, some.length);
      some.forEach((p, i) => {
        mesh.setMatrixAt(i, m.compose(v(p.x, course.surface.height(p.x, p.z) - 0.03, p.z), q.setFromAxisAngle(up, p.yaw), v(p.scale, p.scale, p.scale)));
        mesh.setColorAt(i, c.setScalar(0.82 + rnd() * 0.32));
      });
      mesh.castShadow = kind !== 'grass';
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  const logs = course.surface.colliders.filter((k) => k.kind === 'log');
  if (logs.length) {
    const bark = new MeshStandardMaterial({ color: 0x8a6a4a, roughness: 0.95, map: barkTexture() });
    const mesh = new InstancedMesh(new CylinderGeometry(1, 1, 1, 14).rotateZ(Math.PI / 2), bark, logs.length);
    logs.forEach((k, i) => { mesh.setMatrixAt(i, m.compose(v(k.x, k.y, k.z), q.setFromAxisAngle(up, k.yaw), v(k.half * 2, k.r, k.r))); mesh.setColorAt(i, c.setScalar(0.78 + rnd() * 0.35)); });
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  if (course.water) {
    const { x, z, r, y } = course.water, pool = new Mesh(new CircleGeometry(r, 48).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: 0x1f6a70, roughness: 0.07, metalness: 0.15, transparent: true, opacity: 0.86, envMapIntensity: 1.5 }));
    pool.position.set(x, y, z);
    pool.receiveShadow = true;
    group.add(pool);
  }
  return group;
}

/** Streaks along the grain. */
function barkTexture(): Texture {
  return painted(64, 256, (g) => {
    g.fillStyle = '#c8b59c';
    g.fillRect(0, 0, 64, 256);
    const rnd = random(8);
    for (let i = 0; i < 240; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '60,40,25' : '235,215,185'},${0.1 + rnd() * 0.25})`; g.fillRect(rnd() * 64, 0, 0.5 + rnd() * 1.6, 256); }
  });
}

/** Trail gates and winch anchors: the things that glow. */
export class Markers {
  readonly group = new Group();
  private readonly gates: { light: MeshBasicMaterial; glow: SpriteMaterial }[] = [];
  private readonly anchors: { ring: MeshBasicMaterial; glow: SpriteMaterial; x: number; z: number }[] = [];

  constructor(course: Course, glow: Texture) {
    const post = new MeshStandardMaterial({ color: 0x26292b, roughness: 0.55, metalness: 0.5 });
    course.gates.forEach((g, i) => {
      const light = new MeshBasicMaterial({ color: 0xffffff }), halo = new SpriteMaterial({ map: glow, blending: AdditiveBlending, depthWrite: false, transparent: true });
      const gate = new Group(), yaw = Math.atan2(-g.dx, -g.dz), rx = -g.dz, rz = g.dx, high = course.id === 'dunes' ? 5.2 : 4;
      for (const s of [-1, 1]) {
        const x = g.x + rx * s * g.half, z = g.z + rz * s * g.half, y = course.surface.height(x, z), top = g.y + high - y;
        const pole = new Mesh(new CylinderGeometry(0.07, 0.09, top + 0.6, 10), post), strip = new Mesh(new CylinderGeometry(0.035, 0.035, top * 0.72, 8), light), lamp = new Sprite(halo);
        pole.position.set(x, y + top / 2 - 0.3, z);
        pole.castShadow = true;
        strip.position.set(x - rx * s * 0.1, y + top * 0.52, z - rz * s * 0.1);
        lamp.position.copy(strip.position);
        lamp.scale.set(1.3, top * 1.3, 1);
        gate.add(pole, strip, lamp);
      }
      const banner = new Mesh(new BoxGeometry(g.half * 2, 0.62, 0.06), [post, post, post, post, ...[0, 1].map(() => new MeshStandardMaterial({ roughness: 0.8, map: this.banner(i + 1, course.gates.length) }))]);
      banner.position.set(g.x, g.y + high, g.z);
      banner.rotation.y = yaw;
      banner.castShadow = true;
      gate.add(banner);
      this.group.add(gate);
      this.gates.push({ light, glow: halo });
    });
    for (const a of course.anchors) {
      const ring = new MeshBasicMaterial({ color: 0x36e0ff }), halo = new SpriteMaterial({ map: glow, color: 0x36e0ff, blending: AdditiveBlending, depthWrite: false, transparent: true });
      const h = a.y - a.base + 0.25, stump = new Mesh(new CylinderGeometry(0.15, 0.2, h + 0.5, 10), new MeshStandardMaterial({ color: 0x5f4a36, roughness: 0.95 }));
      stump.position.set(a.x, a.base + h / 2 - 0.25, a.z);
      stump.castShadow = true;
      const band = new Mesh(new TorusGeometry(0.2, 0.035, 8, 24).rotateX(Math.PI / 2), ring), lamp = new Sprite(halo);
      band.position.set(a.x, a.y, a.z);
      lamp.position.copy(band.position);
      lamp.scale.setScalar(1.7);
      this.group.add(stump, band, lamp);
      this.anchors.push({ ring, glow: halo, x: a.x, z: a.z });
    }
  }

  private banner(n: number, of: number): Texture {
    return painted(1024, 64, (g) => {
      g.fillStyle = n === of ? '#14171a' : '#e9e2d0';
      g.fillRect(0, 0, 1024, 64);
      g.fillStyle = '#d8401a';
      for (let i = -1; i < 9; i++) for (const x of [i * 34, 1024 - i * 34 - 34]) { g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 17, 64); g.lineTo(x + 41, 0); g.lineTo(x + 24, 0); g.fill(); }
      g.fillStyle = n === of ? '#f4ecda' : '#191c1e';
      g.font = '700 50px "Barlow Condensed", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(n === of ? 'FINISH' : `GATE ${n}`, 512, 35);
    });
  }

  /** `next` is the gate to aim for; `target` the anchor the winch would take. */
  update(time: number, next: number, target: { x: number; z: number } | null): void {
    const beat = 0.5 + 0.5 * Math.sin(time * 4);
    this.gates.forEach((g, i) => {
      const color = i < next ? 0x3fbf6a : i === next ? 0xffa21a : 0x8d9296;
      g.light.color.setHex(color);
      g.glow.color.setHex(color);
      g.glow.opacity = i === next ? 0.55 + beat * 0.4 : i < next ? 0.25 : 0.08;
    });
    for (const a of this.anchors) {
      const on = target !== null && target.x === a.x && target.z === a.z;
      a.glow.opacity = on ? 0.65 + beat * 0.35 : 0.32;
      a.ring.color.setHex(on ? 0xffffff : 0x36e0ff);
    }
  }
}
