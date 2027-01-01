import { random } from '../core/math';
import { Surface, type Collider, type Rock } from './surface';
import { Trail } from './trail';

export type CourseId = 'canyon' | 'dunes' | 'proving';
export type PropKind = 'shrub' | 'pinyon' | 'snag' | 'palm' | 'grass' | 'pine' | 'cone' | 'tyres' | 'barrier';
export interface Prop { kind: PropKind; x: number; z: number; yaw: number; scale: number }
export interface Gate { x: number; z: number; y: number; dx: number; dz: number; s: number; half: number }
export interface Anchor { x: number; y: number; z: number; /** Ground height under the post. */ base: number }
/** A named obstacle you can jump straight to. */
export interface Spot { name: string; s: number }
export interface Ground { grip: number; /** Rolling resistance as a share of the load. */ drag: number }

export interface Course {
  id: CourseId;
  name: string;
  blurb: string;
  surface: Surface;
  trail: Trail;
  gates: Gate[];
  anchors: Anchor[];
  spots: Spot[];
  props: Prop[];
  water: { x: number; z: number; r: number; y: number } | null;
  ground: Ground;
  /** Height of the landscape away from the trail, also used for the far scenery. */
  wild(x: number, z: number): number;
}

interface Plan {
  id: CourseId;
  name: string;
  blurb: string;
  size: number;
  cell: number;
  trail: Trail;
  height(x: number, z: number): number;
  wild(x: number, z: number): number;
  colliders: (ground: Surface) => Collider[];
  gates: number[];
  gateHalf: number;
  anchors: { x: number; z: number; up: number }[];
  spots: Spot[];
  ground: Ground;
  water?: Course['water'];
  props: (course: Course, rnd: () => number) => void;
}

export function assemble(p: Plan): Course {
  const colliders: Collider[] = [];
  const surface = new Surface(p.size, p.cell, p.height, colliders);
  colliders.push(...p.colliders(surface));
  surface.index();
  const course: Course = {
    id: p.id, name: p.name, blurb: p.blurb, surface, trail: p.trail, spots: p.spots, ground: p.ground, water: p.water ?? null, wild: p.wild, props: [],
    gates: p.gates.map((s) => {
      const t = p.trail.at(s);
      return { x: t.x, z: t.z, dx: t.dx, dz: t.dz, s, half: p.gateHalf, y: surface.height(t.x, t.z) };
    }),
    anchors: p.anchors.map(({ x, z, up }) => {
      const base = surface.height(x, z);
      return { x, z, base, y: base + up };
    }),
  };
  p.props(course, random(p.size * 7 + 3));
  return course;
}

/** A boulder sunk a little into the ground so that `show` metres stick out. */
export function boulder(ground: Surface, x: number, z: number, radius: number, show: number, rnd: () => number): Rock {
  const sunk = show * 0.35;
  return { kind: 'rock', x, z, y: ground.ground(x, z) - sunk, a: radius * (0.85 + rnd() * 0.35), b: radius * (0.85 + rnd() * 0.35), h: show + sunk, yaw: rnd() * Math.PI, plan: 2.2 + rnd() * 1.6, flat: 2.2 + rnd() * 2, seed: Math.floor(rnd() * 1000) };
}

/** Scatters props where `where` allows it, never on the trail. */
export function scatter(course: Course, rnd: () => number, kind: PropKind, count: number, clear: number, scale: [number, number], where: (x: number, z: number, y: number) => boolean = () => true): void {
  const half = course.surface.half - 4, e = 1;
  for (let i = 0, tries = 0; i < count && tries < count * 12; tries++) {
    const x = (rnd() * 2 - 1) * half, z = (rnd() * 2 - 1) * half;
    if (Math.abs(course.trail.nearest(x, z).d) < clear && Math.hypot(course.trail.at(course.trail.nearest(x, z).s).x - x, course.trail.at(course.trail.nearest(x, z).s).z - z) < clear) continue;
    const s = course.surface, y = s.height(x, z);
    if (Math.hypot(s.ground(x + e, z) - s.ground(x - e, z), s.ground(x, z + e) - s.ground(x, z - e)) / (2 * e) > 0.55 || !where(x, z, y)) continue;
    course.props.push({ kind, x, z, yaw: rnd() * Math.PI * 2, scale: scale[0] + rnd() * (scale[1] - scale[0]) });
    i++;
  }
}
