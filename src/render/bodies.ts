import { CylinderGeometry, type Group, Shape, TorusGeometry } from 'three';
import type { RigId, RigSpec } from '../rigs/specs';
import { arched, hole, Kit, makeWheel, paints, type Paints, type Point } from './parts';

export const PAINT: Record<RigId, { main: number; second: number; spring: number; rim: number }> = {
  nomad: { main: 0x149098, second: 0xe9e2d0, spring: 0xe0251b, rim: 0x35383a },
  dune: { main: 0xefe9dc, second: 0xd8401a, spring: 0xf2960f, rim: 0xb9bcbe },
  atlas: { main: 0x66704c, second: 0xd9d2bd, spring: 0xf0a010, rim: 0x2c2e2f },
};

/** Row of LED lamps in a housing, facing forward. */
function lightBar(k: Kit, p: Paints, width: number, y: number, z: number): void {
  k.box(p.trim, width, 0.085, 0.07, [0, y, z]);
  const n = Math.round(width / 0.085);
  for (let i = 0; i < n; i++) k.box(p.lamp, 0.062, 0.05, 0.012, [(i - (n - 1) / 2) * (width / n), y, z - 0.038]);
}

function roundLamp(k: Kit, p: Paints, x: number, y: number, z: number, r: number): void {
  k.add(p.trim, new CylinderGeometry(r * 1.18, r * 1.18, 0.07, 24), [x, y, z], [Math.PI / 2, 0, 0]);
  k.add(p.lamp, new CylinderGeometry(r * 0.92, r * 0.92, 0.03, 24), [x, y, z - 0.03], [Math.PI / 2, 0, 0]);
  k.add(p.steel, new TorusGeometry(r, 0.012, 8, 28), [x, y, z - 0.04]);
}

/** Winch drum, fairlead and hook rest in the front bumper. */
function winch(k: Kit, p: Paints, [x, y, z]: Point): void {
  k.drum(p.steel, 0.06, 0.24, [x, y + 0.03, z + 0.16]).box(p.trim, 0.1, 0.15, 0.17, [x - 0.18, y + 0.03, z + 0.16]).box(p.trim, 0.1, 0.15, 0.17, [x + 0.18, y + 0.03, z + 0.16]);
  k.box(p.steel, 0.26, 0.07, 0.025, [x, y, z + 0.02]).box(p.frame, 0.15, 0.028, 0.03, [x, y, z + 0.01]);
}

function seat(k: Kit, p: Paints, x: number, y: number, z: number): void {
  k.box(p.fabric, 0.44, 0.12, 0.46, [x, y, z]).box(p.fabric, 0.44, 0.58, 0.12, [x, y + 0.32, z + 0.25], [0.2, 0, 0]).box(p.trim, 0.25, 0.16, 0.09, [x, y + 0.68, z + 0.33], [0.2, 0, 0]);
  for (const s of [-1, 1]) k.box(p.second, 0.045, 0.5, 0.015, [x + s * 0.09, y + 0.33, z + 0.175], [0.2, 0, 0]);
}

