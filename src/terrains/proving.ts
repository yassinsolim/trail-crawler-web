import { clamp, fbm, lerp, noise, random, smoothstep } from '../core/math';
import { assemble, boulder, scatter, type Course } from './course';
import type { Collider } from './surface';
import { Trail } from './trail';

const SIZE = 180, CELL = 0.3;
/** Four parallel lanes, driven up, down, up, down. */
const LANES = [-54, -18, 18, 54] as const;

function wild(x: number, z: number): number {
  const out = Math.max(Math.abs(x) - 74, Math.abs(z) - 82, 0);
  return out * 0.16 + Math.max(0, out - 10) * 0.12 * (1 + fbm(x / 60, z / 60, 3, 4)) + fbm(x / 30, z / 30, 2, 9) * smoothstep(0, 30, out) * 4;
}

/** The RTI ramp: 30 degrees under the left wheels only. */
export const RTI = { z: 44, rise: 0.9, run: 0.9 / Math.tan(Math.PI / 6), top: 2.2 };
/** Alternating mogul pits on a climb. */
export const MOGULS = { from: 14, to: -20, wave: 5.2, height: 0.43, grade: Math.tan((11 * Math.PI) / 180) };
/** The cliff, too steep to drive. */
export const CLIFF = { z: 4, height: 5.2, run: 3.4 };

function lane0(z: number, d: number): number {
  let y = 0;
  // Distance up the ramp, travelling towards -z.
  const r = RTI.z - z;
  if (r > 0 && r < RTI.run * 2 + RTI.top) {
    const up = Math.min(r, RTI.run * 2 + RTI.top - r, RTI.run) * Math.tan(Math.PI / 6);
    y += up * smoothstep(-0.2, -0.5, d) * smoothstep(-2.5, -2.2, d);
  }
  const m = MOGULS.from - z, span = MOGULS.from - MOGULS.to;
  if (m > 0) {
    const edge = smoothstep(0, 2.6, m) * (1 - smoothstep(span - 2.6, span, m));
    y += edge * MOGULS.height * Math.sin((m * 2 * Math.PI) / MOGULS.wave) * clamp(d / 0.7, -1, 1) * (1 - smoothstep(3.2, 4.4, Math.abs(d)));
  }
  return y;
}

/** Overall rise of each lane, blended across the gaps between lanes. */
function grade(lane: number, z: number): number {
  if (lane === 0) return clamp(MOGULS.from - z, 0, MOGULS.from - MOGULS.to) * MOGULS.grade;
  if (lane === 1) return (MOGULS.from - MOGULS.to) * MOGULS.grade * (1 - smoothstep(-62, -32, z));
  if (lane === 2) return CLIFF.height * smoothstep(CLIFF.z, CLIFF.z - CLIFF.run, z) * smoothstep(-58, -22, z);
  return 0;
}

function lane1(z: number, d: number): number {
  let y = 0;
  // Ravine under the log bridge.
  y -= 2.7 * smoothstep(-21, -18, z) * (1 - smoothstep(-10, -7, z)) * (1 - smoothstep(8, 13, Math.abs(d)));
  // Side slope.
  y += d * 0.3 * smoothstep(24, 31, z) * (1 - smoothstep(44, 51, z)) * (1 - smoothstep(4, 8, Math.abs(d)));
  return y;
}

const lane2 = (z: number, d: number) => 0.32 * (smoothstep(46, 45.5, z) + smoothstep(41, 40.5, z) - smoothstep(36, 35.5, z) - smoothstep(31, 30.5, z)) * (1 - smoothstep(3.4, 3.9, Math.abs(d)));

function lane3(z: number, d: number): number {
  const on = smoothstep(-44, -40, z) * (1 - smoothstep(-8, -4, z));
  return on * 0.22 * (1 - Math.cos(((z + 44) * 2 * Math.PI) / 4)) * 0.5 * (1 - smoothstep(3.6, 4.6, Math.abs(d))) * 1.5;
}

function height(x: number, z: number): number {
  const u = clamp((x - LANES[0]) / 36, 0, 3), i = Math.min(2, Math.floor(u)), t = smoothstep(0.2, 0.8, u - i);
  const ends = 1 - smoothstep(66, 76, Math.abs(z));
  let y = lerp(grade(i, z), grade(i + 1, z), t) * ends;
  const k = clamp(Math.round(u), 0, 3), d = (x - LANES[k]!) * (k % 2 ? -1 : 1);
  y += [lane0, lane1, lane2, lane3][k]!(z, d);
  return y + noise(x / 2.4, z / 2.4, 3) * 0.025 + wild(x, z);
}

