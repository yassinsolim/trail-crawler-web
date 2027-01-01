import { clamp } from '../core/math';
import { MODES, type DriveMode } from '../physics/drivetrain';
import type { Run } from '../physics/run';
import { STOCK, type Tuning } from '../physics/vehicle';
import type { RigId } from '../rigs/specs';

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const NS = 'http://www.w3.org/2000/svg';
const LABELS = ['FL', 'FR', 'RL', 'RR'];

function svg<K extends keyof SVGElementTagNameMap>(parent: Element, name: K, attrs: Record<string, string | number>, text?: string): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
  parent.append(e);
  return e;
}

export const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

/** Rig outlines for the clinometers, drawn around their own middle. */
const SIDE: Record<RigId, string> = {
  nomad: 'M-27 6L-27 -4L-10 -6L-4 -19L13 -19L24 -3L28 -2L27 6Z',
  dune: 'M-32 5L-30 -3L-13 -9L-4 -19L10 -19L14 -8L33 -8L32 5Z',
  atlas: 'M-30 6L-30 -5L-15 -8L-9 -20L31 -20L32 6Z',
};

const SLIDERS: { key: keyof Tuning; name: string; min: number; max: number; step: number; show: (v: number) => string }[] = [
  { key: 'ride', name: 'Ride height', min: -0.1, max: 0.14, step: 0.01, show: (v) => `${v > 0 ? '+' : ''}${Math.round(v * 1000)} mm` },
  { key: 'spring', name: 'Spring stiffness', min: 0.5, max: 2.2, step: 0.05, show: (v) => `${Math.round(v * 100)}%` },
  { key: 'damping', name: 'Shock damping', min: 0.15, max: 2.5, step: 0.05, show: (v) => `${Math.round(v * 100)}%` },
  { key: 'grip', name: 'Tire grip', min: 0.4, max: 1.6, step: 0.05, show: (v) => `${Math.round(v * 100)}%` },
];

interface Corner { bar: SVGRectElement; sag: SVGLineElement; mm: SVGTextElement; tyre: SVGRectElement; foot: SVGCircleElement; shaft: SVGLineElement }

export class Hud {
  private readonly corners: Corner[] = [];
  private diffs: { ring: SVGCircleElement; lock: SVGPathElement }[] = [];
  private prop: SVGLineElement[] = [];
  private tilt: { body: SVGGElement; shape: SVGPathElement; text: SVGTextElement }[] = [];
  private readonly texts = new Map<Element, string>();
  private hintT = 0;
  private stuckT = 0;
  private travel = 1;

  constructor(private readonly tuning: () => Tuning, setMode: (m: DriveMode) => void, private readonly jump: (s: number) => void) {
    for (const m of MODES) {
      const b = document.createElement('button');
      b.textContent = m;
      b.dataset.mode = m;
      b.onclick = () => setMode(m);
      $('modes').append(b);
    }
    for (const s of SLIDERS) {
      const label = document.createElement('label'), name = document.createElement('span'), out = document.createElement('output'), input = document.createElement('input');
      name.textContent = s.name;
      Object.assign(input, { type: 'range', min: s.min, max: s.max, step: s.step, id: `s-${s.key}` });
      input.oninput = () => { this.tuning()[s.key] = +input.value; out.textContent = s.show(+input.value); };
      label.append(name, out, input);
      $('sliders').append(label);
    }
    $('stock').onclick = () => { Object.assign(this.tuning(), STOCK); this.sliders(); };
    this.buildPlan();
    this.buildTilt();
  }

  private sliders(): void {
    for (const s of SLIDERS) {
      const input = $<HTMLInputElement>(`s-${s.key}`);
      input.value = String(this.tuning()[s.key]);
      input.previousElementSibling!.textContent = s.show(this.tuning()[s.key]);
    }
  }