function nomad(k: Kit, p: Paints): void {
  // Tub, hood and flat fenders.
  k.panel(p.paint, [[0.62, -0.18], [0.62, 0.4], [0.3, 0.42], [0.12, 0.14], [-0.62, 0.14], [-0.78, 0.4], [-1.5, 0.42], [-1.52, 0.06], [-1.0, -0.18]], 1.24);
  k.panel(p.paint, [[0.55, 0.05], [0.55, 0.62], [1.36, 0.53], [1.5, 0.46], [1.52, 0.06]], 0.84, 0, 0.045);
  k.panel(p.second, [[0.62, 0.63], [0.62, 0.645], [1.3, 0.567], [1.3, 0.55]], 0.3, 0, 0.004);
  k.both((s) => {
    k.panel(p.paint, [[0.62, 0.5], [0.74, 0.6], [1.56, 0.57], [1.7, 0.47], [1.7, 0.44], [1.54, 0.53], [0.76, 0.56], [0.64, 0.46]], 0.5, s * 0.68, 0.012);
    k.panel(p.paint, [[-0.74, 0.42], [-0.84, 0.58], [-1.62, 0.57], [-1.74, 0.44], [-1.72, 0.41], [-1.6, 0.53], [-0.86, 0.54], [-0.78, 0.4]], 0.5, s * 0.84, 0.012);
    // Inner arches and stays tie the fenders to the tub.
    k.panel(p.paint, [[-0.72, 0.34], [-0.84, 0.56], [-1.58, 0.55], [-1.52, 0.36]], 0.04, s * 0.61, 0.004);
    for (const z of [0.92, 1.5]) k.rod(p.frame, 0.014, [s * 0.62, 0.34, z], [s * 0.98, 0.53, z]);
    for (let i = 0; i < 5; i++) k.box(p.trim, 0.012, 0.14, 0.045, [s * 0.423, 0.3, -0.72 - i * 0.1], [0.25, 0, 0]);
    // Rock sliders.
    k.tube(p.frame, 0.032, [[s * 0.6, -0.17, -0.6], [s * 0.72, -0.18, -0.5], [s * 0.72, -0.18, 0.55], [s * 0.6, -0.17, 0.66]]);
    k.box(p.second, 0.012, 0.09, 0.62, [s * 0.624, 0.02, 0.22]);
    seat(k, p, s * 0.3, 0.1, 0.34);
    // Headlamps, front and rear markers.
    k.box(p.trim, 0.17, 0.2, 0.05, [s * 0.31, 0.32, -1.53]);
    for (const y of [0.275, 0.365]) k.box(p.lamp, 0.135, 0.06, 0.02, [s * 0.31, y, -1.558]);
    k.box(p.amber, 0.09, 0.04, 0.02, [s * 0.68, 0.5, -1.705]).box(p.tail, 0.1, 0.13, 0.025, [s * 0.5, 0.28, 1.535]);
    // Cage.
    k.tube(p.second, 0.029, [[s * 0.58, 0.38, -0.58], [s * 0.56, 0.62, -0.5], [s * 0.5, 1.06, -0.2], [s * 0.5, 1.1, -0.1], [s * 0.5, 1.1, 0.62], [s * 0.51, 1.04, 0.74], [s * 0.57, 0.4, 1.38]]);
    k.tube(p.second, 0.029, [[s * 0.57, 0.2, 0.66], [s * 0.54, 0.7, 0.66], [s * 0.5, 1.1, 0.62]]);
    k.rod(p.second, 0.022, [s * 0.555, 0.52, 0.64], [s * 0.53, 0.72, 1.06]).rod(p.second, 0.022, [s * 0.57, 0.3, -0.12], [s * 0.56, 0.62, -0.5]);
    k.rod(p.second, 0.022, [s * 0.5, 1.1, -0.15], [-s * 0.5, 1.1, 0.62]);
    k.box(p.trim, 0.16, 0.1, 0.03, [s * 0.66, 0.74, -0.47]);
    k.tube(p.frame, 0.034, [[s * 0.1, 0.0, -1.72], [s * 0.48, 0.0, -1.7], [s * 0.62, 0.06, -1.58], [s * 0.62, 0.14, -1.46]]);
    k.rod(p.frame, 0.03, [s * 0.3, -0.16, -1.2], [s * 0.3, 0.0, -1.7]).rod(p.frame, 0.03, [s * 0.34, -0.12, 1.2], [s * 0.34, 0.0, 1.62]);
  });
  for (const [y, z] of [[0.6, -0.5], [1.1, -0.15], [1.1, 0.62], [0.72, 1.06]] as const) k.rod(p.second, 0.026, [-0.53, y, z], [0.53, y, z]);
  k.tube(p.frame, 0.028, [[-0.3, 0.0, -1.68], [-0.28, 0.34, -1.64], [0, 0.4, -1.64], [0.28, 0.34, -1.64], [0.3, 0.0, -1.68]], 0.4);
  k.rod(p.frame, 0.034, [-0.62, 0.0, 1.62], [0.62, 0.0, 1.62]);
  // One wide mesh opening with slats across it.
  k.box(p.trim, 0.4, 0.2, 0.02, [0, 0.31, -1.522]);
  for (const y of [0.26, 0.31, 0.36]) k.box(p.steel, 0.4, 0.012, 0.016, [0, y, -1.534]);
  k.box(p.trim, 1.1, 0.14, 0.14, [0, 0.52, -0.46], [0.3, 0, 0]);
  k.tube(p.trim, 0.014, [[-0.46, 0.62, -0.2], [-0.3, 0.77, -0.24], [-0.14, 0.62, -0.2], [-0.3, 0.47, -0.16], [-0.46, 0.62, -0.2]], 0.5).rod(p.trim, 0.016, [-0.3, 0.62, -0.2], [-0.3, 0.52, -0.42]);
  lightBar(k, p, 0.86, 1.17, -0.17);
  k.box(p.frame, 0.7, 0.05, 2.6, [0, -0.2, 0]).box(p.trim, 0.7, 0.24, 0.42, [0, 0.52, 1.16]);
}

