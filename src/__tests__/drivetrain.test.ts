import { describe, expect, test } from 'vitest';
import { Autopilot } from '../physics/autopilot';
import { Drivetrain, LOW_RANGE, type DriveMode } from '../physics/drivetrain';
import { Run } from '../physics/run';
import { STEP } from '../physics/vehicle';
import { rig } from '../rigs/specs';
import { COURSES } from '../terrains';
import { drive, flat, GAS, on, slope } from './helpers';

const proving = COURSES.find((c) => c.id === 'proving')!.build();

describe('differentials', () => {
  test('open gives equal torque at unequal speed; locked gives equal speed', () => {
    const d = new Drivetrain(rig('nomad')), out = new Float64Array(4);
    d.mode = '2WD';
    d.drive(1, [0, 0, 20, 1], STEP, out);
    expect(out[2]).toBeGreaterThan(0);
    expect(out[2]).toBe(out[3]);
    expect([out[0], out[1]]).toEqual([0, 0]);
    const open = new Float64Array([0, 0, 20, 2]), locked = open.slice();
    d.couple(open);
    d.rearLock = true;
    d.couple(locked);
    expect([...open]).toEqual([0, 0, 20, 2]);
    expect([...locked]).toEqual([0, 0, 11, 11]);
  });

  // Left wheels on ice, right wheels on rock, 14 degrees up. The driver steers to stay straight.
  test('on split grip an open rig spins in place and a locked one climbs', () => {
    const climb = (lock: boolean) => {
      const v = on(slope(14, (x) => (x < 0 ? 0.04 : 1)));
      v.drivetrain.mode = '4L';
      v.drivetrain.frontLock = v.drivetrain.rearLock = lock;
      const from = v.pos.y, c = { drive: 0.5, steer: 0, handbrake: false };
      let rose = -Infinity, apart = 0;
      drive(v, 5, c, () => {
        c.steer = Math.max(-1, Math.min(1, -4 * v.forward().x - 0.6 * v.pos.x));
        rose = Math.max(rose, v.pos.y - from);
        apart = Math.max(apart, Math.abs(v.wheels[2]!.omega - v.wheels[3]!.omega));
      });
      return { rose, apart };
    };
    const open = climb(false), locked = climb(true);
    expect(open.rose).toBeLessThan(0.3);
    expect(open.apart).toBeGreaterThan(8);
    expect(locked.rose).toBeGreaterThan(1.5);
    expect(locked.apart).toBeLessThan(0.01);
  });

  // The same lesson on the real obstacle: the pits lift one wheel of each axle.
  test('the mogul climb stops an open rig at a crawl and lets a locked one through', () => {
    const crawl = (lock: boolean) => {
      const run = new Run(proving, rig('nomad')), pilot = new Autopilot(), from = run.course.spots.find((s) => s.name === 'Mogul climb')!.s;
      run.jump(from);
      pilot.s = run.s;
      run.vehicle.drivetrain.mode = '4L';
      run.vehicle.drivetrain.frontLock = run.vehicle.drivetrain.rearLock = lock;
      let lifted = 0;
      for (let t = 0; t < 30 && run.s < from + 40; t += STEP) { run.tick(pilot.steer(run.vehicle, run.course.trail, 1.5)); lifted = Math.max(lifted, ...run.vehicle.wheels.map((w) => w.air)); }
      return { far: run.s - from, lifted };
    };
    const open = crawl(false), locked = crawl(true);
    expect(open.lifted).toBeGreaterThan(0.3);
    expect(open.far).toBeLessThan(25);
    expect(locked.far).toBeGreaterThanOrEqual(39.9);
  });
});

describe('transfer case', () => {
  const pull = (mode: DriveMode) => {
    const d = new Drivetrain(rig('atlas')), out = new Float64Array(4);
    d.mode = mode;
    for (let i = 0; i < 10; i++) d.drive(1, [0, 0, 0, 0], STEP, out);
    return out.reduce((a, b) => a + b);
  };
  test('low range multiplies wheel torque by 2.8', () => {
    expect(LOW_RANGE).toBe(2.8);
    expect(pull('4L') / pull('4H')).toBeCloseTo(2.8, 6);
    expect(pull('2WD')).toBeCloseTo(pull('4H'), 6);
  });
  test('low range caps the speed', () => {
    const top = (mode: DriveMode) => { const v = on(flat); v.drivetrain.mode = mode; drive(v, 12, GAS); return v.speed * 3.6; };
    expect(top('4L')).toBeLessThan(35);
    expect(top('4H')).toBeGreaterThan(80);
  });
  test('four driven wheels climb a slick slope that two cannot', () => {
    const rose = (mode: DriveMode) => { const v = on(slope(16, () => 0.42)); v.drivetrain.mode = mode; v.drivetrain.rearLock = true; const y = v.pos.y; drive(v, 5, GAS); return v.pos.y - y; };
    expect(rose('2WD')).toBeLessThan(0.2);
    expect(rose('4H')).toBeGreaterThan(1);
  });
});