export function proving(): Course {
  const [a, b, c, d] = LANES, line = (x: number, from: number, to: number) => Array.from({ length: 7 }, (_, i) => [x, from + ((to - from) * i) / 6] as [number, number]);
  const turn = (x0: number, z: number, side: 1 | -1) => [[x0 + 4, z + side * 8], [x0 + 18, z + side * 14], [x0 + 32, z + side * 8]] as [number, number][];
  const trail = new Trail([...line(a, 66, -50), ...turn(a, -50, -1), ...line(b, -50, 56), ...turn(b, 56, 1), ...line(c, 56, -50), ...turn(c, -50, -1), ...line(d, -50, 66)]);
  const at = (x: number, z: number) => trail.nearest(x, z).s;
  return assemble({
    id: 'proving',
    name: 'Suspension Proving Ground',
    blurb: 'RTI ramp, mogul pits, log bridge and a cliff only the winch can climb.',
    size: SIZE, cell: CELL, trail, height, wild,
    colliders: (ground) => {
      const rnd = random(19), list: Collider[] = [];
      // Bridge deck of cross-laid logs over two long beams.
      const deck = ground.ground(b, -23.5) + 0.02;
      for (let z = -23; z <= -5; z += 0.33) list.push({ kind: 'log', x: b, z, y: deck + Math.min(0, Math.min(z + 23, -5 - z) * 0.1 - 0.16) - 0.06, half: 2.3, r: 0.18, yaw: 0 });
      // Single logs lying across the lane.
      for (const [z, r] of [[4, 0.18], [8.5, 0.22], [13, 0.27]] as const) list.push({ kind: 'log', x: b, z, y: r * 0.55, half: 3.6, r, yaw: (rnd() - 0.5) * 0.3 });
      // Rock bed before the cliff.
      for (let i = 0; i < 44; i++) {
        const show = 0.1 + rnd() * 0.26;
        list.push(boulder(ground, c + (rnd() * 2 - 1) * 3.4, 15 + rnd() * 11, show * 1.9 + 0.15, show, rnd));
      }
      return list;
    },
    gates: [at(a, 56), at(a, 32), at(a, -28), at(b, -32), at(b, 0), at(b, 54), at(c, 28), at(c, -6), at(d, -48), at(d, 30)],
    gateHalf: 4.5,
    anchors: [{ x: c, z: CLIFF.z - 12, up: 2.6 }, { x: a - 1, z: MOGULS.to - 12, up: 1.3 }, { x: a - 5, z: 24, up: 1.3 }, { x: b + 5, z: 22, up: 1.3 }],
    spots: [{ name: 'RTI ramp', s: at(a, 51) }, { name: 'Mogul climb', s: at(a, 19) }, { name: 'Log bridge', s: at(b, -33) }, { name: 'Side slope', s: at(b, 19) }, { name: 'Winch cliff', s: at(c, 12) }],
    ground: { grip: 0.92, drag: 0.02 },
    props: (course, rnd) => {
      scatter(course, rnd, 'pine', 190, 14, [0.8, 1.6], (x, z) => Math.abs(x) > 76 || Math.abs(z) > 80);
      scatter(course, rnd, 'shrub', 90, 8, [0.4, 0.8], (x) => Math.abs((((x + 72) % 36) + 36) % 36 - 18) > 9);
      const put = (kind: 'cone' | 'tyres' | 'barrier', x: number, z: number, yaw = 0) => course.props.push({ kind, x, z, yaw, scale: 1 });
      for (const x of LANES) for (let z = -48; z <= 52; z += 10) { put('cone', x - 5.4, z); put('cone', x + 5.4, z); }
      for (const [x, z] of [[-60.5, 41], [-47.6, 41], [-60.5, 18], [-47.6, 18], [11.5, 8], [24.5, 8], [-24.5, -24], [-11.5, -24]] as const) put('tyres', x, z);
      for (let x = -48; x <= 48; x += 12) { put('barrier', x, 77); put('barrier', x, -77); }
    },
  });
}