function dune(k: Kit, p: Paints): void {
  const arches = [{ f: 1.62, y: -0.02, r: 0.7 }, { f: -1.5, y: 0.0, r: 0.74 }];
  // Side skins with the arches cut out, and a narrow core between the wheels.
  k.both((s) => {
    k.panel(p.paint, arched([[2.3, 0.34], [2.2, 0.56], [1.72, 0.76], [0.8, 0.8], [-0.7, 0.8], [-0.8, 0.78], [-2.3, 0.78], [-2.36, 0.52]], arches, -0.16), 0.3, s * 0.78, 0.05);
    k.panel(p.second, [[0.72, 0.1], [0.5, 0.42], [-0.62, 0.66], [-0.66, 0.56], [0.42, 0.26], [0.56, 0.02]], 0.02, s * 0.932, 0.004);
    k.panel(p.second, [[0.78, -0.13], [0.78, -0.06], [-0.66, -0.06], [-0.66, -0.13]], 0.02, s * 0.932, 0.004);
    // Round arch lips.
    for (const a of arches) {
      const pts: Point[] = [];
      for (let i = 0; i <= 12; i++) { const t = -0.18 + (i / 12) * (Math.PI + 0.36); pts.push([s * 0.94, a.y + Math.sin(t) * a.r, -(a.f + Math.cos(t) * a.r)]); }
      k.tube(p.trim, 0.024, pts, 0.5);
    }
    k.box(p.lamp, 0.3, 0.07, 0.03, [s * 0.62, 0.5, -2.2], [0.5, 0, 0]).box(p.tail, 0.05, 0.22, 0.03, [s * 0.83, 0.56, 2.345]);
    k.box(p.trim, 0.13, 0.13, 0.05, [s * 0.95, 0.88, -0.5]);
    // Bed frame, where the rear coilovers stand.
    k.tube(p.frame, 0.03, [[s * 0.55, 1.02, 0.78], [s * 0.57, 0.98, 1.2], [s * 0.6, 0.8, 1.9], [s * 0.6, 0.3, 2.2]], 0.15).rod(p.frame, 0.026, [s * 0.57, 0.98, 1.2], [s * 0.52, 0.1, 1.05]);
    k.rod(p.frame, 0.024, [s * 0.57, 0.95, 1.3], [-s * 0.5, 0.2, 2.1]);
    k.tube(p.frame, 0.034, [[0, -0.06, -2.3], [s * 0.45, -0.04, -2.26], [s * 0.56, 0.16, -2.18], [s * 0.5, 0.36, -2.08]], 0.2);
    k.rod(p.frame, 0.03, [s * 0.36, -0.16, -1.3], [s * 0.36, -0.05, -2.26]);
  });
  k.panel(p.paint, [[0.8, 0.45], [0.8, 0.82], [1.72, 0.72], [2.2, 0.5], [2.24, 0.3], [1.9, 0.2]], 1.3, 0, 0.05);
  k.panel(p.second, [[0.86, 0.826], [0.86, 0.84], [1.7, 0.746], [1.7, 0.73]], 0.44, 0, 0.004);
  k.panel(p.frame, [[2.1, -0.1], [2.1, 0.3], [0.8, 0.45], [-0.7, 0.45], [-0.72, -0.2], [1.5, -0.2]], 0.78, 0, 0.02);
  k.panel(p.trim, [[2.26, 0.24], [2.25, 0.46], [2.2, 0.46], [2.2, 0.24]], 0.86, 0, 0.008);
  k.box(p.trim, 1.5, 0.3, 1.45, [0, 0.3, 0.02]);
  cabin(k, p, { low: 0.78, high: 1.22, nose: 0.82, roofNose: 0.24, roofTail: -0.5, tail: -0.74, width: 1.48, windows: [[[0.56, 0.84], [0.17, 1.15], [-0.42, 1.15], [-0.56, 0.84]]] });
  lightBar(k, p, 1.05, 1.31, -0.18);
  k.box(p.trim, 1.3, 0.05, 1.5, [0, 0.42, 1.52]).rod(p.frame, 0.028, [-0.57, 0.98, 1.2], [0.57, 0.98, 1.2]).rod(p.frame, 0.03, [-0.6, 0.3, 2.2], [0.6, 0.3, 2.2]);
  k.box(p.trim, 0.3, 0.1, 0.34, [0, 1.3, 0.16]);
  for (const x of [-0.2, 0.2]) k.tube(p.steel, 0.04, [[x, 0.5, 1.9], [x, 0.66, 2.1], [x, 0.7, 2.34]], 0.3);
}

