import { BoxGeometry, type BufferGeometry, CatmullRomCurve3, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, LatheGeometry, type Material, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Path, Quaternion, Shape, TubeGeometry, Vector2, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Point = [number, number, number];
const Y = new Vector3(0, 1, 0), dir = new Vector3(), q = new Quaternion();

/** Gathers shapes by material and merges them, so a detailed rig stays a handful of draw calls. */
export class Kit {
  private readonly sets = new Map<Material, BufferGeometry[]>();

  add(material: Material, g: BufferGeometry, at: Point = [0, 0, 0], turn: Point = [0, 0, 0]): this {
    const flat = g.index ? g.toNonIndexed() : g;
    flat.rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(...at);
    this.sets.set(material, [...(this.sets.get(material) ?? []), flat]);
    return this;
  }

  /** The same part on both sides. `make` gets -1 for left and 1 for right. */
  both(make: (side: -1 | 1) => void): this { make(-1); make(1); return this; }

  box(m: Material, w: number, h: number, d: number, at: Point, turn?: Point): this { return this.add(m, new BoxGeometry(w, h, d), at, turn); }

  /** Cylinder along the left-right axis. */
  drum(m: Material, r: number, w: number, at: Point, sides = 20): this { return this.add(m, new CylinderGeometry(r, r, w, sides), at, [0, 0, Math.PI / 2]); }

  rod(m: Material, r: number, a: Point, b: Point, sides = 8): this {
    dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const l = dir.length(), g = new CylinderGeometry(r, r, l, sides);
    g.applyQuaternion(q.setFromUnitVectors(Y, dir.divideScalar(l)));
    return this.add(m, g, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
  }

  /** Bent tube through a list of points. */
  tube(m: Material, r: number, points: Point[], bend = 0.1): this {
    return this.add(m, new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p)), false, 'catmullrom', bend), points.length * 8, r, 8));
  }

  /** Side outline, as [forward, up] points, given a width. Edges are rounded. */
  panel(m: Material, outline: [number, number][] | Shape, width: number, x = 0, bevel = 0.025): this {
    const shape = outline instanceof Shape ? outline : new Shape(outline.map(([f, y]) => new Vector2(f, y)));
    const g = new ExtrudeGeometry(shape, { depth: Math.max(0.001, width - bevel * 2), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 14 });
    g.rotateY(Math.PI / 2).translate(x - width / 2 + bevel, 0, 0);
    return this.add(m, g);
  }

  build(): Group {
    const group = new Group();
    for (const [material, list] of this.sets) {
      for (const g of list) for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      const mesh = new Mesh(mergeGeometries(list)!, material);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      for (const g of list) g.dispose();
    }
    return group;
  }
}

/** Body side with round wheel arches cut from its lower edge. */
export function arched(outline: [number, number][], arches: { f: number; y: number; r: number }[], floor: number): Shape {
  const s = new Shape();
  outline.forEach(([f, y], i) => (i ? s.lineTo(f, y) : s.moveTo(f, y)));
  // The outline ends at the rear lower corner; the bottom edge runs forward from there.
  for (const a of [...arches].sort((p, k) => p.f - k.f)) {
    const t = Math.asin(Math.min(1, (floor - a.y) / a.r)), half = Math.cos(t) * a.r;
    s.lineTo(a.f - half, floor);
    s.absarc(a.f, a.y, a.r, Math.PI - t, t, true);
  }
  s.closePath();
  return s;
}

export function hole(points: [number, number][]): Path { return new Path(points.map(([f, y]) => new Vector2(f, y))); }

export interface Paints {
  paint: MeshPhysicalMaterial; second: MeshPhysicalMaterial; trim: MeshStandardMaterial; steel: MeshStandardMaterial; frame: MeshStandardMaterial; glass: MeshPhysicalMaterial;
  lamp: MeshStandardMaterial; amber: MeshStandardMaterial; tail: MeshStandardMaterial; fabric: MeshStandardMaterial; spring: MeshStandardMaterial; shock: MeshStandardMaterial; rubber: MeshStandardMaterial; rim: MeshStandardMaterial;
}

