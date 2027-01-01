import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { pickAnchor, WINCH_RANGE } from '../physics/winch';
import { Run } from '../physics/run';
import { STEP } from '../physics/vehicle';
import { Autopilot } from '../physics/autopilot';
import { RIGS, rig } from '../rigs/specs';
import { COURSES } from '../terrains';
import { CLIFF } from '../terrains/proving';
import { drive, flat, IDLE, on } from './helpers';

const post = (x: number, z: number) => ({ x, y: 1, z, base: 0 });
const proving = COURSES.find((c) => c.id === 'proving')!.build();

test('picks the nearest anchor ahead and in range', () => {
  const near = post(2, -12), pick = (...a: ReturnType<typeof post>[]) => pickAnchor(a, new Vector3(0, 1, 0), new Vector3(0, 0, -1));
  expect(pick(post(0, -25), near, post(0, 5))).toBe(near);
  expect(pick(post(0, 5), post(20, -1))).toBeNull();
  expect(pick(post(0, -WINCH_RANGE - 1))).toBeNull();
});

test('pulls towards the anchor, never harder than the cable allows, and lets go at the end', () => {
  const v = on(flat), from = v.pos.z;
  v.winch.attach(post(0, -14));
  const seen = new Set<string>();
  let most = 0;
  drive(v, 14, IDLE, () => { seen.add(v.winch.state); most = Math.max(most, v.winch.tension); });
  expect([...seen]).toEqual(['shooting', 'hooked', 'stowed']);
  expect(most).toBeGreaterThan(300);
  expect(most).toBeLessThan(60_000);
  expect(from - v.pos.z).toBeGreaterThan(7);
  expect(Math.abs(v.pos.x)).toBeLessThan(0.3);
});

test.each(RIGS.map((r) => r.id))('%s cannot drive up the cliff but the winch takes it up', (id) => {
  const climb = (useWinch: boolean) => {
    const run = new Run(proving, rig(id)), pilot = new Autopilot(), d = run.vehicle.drivetrain;
    run.jump(run.course.spots.find((s) => s.name === 'Winch cliff')!.s);
    pilot.s = run.s;
    d.mode = '4L'; d.frontLock = d.rearLock = true;
    const from = run.vehicle.pos.y;
    if (useWinch) run.toggleWinch();
    let high = 0;
    for (let t = 0; t < 30; t += STEP) { run.tick(pilot.steer(run.vehicle, run.course.trail, 2)); high = Math.max(high, run.vehicle.pos.y - from); }
    return high;
  };
  expect(climb(false)).toBeLessThan(CLIFF.height * 0.75);
  expect(climb(true)).toBeGreaterThan(CLIFF.height * 0.9);
});