  /** The rig from above: each wheel with its travel, and the shafts that drive it. */
  private buildPlan(): void {
    const root = svg($('plan'), 'svg', { viewBox: '0 0 300 216', role: 'img' });
    const cx = 150, front = 54, rear = 162;
    svg(root, 'path', { class: 'frame', d: `M${cx - 17} 24L${cx + 17} 24L${cx + 21} 88L${cx + 21} 190L${cx - 21} 190L${cx - 21} 88Z` });
    this.prop = [svg(root, 'line', { class: 'shaft', x1: cx, x2: cx, y1: front, y2: 108 }), svg(root, 'line', { class: 'shaft', x1: cx, x2: cx, y1: 108, y2: rear })];
    for (let i = 0; i < 4; i++) {
      const side = i % 2 ? 1 : -1, y = i < 2 ? front : rear, x = cx + side * 58, bx = cx + side * 92;
      const shaft = svg(root, 'line', { class: 'shaft', x1: cx, x2: x, y1: y, y2: y });
      const tyre = svg(root, 'rect', { class: 'tyre', x: x - 10, y: y - 25, width: 20, height: 50, rx: 5 });
      svg(root, 'rect', { class: 'slot', x: bx - 6, y: y - 34, width: 12, height: 68, rx: 2 });
      const bar = svg(root, 'rect', { class: 'bar', x: bx - 6, y: y + 34, width: 12, height: 0, rx: 2 });
      const sag = svg(root, 'line', { class: 'sag', x1: bx - 9, x2: bx + 9, y1: y, y2: y });
      const foot = svg(root, 'circle', { class: 'foot', cx: x, cy: y, r: 4 });
      const tx = bx + side * 13, anchor = side < 0 ? 'end' : 'start';
      svg(root, 'text', { class: 'label', x: tx, y: y - 16, 'text-anchor': anchor }, LABELS[i]);
      const mm = svg(root, 'text', { class: 'mm', id: `mm-${LABELS[i]}`, x: tx, y: y + 6, 'text-anchor': anchor });
      svg(root, 'text', { class: 'unit', x: tx, y: y + 21, 'text-anchor': anchor }, 'mm');
      this.corners.push({ bar, sag, mm, tyre, foot, shaft });
    }
    this.diffs = [front, rear].map((y) => ({ ring: svg(root, 'circle', { class: 'diff', cx, cy: y, r: 12 }), lock: svg(root, 'path', { class: 'lock', d: `M${cx - 5.5} ${y - 0.5}h11v7.5h-11zM${cx - 3.2} ${y - 0.5}v-2.6a3.2 3.2 0 0 1 6.4 0v2.6` }) }));
    svg(root, 'rect', { class: 'case', x: cx - 17, y: 97, width: 34, height: 22, rx: 3 });
    svg(root, 'text', { class: 'mode', id: 'case-mode', x: cx, y: 113, 'text-anchor': 'middle' });
  }

  private buildTilt(): void {
    this.tilt = ['Pitch', 'Roll'].map((name, k) => {
      const root = svg($('tilt'), 'svg', { viewBox: '-60 -60 120 130', role: 'img', 'aria-label': name });
      svg(root, 'circle', { class: 'dial', r: 54 });
      for (let a = -60; a <= 60; a += 10) for (const s of [0, 180]) svg(root, 'line', { class: a % 30 ? 'tick' : 'tick big', x1: a % 30 ? 47 : 43, x2: 52, y1: 0, y2: 0, transform: `rotate(${a + s})` });
      const body = svg(root, 'g', {});
      svg(body, 'line', { class: 'needle', x1: -52, x2: -40, y1: 0, y2: 0 });
      svg(body, 'line', { class: 'needle', x1: 40, x2: 52, y1: 0, y2: 0 });
      const shape = svg(body, 'path', { class: 'rig', d: k ? 'M-16 5L-16 -6L-12 -8L-10 -20L10 -20L12 -8L16 -6L16 5Z' : SIDE.nomad });
      if (k) { svg(body, 'rect', { class: 'rig', x: -24, y: -4, width: 8, height: 17, rx: 2 }); svg(body, 'rect', { class: 'rig', x: 16, y: -4, width: 8, height: 17, rx: 2 }); }
      else for (const x of [-20, 20]) svg(body, 'circle', { class: 'hub', cx: x, cy: 6, r: 8.5 });
      const text = svg(root, 'text', { class: 'deg', id: k ? 'roll' : 'pitch', y: 35, 'text-anchor': 'middle' });
      svg(root, 'text', { class: 'label', y: 68, 'text-anchor': 'middle' }, name);
      return { body, shape, text };
    });
  }

  private text(e: Element, s: string): void {
    if (this.texts.get(e) === s) return;
    this.texts.set(e, s);
    e.textContent = s;
  }

  /** Sets up for a new run. */
  show(run: Run): void {
    const { vehicle, course } = run, { spec } = vehicle;
    this.travel = spec.travel;
    this.tilt[0]!.shape.setAttribute('d', SIDE[spec.id]);
    this.text($('course'), course.name);
    this.text($('gate-of'), String(course.gates.length));
    $('pips').replaceChildren(...course.gates.map(() => document.createElement('li')));
    $('spots').replaceChildren(...course.spots.map((s) => {
      const b = document.createElement('button');
      b.textContent = s.name;
      b.onclick = () => { this.jump(s.s); b.blur(); };
      return b;
    }));
    this.sliders();
    this.stuckT = 0;
    this.say('');
  }

  say(text: string, seconds = 3.5): void {
    this.text($('hint'), text);
    $('hint').classList.toggle('on', text !== '');
    this.hintT = seconds;
  }

