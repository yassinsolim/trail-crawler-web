import { clamp, fbm, lerp, noise, random, smoothstep } from '../core/math';
import { assemble, boulder, scatter, type Course } from './course';
import type { Collider } from './surface';
import { Trail } from './trail';

const SIZE = 280, CELL = 0.5;

/** Rises in flat benches with steep faces between them, like layered sandstone. */
function benches(h: number, step: number): number {
  const k = Math.floor(h / step), t = h / step - k;
  return (k + smoothstep(0.62, 0.98, t) * 0.86 + t * 0.14) * step;
}

function wild(x: number, z: number): number {
  const broad = fbm(x / 95, z / 95, 3, 3) * 0.5 + 0.5;
  const tall = smoothstep(0.34, 0.72, broad) * 30 + fbm(x / 26, z / 26, 3, 8) * 5 + 7;
  return benches(Math.max(1, tall), 5.2) + noise(x / 5, z / 5, 21) * 0.35;
}

/** Ledges that cross the trail: where, how high, and how far they slant across it (1 is 45 degrees). */
const LEDGES: [s: number, rise: number, slant: number][] = [
  [92, 0.4, 0], [100, 0.5, 0.3], [108, 0.55, -0.3], [117, 0.5, 0],
  // Diagonal steps: one front and the opposite rear wheel climb at a time.
  [238, 0.58, 0.9], [245, 0.62, -0.9], [252, 0.64, 0.9], [259, 0.6, -0.9],
  [392, 0.55, 0.5], [401, 0.62, -0.4], [411, 0.58, 0.2],
  [548, -0.4, 0.3], [557, -0.45, -0.3], [566, -0.4, 0],
];

function bed(s: number, d: number): number {
  let y = 1.2 + noise(s / 21, 4.2, 2) * 0.7 + noise(s / 5, d / 4, 6) * 0.09;
  for (const [at, rise, slant] of LEDGES) y += rise * smoothstep(at, at + 0.55, s + d * slant);
  // A tilted slab up, a saddle, and back down.
  y += 6.6 * smoothstep(311, 329, s) - 6.2 * smoothstep(462, 503, s);
  // Off-camber shelf along the wall.
  y += d * 0.24 * smoothstep(340, 352, s) * (1 - smoothstep(372, 384, s));
  // Washed-out ruts that twist the axles.
  const twist = smoothstep(176, 184, s) * (1 - smoothstep(208, 216, s));
  y += twist * 0.4 * Math.sin((s - 176) * 2 * Math.PI / 5.4) * clamp(d / 0.8, -1, 1);
  // The bed curls up towards the walls.
  return y + Math.max(0, Math.abs(d) - 3.5) ** 2 * 0.05;
}

export function canyon(): Course {
  const trail = new Trail([[-95, 112], [-96, 62], [-72, 22], [-88, -30], [-62, -80], [-12, -96], [24, -62], [8, -10], [30, 42], [74, 60], [102, 16], [92, -46], [112, -104]]);
  const near = trail.field(SIZE, CELL, 30);
  const height = (x: number, z: number) => {
    const w = wild(x, z), t = near(x, z);
    if (!t) return w;
    const open = 11 + noise(t.s / 38, Math.sign(t.d) * 3, 12) * 4;
    return lerp(bed(t.s, t.d), w, smoothstep(5, open, Math.abs(t.d)));
  };
  return assemble({
    id: 'canyon',
    name: 'Red Rock Canyon',
    blurb: 'Sandstone ledges, boulder gardens and diagonal cross-axle steps.',
    size: SIZE, cell: CELL, trail, height, wild,
    colliders: (ground) => {
      const rnd = random(41), list: Collider[] = [];
      const along = (s: number, d: number) => { const p = trail.at(s); return [p.x - p.dz * d, p.z + p.dx * d] as const; };
      // Boulder gardens on the trail.
      for (const [from, to, count, big] of [[136, 166, 46, 0.55], [420, 452, 52, 0.62], [512, 536, 36, 0.55]] as const) {
        for (let i = 0; i < count; i++) {
          const [x, z] = along(from + rnd() * (to - from), (rnd() * 2 - 1) * 4.6);
          const show = 0.14 + rnd() * rnd() * big;
          list.push(boulder(ground, x, z, show * (1.5 + rnd() * 0.9) + 0.2, show, rnd));
        }
      }
      // Fallen blocks along both sides.
      for (let i = 0; i < 190; i++) {
        const [x, z] = along(rnd() * trail.length, (rnd() < 0.5 ? -1 : 1) * (6.2 + rnd() * 9));
        if (Math.abs(trail.nearest(x, z).d) < 6) continue;
        const show = 0.4 + rnd() * rnd() * 2.2;
        list.push(boulder(ground, x, z, show * (0.9 + rnd() * 0.7) + 0.2, show, rnd));
      }
      return list;
    },
    gates: [34, 84, 128, 172, 226, 270, 336, 414, 506, 580],
    gateHalf: 5,
    anchors: [[128, 4.6], [272, -4.6], [338, 4.8], [420, -4.8], [60, -5]].map(([s, d]) => {
      const p = trail.at(s!);
      return { x: p.x - p.dz * d!, z: p.z + p.dx * d!, up: 1.3 };
    }),
    spots: [{ name: 'Ledge staircase', s: 84 }, { name: 'Boulder garden', s: 130 }, { name: 'Twisted ruts', s: 172 }, { name: 'Cross-axle steps', s: 230 }, { name: 'Tilted slab', s: 304 }],
    ground: { grip: 1, drag: 0.018 },
    props: (course, rnd) => {
      scatter(course, rnd, 'shrub', 420, 5.5, [0.5, 1.2]);
      scatter(course, rnd, 'pinyon', 110, 8, [0.8, 1.5]);
      scatter(course, rnd, 'snag', 26, 8, [0.8, 1.3]);
    },
  });
}