interface Cab { low: number; high: number; nose: number; roofNose: number; roofTail: number; tail: number; width: number; windows: [number, number][][] }
/** Glass block with painted side frames, pillars and roof. */
function cabin(k: Kit, p: Paints, c: Cab): void {
  k.panel(p.glass, [[c.nose, c.low - 0.05], [c.roofNose, c.high], [c.roofTail, c.high], [c.tail, c.low - 0.05]], c.width - 0.08, 0, 0.02);
  k.panel(p.paint, [[c.roofNose + 0.05, c.high - 0.015], [c.roofNose, c.high + 0.045], [c.roofTail, c.high + 0.045], [c.roofTail - 0.05, c.high - 0.015]], c.width, 0, 0.02);
  k.both((s) => {
    const side = new Shape();
    [[c.nose + 0.03, c.low - 0.04], [c.roofNose + 0.02, c.high + 0.01], [c.roofTail - 0.02, c.high + 0.01], [c.tail - 0.03, c.low - 0.04]].forEach(([f, y], i) => (i ? side.lineTo(f!, y!) : side.moveTo(f!, y!)));
    for (const w of c.windows) side.holes.push(hole(w));
    k.panel(p.paint, side, 0.06, s * (c.width / 2 - 0.02), 0.012);
    const x = s * (c.width / 2 - 0.035);
    k.rod(p.paint, 0.034, [x, c.low - 0.03, -c.nose], [x, c.high + 0.01, -c.roofNose]).rod(p.paint, 0.034, [x, c.low - 0.03, -c.tail], [x, c.high + 0.01, -c.roofTail]);
  });
}

