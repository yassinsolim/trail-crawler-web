import { describe, expect, test } from 'vitest';
import { Autopilot } from '../physics/autopilot';
import { Run } from '../physics/run';
import { STEP } from '../physics/vehicle';
import { RIGS, rig } from '../rigs/specs';
import { COURSES } from '../terrains';
import { RTI } from '../terrains/proving';
import { finite, IDLE } from './helpers';

const built = COURSES.map((c) => c.build());

test('three rigs and three courses, each different', () => {
  expect(RIGS.map((r) => r.id)).toEqual(['nomad', 'dune', 'atlas']);
  expect(built.map((c) => c.id)).toEqual(['canyon', 'dunes', 'proving']);
  const [nomad, dune, atlas] = RIGS;
  expect(nomad!.front + nomad!.rear).toBeLessThan(Math.min(dune!.front + dune!.rear, atlas!.front + atlas!.rear));
  expect(dune!.travel).toBeGreaterThan(Math.max(nomad!.travel, atlas!.travel));
  expect(atlas!.mass).toBeGreaterThan(Math.max(nomad!.mass, dune!.mass));
});

describe.each(built.map((c) => [c.id, c] as const))('%s', (id, course) => {
  test('the ground is whole, and no gate or post is buried', () => {
    expect(course.surface.heights.every(Number.isFinite)).toBe(true);
    expect(course.gates).toHaveLength(10);
    course.gates.forEach((g, i) => { if (i) expect(g.s).toBeGreaterThan(course.gates[i - 1]!.s + 5); });
    for (const a of course.anchors) expect(a.y).toBeGreaterThan(course.surface.height(a.x, a.z));
    for (const g of course.gates) expect(Math.abs(course.trail.nearest(g.x, g.z).d)).toBeLessThan(0.5);
  });

  test.each(RIGS.map((r) => r.id))('%s drives it from start to finish through every gate', (rigId) => {
    const run = new Run(course, rig(rigId)), pilot = new Autopilot(), d = run.vehicle.drivetrain;
    if (id !== 'dunes') { d.mode = '4L'; d.frontLock = d.rearLock = true; }
    let t = 0, last = 0, since = 0;
    for (; t < 420 && !run.finished; t += STEP) {
      // Like a player: no progress for a while, so use the winch.
      if (run.s > last + 0.4) { last = run.s; since = t; }
      if (t - since > 4 && run.vehicle.winch.state === 'stowed') { run.toggleWinch(); since = t; }
      run.tick(pilot.steer(run.vehicle, course.trail, id === 'dunes' ? 11 : 2.6));
    }
    expect(finite(run.vehicle)).toBe(true);
    expect(run.passed).toBe(10);
    expect(run.events.filter((e) => e === 'gate')).toHaveLength(9);
    expect(run.events).toContain('finish');
  });
});

test('gates only count in order', () => {
  const run = new Run(built[0]!, rig('nomad')), g = built[0]!.gates[3]!;
  run.vehicle.place(g.x, g.z, g.dx, g.dz);
  run.tick(IDLE);
  expect(run.passed).toBe(0);
});

test('the articulation ramp rises at 30 degrees under one side only', () => {
  const s = built[2]!.surface, up = (x: number) => s.ground(x, RTI.z - 1.2) - s.ground(x, RTI.z - 0.3);
  expect((Math.atan(up(-54 - 1) / 0.9) * 180) / Math.PI).toBeCloseTo(30, 0);
  expect(Math.abs(up(-54 + 1))).toBeLessThan(0.05);
});

test.each(RIGS.map((r) => r.id))('%s on its roof is set back on its wheels', (id) => {
  const run = new Run(built[2]!, rig(id));
  run.jump(150);
  const v = run.vehicle;
  v.quat.premultiply(v.quat.clone().setFromAxisAngle(v.forward(), Math.PI));
  v.pos.y += 1;
  for (let t = 0; t < 12; t += STEP) run.tick(IDLE);
  expect(run.events).toContain('recover');
  expect(Math.abs(v.bank)).toBeLessThan(0.3);
  expect(v.wheels.every((w) => w.load > 0)).toBe(true);
});
