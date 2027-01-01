export type RigId = 'nomad' | 'dune' | 'atlas';

export interface RigSpec {
  id: RigId;
  name: string;
  kind: string;
  blurb: string;
  /** Sprung mass, kg. */
  mass: number;
  /** Mass of one wheel, hub and brake, kg. */
  wheelMass: number;
  /** Radii of gyration about the right, up and forward axes, m. */
  gyration: [number, number, number];
  /** Front and rear axle distance from the centre of mass, m. */
  front: number; rear: number;
  /** Half the distance between left and right wheel centres, m. */
  halfTrack: number;
  radius: number; width: number;
  /** Wheel centre below the centre of mass at full droop, m. */
  droop: number;
  /** Suspension travel, m. */
  travel: number;
  /** Spring rate per corner, N/m, and collar preload, N. */
  spring: number; preload: number;
  /** Damping in compression and rebound, N s/m. */
  bump: number; rebound: number;
  /** Anti-roll bar rate, N/m. */
  bar: number;
  grip: number;
  /** Largest steering angle, rad. */
  steer: number;
  engine: { torque: number; peak: number; idle: number; redline: number; cylinders: number; gears: number[]; final: number };
  /** Frontal drag, N per (m/s)^2. */
  drag: number;
  /** Body points that can touch the ground, as right, up, back from the centre of mass. */
  hull: [number, number, number][];
  /** Where the winch cable leaves the front bumper. */
  fairlead: [number, number, number];
}

const box = (w: number, low: number, high: number, nose: number, tail: number, roofNose: number, roofTail: number): [number, number, number][] =>
  [-1, 1].flatMap((s) => [
    [s * w * 0.8, low + 0.12, -nose], [s * w * 0.8, low + 0.16, tail], [s * w, low, -0.55], [s * w, low, 0.6],
    [s * w * 0.8, high, -roofNose], [s * w * 0.8, high, roofTail], [s * w, (low + high) / 2, 0],
  ] as [number, number, number][]).concat([[0, low - 0.02, 0]]);

export const RIGS: readonly RigSpec[] = [
  {
    id: 'nomad', name: 'Nomad', kind: 'Rock crawler', blurb: 'Short wheelbase, huge articulation, light nose',
    mass: 1480, wheelMass: 46, gyration: [1.0, 1.1, 0.72], front: 1.26, rear: 1.26, halfTrack: 0.9, radius: 0.5, width: 0.36,
    droop: 0.47, travel: 0.48, spring: 17500, preload: 0, bump: 1900, rebound: 3000, bar: 0, grip: 1.08, steer: 0.66,
    engine: { torque: 290, peak: 3000, idle: 750, redline: 5600, cylinders: 8, gears: [2.8, 1.75, 1.2, 0.85], final: 3.9 },
    drag: 0.95, hull: box(0.66, -0.22, 0.98, 1.62, 1.55, 0.3, 0.75), fairlead: [0, -0.02, -1.74],
  },
  {
    id: 'dune', name: 'Dune Runner', kind: 'Trophy truck', blurb: 'Ultra-long travel for jumps and whoops',
    mass: 1950, wheelMass: 52, gyration: [1.35, 1.45, 0.85], front: 1.62, rear: 1.5, halfTrack: 1.0, radius: 0.5, width: 0.34,
    droop: 0.56, travel: 0.68, spring: 17000, preload: 0, bump: 2900, rebound: 3900, bar: 1500, grip: 1.0, steer: 0.56,
    engine: { torque: 560, peak: 4600, idle: 850, redline: 6900, cylinders: 8, gears: [2.5, 1.65, 1.2, 0.92], final: 4.1 },
    drag: 0.8, hull: box(0.78, -0.2, 0.86, 2.1, 2.2, 0.35, 0.85), fairlead: [0, 0.0, -2.2],
  },
  {
    id: 'atlas', name: 'Atlas', kind: 'Expedition 4×4', blurb: 'Heavy overlander with a torque-rich diesel',
    mass: 2650, wheelMass: 50, gyration: [1.35, 1.45, 0.85], front: 1.42, rear: 1.42, halfTrack: 0.86, radius: 0.47, width: 0.31,
    droop: 0.55, travel: 0.38, spring: 38000, preload: 0, bump: 4400, rebound: 6200, bar: 2500, grip: 1.02, steer: 0.6,
    engine: { torque: 580, peak: 1900, idle: 650, redline: 4200, cylinders: 6, gears: [3.3, 2.05, 1.35, 0.95], final: 3.7 },
    drag: 1.2, hull: box(0.82, -0.3, 1.2, 1.95, 2.15, 0.5, 1.9), fairlead: [0, -0.1, -2.08],
  },
];

export const rig = (id: RigId): RigSpec => RIGS.find((r) => r.id === id)!;