export function paints(main: number, second: number, spring: number, rim: number): Paints {
  const std = (color: number, roughness: number, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });
  return {
    paint: new MeshPhysicalMaterial({ color: main, roughness: 0.42, metalness: 0.15, clearcoat: 0.8, clearcoatRoughness: 0.16 }),
    second: new MeshPhysicalMaterial({ color: second, roughness: 0.45, metalness: 0.1, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
    trim: std(0x17191b, 0.72), steel: std(0xa9adb0, 0.32, 0.95), frame: std(0x2b2e31, 0.5, 0.55),
    glass: new MeshPhysicalMaterial({ color: 0x0c1418, roughness: 0.06, metalness: 0.1, clearcoat: 1, envMapIntensity: 1.6 }),
    lamp: new MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d6, emissiveIntensity: 2.6, roughness: 0.2 }),
    amber: new MeshStandardMaterial({ color: 0xff9a20, emissive: 0xff7a00, emissiveIntensity: 0.9 }),
    tail: new MeshStandardMaterial({ color: 0xa01010, emissive: 0xff1408, emissiveIntensity: 0.4 }),
    fabric: std(0x3a3d3c, 0.95), spring: new MeshStandardMaterial({ color: spring, roughness: 0.38, metalness: 0.25, side: DoubleSide }),
    shock: std(0xc9ccd0, 0.22, 0.95), rubber: std(0x302e2c, 0.9), rim: std(rim, 0.38, 0.8),
  };
}

/** Knobbly tyre on a beadlock rim, axle along x, outer face towards +x. */
export function makeWheel(p: Paints, radius: number, width: number): Group {
  const k = new Kit(), R = radius - 0.028, w = width / 2, hub = radius * 0.56;
  const around = (profile: [number, number][], sides = 44) => {
    const g = new LatheGeometry(profile.map(([r, x]) => new Vector2(r, x)), sides);
    return g.rotateZ(-Math.PI / 2);
  };
  k.add(p.rubber, around([[hub, -w * 0.78], [hub + 0.03, -w * 0.92], [R * 0.8, -w], [R * 0.93, -w * 0.96], [R * 0.985, -w * 0.8], [R, -w * 0.4], [R, w * 0.4], [R * 0.985, w * 0.8], [R * 0.93, w * 0.96], [R * 0.8, w], [hub + 0.03, w * 0.92], [hub, w * 0.78]]));
  const lugs = 20;
  for (let i = 0; i < lugs; i++) for (const s of [-1, 1]) {
    const a = ((i + (s > 0 ? 0.5 : 0)) / lugs) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
    const lug = (len: number, h: number, d: number, x: number, r: number, skew: number) => {
      const g = new BoxGeometry(len, h, d);
      g.rotateY(skew).translate(x, r, 0).rotateX(a);
      k.add(p.rubber, g);
    };
    lug(w * 0.66, 0.05, radius * 0.16, s * w * 0.33, R + 0.006, s * 0.42);
    lug(w * 0.4, 0.06, radius * 0.17, s * w * 0.8, R - 0.006, 0);
    // Shoulder bars down the side wall.
    k.box(p.rubber, 0.03, 0.09, radius * 0.1, [s * w * 0.97, c * R * 0.9, sn * R * 0.9], [a, 0, 0]);
  }
  k.add(p.rim, around([[hub * 0.99, -w * 0.8], [hub * 0.9, -w * 0.74], [hub * 0.86, -w * 0.3], [hub * 0.86, w * 0.45], [hub * 0.95, w * 0.8]]));
  k.add(p.steel, around([[hub * 0.9, w * 0.84], [hub * 0.9, w * 0.93], [hub * 1.1, w * 0.97], [hub * 1.14, w * 0.9]]));
  for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; k.drum(p.frame, 0.011, 0.02, [w * 0.98, Math.cos(a) * hub, Math.sin(a) * hub], 6); }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.box(p.rim, 0.045, hub * 0.78, 0.062, [w * 0.44, Math.cos(a) * hub * 0.52, Math.sin(a) * hub * 0.52], [a, 0, 0]);
  }
  k.drum(p.rim, hub * 0.34, 0.07, [w * 0.45, 0, 0]).drum(p.steel, hub * 0.2, 0.1, [w * 0.55, 0, 0]).drum(p.frame, hub * 0.82, 0.02, [w * 0.05, 0, 0]);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.drum(p.steel, 0.011, 0.03, [w * 0.45 + 0.045, Math.cos(a) * hub * 0.27, Math.sin(a) * hub * 0.27], 6); }
  return k.build();
}
