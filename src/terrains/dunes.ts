import { fbm, lerp, noise, random, smoothstep } from '../core/math';
import { assemble, boulder, scatter, type Course } from './course';
import { Trail } from './trail';

const SIZE = 440, CELL = 0.8;
const OASIS = { x: 18, z: 22, r: 30, y: -0.4 };

/** One set of dunes: a long windward slope and a short, steep lee side. */
function ridge(x: number, z: number, angle: number, length: number, seed: number): number {
  const u = x * Math.cos(angle) + z * Math.sin(angle), v = -x * Math.sin(angle) + z * Math.cos(angle);
  const p = u / length + noise(u / (length * 2.2), v / (length * 1.5), seed) * 0.75, t = p - Math.floor(p);
  const rise = t < 0.7 ? t / 0.7 : (1 - t) / 0.3;
  const crest = 0.55 + 0.45 * noise(u / (length * 1.7), v / (length * 1.9), seed + 1);
  return rise * rise * (3 - 2 * rise) * crest;
}

function wild(x: number, z: number): number {
  let y = ridge(x, z, 0.5, 78, 31) * 11 + ridge(x, z, 0.15, 27, 47) * 1.9 + fbm(x / 140, z / 140, 2, 5) * 6 + 5;
  const o = Math.hypot(x - OASIS.x, z - OASIS.z);
  y = lerp(-1.6 + Math.max(0, o - 16) * 0.05, y, smoothstep(18, 62, o));
  return y;
}

/** Jump crests: where the lip is and how high it stands. */
const JUMPS: [s: number, rise: number][] = [[150, 2.3], [262, 2.8], [430, 2.3], [560, 3], [740, 2.8], [858, 2.4], [1010, 2.8], [1180, 2.6]];

export function dunes(): Course {
  const trail = new Trail([[-170, 165], [-165, 100], [-120, 52], [-150, -10], [-165, -80], [-120, -150], [-48, -158], [-10, -100], [-46, -40], [-38, 22], [0, 70], [58, 66], [92, 18], [78, -48], [100, -120], [158, -130], [178, -70], [150, -5], [168, 60], [140, 130], [70, 165]]);
  // The track follows the dunes with the short steps smoothed away.
  const raw = trail.points.map((p) => wild(p.x, p.z));
  const sum = [0];
  for (const y of raw) sum.push(sum[sum.length - 1]! + y);
  const smooth = (list: number[], r: number) => list.map((_, i) => {
    let t = 0, w = 0;
    for (let k = -r; k <= r; k += 2) { const q = list[Math.min(list.length - 1, Math.max(0, i + k))]!, g = Math.exp(-4 * (k / r) ** 2); t += q * g; w += g; }
    return t / w;
  });
  const base = smooth(raw, 44);
  const profile = (s: number) => {
    const i = Math.min(base.length - 2, Math.max(0, Math.floor(s * 2))), t = Math.min(1, Math.max(0, s * 2 - i));
    let y = lerp(base[i]!, base[i + 1]!, t);
    for (const [at, rise] of JUMPS) {
      const r = s - at;
      if (r > -17 && r <= 0) y += rise * ((r + 17) / 17) ** 1.9;
      else if (r > 0 && r < 11) y += rise * (1 - smoothstep(0, 11, r));
    }
    return y;
  };
  const near = trail.field(SIZE, CELL, 30);
  const height = (x: number, z: number) => {
    const w = wild(x, z), t = near(x, z);
    if (!t) return w;
    const d = Math.abs(t.d);
    return lerp(profile(t.s) + noise(t.s / 3.5, t.d / 3, 9) * 0.06 + d * d * 0.004, w, smoothstep(7, 24, d));
  };
  return assemble({
    id: 'dunes',
    name: 'Golden Dune Sea',
    blurb: 'Fast sand, jump crests and an oasis. Carry speed and keep the nose up.',
    size: SIZE, cell: CELL, trail, height, wild,
    colliders: (ground) => {
      const rnd = random(77);
      return Array.from({ length: 60 }, () => {
        let x = 0, z = 0;
        do { x = (rnd() * 2 - 1) * 200; z = (rnd() * 2 - 1) * 200; } while (Math.abs(trail.nearest(x, z).d) < 12 || Math.hypot(x - OASIS.x, z - OASIS.z) < 15);
        const show = 0.4 + rnd() * rnd() * 2;
        return boulder(ground, x, z, show * 1.3 + 0.3, show, rnd);
      });
    },
    gates: Array.from({ length: 10 }, (_, i) => 62 + (i * (trail.length - 90)) / 9),
    gateHalf: 8,
    anchors: [70, 250, 480, 690, 880].map((s) => {
      const p = trail.at(s);
      return { x: p.x - p.dz * 8.5, z: p.z + p.dx * 8.5, up: 1.3 };
    }),
    spots: [{ name: 'First crest', s: 92 }, { name: 'Big kicker', s: 205 }, { name: 'Oasis', s: 470 }, { name: 'Double crest', s: 690 }],
    ground: { grip: 0.78, drag: 0.045 },
    water: OASIS,
    props: (course, rnd) => {
      const ring = (_x: number, _z: number, y: number) => y > OASIS.y + 0.25 && y < 3.2;
      const close = (x: number, z: number, y: number) => Math.hypot(x - OASIS.x, z - OASIS.z) < 52 && ring(x, z, y);
      scatter(course, rnd, 'palm', 60, 9, [0.8, 1.35], close);
      scatter(course, rnd, 'grass', 260, 8, [0.6, 1.3], close);
      scatter(course, rnd, 'grass', 220, 10, [0.5, 0.9]);
    },
  });
}
