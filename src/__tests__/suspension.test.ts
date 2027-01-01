import { describe, expect, test } from 'vitest';
import { GRAVITY } from '../physics/vehicle';
import { RIGS } from '../rigs/specs';
import { drive, finite, flat, on } from './helpers';

describe.each(RIGS.map((r) => [r.id, r] as const))('%s', (id, spec) => {
  test('settles where the springs carry the weight', () => {
    const v = on(flat, id);
    v.pos.y += 0.15;
    drive(v, 6);
    const level = (spec.mass * GRAVITY) / 4 / spec.spring;
    expect(v.wheels.reduce((a, w) => a + w.comp, 0) / 4).toBeCloseTo(level, 2);
    expect(v.wheels[0]!.comp).toBeCloseTo(v.wheels[1]!.comp, 4);
    // The tyres carry the body and the wheels.
    expect(v.wheels.reduce((a, w) => a + w.load, 0) / ((spec.mass + 4 * spec.wheelMass) * GRAVITY)).toBeCloseTo(1, 2);
    expect(v.vel.length()).toBeLessThan(0.01);
  });

  test('a push dies away instead of bouncing on', () => {
    const v = on(flat, id);
    drive(v, 3);
    const rest = v.pos.y, far: number[] = [];
    v.vel.y = -1;
    for (let i = 0; i < 4; i++) { let most = 0; drive(v, 0.75, undefined, () => { most = Math.max(most, Math.abs(v.pos.y - rest)); }); far.push(most); }
    expect(far[0]).toBeGreaterThan(0.04);
    expect(far[1]).toBeLessThan(far[0]! * 0.4);
    expect(far[3]).toBeLessThan(far[0]! * 0.05);
  });

  test('survives a 6 m drop while rolled over and spinning', () => {
    const v = on(flat, id);
    v.pos.y += 6;
    v.quat.setFromAxisAngle(v.forward(), 2.2);
    v.spin.set(3, 1, -4);
    let most = 0;
    drive(v, 6, undefined, () => { most = Math.max(most, v.vel.length()); });
    expect(finite(v)).toBe(true);
    // Never faster than the fall itself: the ground adds no energy.
    expect(most).toBeLessThan(13);
    expect(v.pos.y).toBeGreaterThan(0);
  });
});

test('stiffer springs sag less, and the ride height slider lifts the body by what it says', () => {
  const at = (set: object) => { const v = on(flat); Object.assign(v.tuning, set); drive(v, 6); return v; };
  const stock = at({}), stiff = at({ spring: 1.5 }), tall = at({ ride: 0.06 });
  expect(stiff.wheels[0]!.comp / stock.wheels[0]!.comp).toBeCloseTo(1 / 1.5, 1);
  expect(tall.pos.y - stock.pos.y).toBeCloseTo(0.06, 2);
});

test('more damping settles a push with less overshoot', () => {
  const overshoot = (damping: number) => {
    const v = on(flat);
    v.tuning.damping = damping;
    drive(v, 3);
    const rest = v.pos.y;
    let high = 0;
    v.vel.y = -1.2;
    drive(v, 2, undefined, () => { high = Math.max(high, v.pos.y - rest); });
    return high;
  };
  expect(overshoot(0.4)).toBeGreaterThan(overshoot(1.8) * 2);
});