function atlas(k: Kit, p: Paints): void {
  const arches = [{ f: 1.42, y: -0.24, r: 0.62 }, { f: -1.42, y: -0.24, r: 0.62 }];
  k.both((s) => {
    k.panel(p.paint, arched([[2.02, -0.06], [2.04, 0.5], [1.92, 0.6], [0.95, 0.68], [-2.12, 0.68], [-2.16, 0.1]], arches, -0.28), 0.42, s * 0.64, 0.035);
    for (const a of arches) {
      const pts: Point[] = [];
      for (let i = 0; i <= 12; i++) { const t = -0.05 + (i / 12) * (Math.PI + 0.1); pts.push([s * 0.9, a.y + Math.sin(t) * a.r, -(a.f + Math.cos(t) * a.r)]); }
      k.tube(p.trim, 0.062, pts, 0.5);
    }
    k.box(p.trim, 0.09, 0.07, 1.45, [s * 0.86, -0.27, 0]).box(p.trim, 0.016, 0.06, 2.2, [s * 0.856, 0.2, -0.02]);
    // Door seams and handles.
    for (const z of [-0.82, 0.08, 0.86]) k.box(p.trim, 0.008, 0.72, 0.012, [s * 0.852, 0.24, z]);
    for (const z of [-0.06, 0.72]) k.box(p.trim, 0.03, 0.028, 0.15, [s * 0.862, 0.5, z]);
    k.box(p.trim, 0.2, 0.17, 0.08, [s * 0.95, 0.82, -0.78]);
    roundLamp(k, p, s * 0.58, 0.38, -2.05, 0.11);
    k.box(p.amber, 0.13, 0.05, 0.03, [s * 0.6, 0.2, -2.05]).box(p.tail, 0.12, 0.24, 0.03, [s * 0.72, 0.36, 2.165]);
    k.tube(p.frame, 0.03, [[s * 0.22, 0.02, -2.2], [s * 0.3, 0.52, -2.16], [0, 0.56, -2.16]], 0.15);
    // Roof rack rails and feet.
    k.rod(p.frame, 0.02, [s * 0.66, 1.46, -0.55], [s * 0.66, 1.46, 1.95]).rod(p.frame, 0.02, [s * 0.66, 1.36, -0.55], [s * 0.66, 1.36, 1.95]);
    for (const z of [-0.45, 0.3, 1.1, 1.85]) k.rod(p.frame, 0.018, [s * 0.66, 1.26, z], [s * 0.66, 1.46, z]);
  });
  k.panel(p.paint, [[0.9, 0.3], [0.9, 0.7], [1.9, 0.62], [2.02, 0.5], [2.02, 0.04]], 1.2, 0, 0.04).panel(p.paint, [[1.0, 0.705], [1.05, 0.745], [1.75, 0.685], [1.82, 0.63]], 0.6, 0, 0.015);
  k.panel(p.frame, [[2.0, -0.12], [2.0, 0.3], [-2.1, 0.5], [-2.1, -0.1], [-1.7, -0.24], [1.6, -0.24]], 0.78, 0, 0.02);
  k.panel(p.paint, [[-2.02, -0.02], [-2.02, 0.68], [-2.16, 0.68], [-2.18, -0.02]], 1.5, 0, 0.03);
  cabin(k, p, { low: 0.68, high: 1.18, nose: 0.98, roofNose: 0.62, roofTail: -2.02, tail: -2.14, width: 1.56, windows: [[[0.78, 0.75], [0.53, 1.1], [0.02, 1.1], [0.02, 0.75]], [[-0.1, 0.75], [-0.1, 1.1], [-0.78, 1.1], [-0.78, 0.75]], [[-0.94, 0.75], [-0.94, 1.1], [-1.9, 1.1], [-1.98, 0.75]]] });
  // Grille, bumpers.
  k.panel(p.trim, [[2.055, 0.24], [2.055, 0.5], [2.03, 0.5], [2.03, 0.24]], 0.86, 0, 0.006);
  for (let i = 0; i < 4; i++) k.box(p.steel, 0.8, 0.014, 0.02, [0, 0.28 + i * 0.06, -2.062]);
  k.panel(p.trim, [[2.0, -0.16], [2.08, 0.1], [2.24, 0.06], [2.24, -0.08], [2.1, -0.2]], 1.66, 0, 0.03).panel(p.trim, [[-2.1, -0.16], [-2.1, 0.04], [-2.28, 0.04], [-2.28, -0.12]], 1.66, 0, 0.03);
  // Snorkel up the right front pillar.
  k.tube(p.trim, 0.042, [[0.84, 0.5, -1.0], [0.9, 0.6, -0.98], [0.86, 0.76, -0.9], [0.83, 1.16, -0.62], [0.82, 1.28, -0.6]], 0.3).box(p.trim, 0.11, 0.12, 0.13, [0.82, 1.34, -0.63]);
  // Rack load: crates, rolled tent, fuel cans, recovery boards.
  for (let i = 0; i < 9; i++) k.box(p.frame, 1.3, 0.02, 0.05, [0, 1.3, -0.5 + i * 0.3]);
  k.box(p.trim, 0.62, 0.24, 0.5, [-0.28, 1.43, 0.0]).box(p.second, 0.56, 0.2, 0.46, [0.34, 1.41, 0.02]).drum(p.second, 0.13, 1.15, [0, 1.45, 1.66]);
  for (const x of [-0.42, -0.22, -0.02]) k.box(p.spring, 0.15, 0.34, 0.34, [x, 1.48, 0.9]);
  k.box(p.spring, 0.06, 0.24, 1.2, [0.6, 1.45, 0.95]);
  lightBar(k, p, 1.15, 1.36, -0.62);
}

/** Builds the sprung body of a rig, with its origin at the centre of mass. */
export function makeBody(spec: RigSpec): { group: Group; paints: Paints } {
  const c = PAINT[spec.id], p = paints(c.main, c.second, c.spring, c.rim), k = new Kit();
  ({ nomad, dune, atlas })[spec.id](k, p);
  winch(k, p, spec.fairlead);
  const group = k.build();
  // Spares are real wheels.
  const spare = (x: number, y: number, z: number, turn: Point, scale = 1) => { const w = makeWheel(p, spec.radius, spec.width * 0.9); w.position.set(x, y, z); w.rotation.set(...turn); w.scale.setScalar(scale); group.add(w); };
  if (spec.id === 'nomad') spare(0, 0.5, 1.64, [0, -Math.PI / 2, 0], 0.86);
  if (spec.id === 'dune') spare(0, 0.62, 1.55, [0, 0, 1.3], 0.92);
  if (spec.id === 'atlas') spare(0.1, 0.42, 2.36, [0, -Math.PI / 2, 0], 0.88);
  return { group, paints: p };
}