  setFps(fps: number): void { this.text($('fps'), `${Math.round(fps)} fps`); }

  update(run: Run, dt: number): void {
    const v = run.vehicle, d = v.drivetrain, { spec } = v, on = (e: Element, c: string, x: boolean) => { if (e.classList.contains(c) !== x) e.classList.toggle(c, x); };
    v.wheels.forEach((w, i) => {
      const c = this.corners[i]!, y = i < 2 ? 54 : 162, k = clamp(w.comp / this.travel, 0, 1), mm = Math.round(clamp(w.comp, 0, this.travel) * 1000);
      c.bar.setAttribute('y', (y + 34 - k * 68).toFixed(1));
      c.bar.setAttribute('height', (k * 68).toFixed(1));
      const s = (y + 34 - (v.sag(i) / this.travel) * 68).toFixed(1);
      c.sag.setAttribute('y1', s);
      c.sag.setAttribute('y2', s);
      this.text(c.mm, String(mm));
      const up = w.air > 0.04, spinning = Math.abs(w.omega * spec.radius) > 1 && w.slip > 1.5 || (up && Math.abs(w.omega) > 6);
      on(c.bar, 'hard', k > 0.86);
      on(c.tyre, 'air', up);
      on(c.tyre, 'spin', spinning);
      on(c.foot, 'air', up);
      c.tyre.setAttribute('transform', `rotate(${((w.steer * 180) / Math.PI).toFixed(1)} ${150 + (i % 2 ? 58 : -58)} ${y})`);
      on(c.shaft, 'on', i > 1 || d.mode !== '2WD');
    });
    on(this.prop[0]!, 'on', d.mode !== '2WD');
    on(this.prop[1]!, 'on', true);
    [d.frontLock && d.mode !== '2WD', d.rearLock].forEach((x, i) => { on(this.diffs[i]!.ring, 'on', x); on(this.diffs[i]!.lock, 'on', x); });
    this.text($('case-mode'), d.mode);
    for (const b of $('modes').children as HTMLCollectionOf<HTMLElement>) { const x = String(b.dataset.mode === d.mode); if (b.getAttribute('aria-pressed') !== x) b.setAttribute('aria-pressed', x); }
    for (const [id, x] of [['lock-f', d.frontLock], ['lock-r', d.rearLock], ['winch', v.winch.state !== 'stowed']] as const) if ($(id).getAttribute('aria-pressed') !== String(x)) $(id).setAttribute('aria-pressed', String(x));
    this.text($('winch'), v.winch.state === 'hooked' ? `${(v.winch.tension / 1000).toFixed(1)} kN` : 'Winch');

    const tilt = [v.pitch, v.bank].map((a) => (a * 180) / Math.PI);
    // The side view faces left, so nose-up turns it clockwise.
    this.tilt.forEach((t, i) => { t.body.setAttribute('transform', `rotate(${tilt[i]!.toFixed(1)})`); this.text(t.text, `${Math.round(Math.abs(tilt[i]!))}°`); on(t.body, 'steep', Math.abs(tilt[i]!) > 32); });
    this.text($('kmh'), String(Math.round(Math.abs(v.speed) * 3.6)));
    $('rev').style.transform = `scaleX(${clamp(d.rpm / spec.engine.redline, 0, 1).toFixed(3)})`;
    this.text($('gear'), `${v.pedal < -0.02 ? 'R' : d.gear + 1} gear, ${Math.round(d.rpm / 50) * 50} rpm`);
    this.text($('gate-n'), String(run.passed));
    this.text($('clock'), run.practice ? 'Practice' : clock(run.time));
    [...$('pips').children].forEach((p, i) => { on(p, 'done', i < run.passed); on(p, 'next', i === run.passed); });
    this.coach(run, dt);
    if (this.hintT > 0 && (this.hintT -= dt) <= 0) this.say('');
  }

  /** Says what to try when the rig is trying to move and is not. */
  private coach(run: Run, dt: number): void {
    const v = run.vehicle, d = v.drivetrain;
    this.stuckT = Math.abs(v.pedal) > 0.5 && Math.abs(v.speed) < 0.5 ? this.stuckT + dt : 0;
    if (this.stuckT < 1.4 || this.hintT > 0) return;
    const spins = v.wheels.some((w) => (w.air > 0.04 || w.load < 900) && Math.abs(w.omega) > 5);
    const open = !d.rearLock || (!d.frontLock && d.mode !== '2WD');
    if (v.winch.state !== 'stowed') return;
    if (spins && open) this.say('The open diff is spinning the lifted wheel. Lock the diffs.');
    else if (v.pitch > 0.3 && d.mode !== '4L') this.say('Not enough torque. Shift to 4L.');
    else this.say('Too steep for the tires. Fire the winch, or recover and try another line.');
  }
}
