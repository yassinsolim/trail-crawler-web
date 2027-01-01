import '@fontsource/barlow-condensed/latin-400.css';
import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './style.css';
import { Audio } from './audio/audio';
import { Autopilot } from './physics/autopilot';
import { MODES, type DriveMode } from './physics/drivetrain';
import { Run } from './physics/run';
import { WINCH_RANGE } from './physics/winch';
import { Stage } from './render/stage';
import { RIGS, rig, type RigId } from './rigs/specs';
import { COURSES } from './terrains';
import type { Course, CourseId } from './terrains/course';
import { $, clock, Hud } from './ui/hud';
import { Input, type Action } from './ui/input';

type Screen = 'menu' | 'drive' | 'photo';

const canvas = $<HTMLCanvasElement>('view');
const stage = new Stage(canvas), audio = new Audio(), built = new Map<CourseId, Course>();
let screen: Screen = 'menu', rigId: RigId = 'nomad', courseId: CourseId = 'canyon';
let run!: Run, pilot = new Autopilot(), fps = 60;
/** The drive left behind when the menu was opened, if it can be resumed. */
let parked: Run | null = null;
let finishShown = false;

const input = new Input(canvas, act);
input.onOrbit = (x, y) => stage.cameras.orbit(x, y);
input.onZoom = (k) => stage.cameras.zoom(k);
const hud = new Hud(() => run.vehicle.tuning, setMode, (s) => { run.jump(s); stage.cut(); });

function course(id: CourseId): Course {
  let c = built.get(id);
  if (!c) { c = COURSES.find((x) => x.id === id)!.build(); built.set(id, c); }
  return c;
}

function put(next: Run): void {
  run = next;
  stage.show(run);
  stage.cut();
}

function setScreen(s: Screen): void {
  screen = s;
  $('menu').hidden = s !== 'menu';
  $('hud').hidden = s !== 'drive';
  $('photo').hidden = s !== 'photo';
  $('finish').hidden = s !== 'drive' || !finishShown;
  input.clear();
}

/** Building a course takes a moment; let the message appear first. */
function busy(work: () => void): void {
  $('busy').hidden = false;
  requestAnimationFrame(() => setTimeout(() => { work(); $('busy').hidden = true; last = performance.now(); }));
}

/** The menu shows the chosen rig driving the chosen course by itself. */
function preview(): void {
  const next = new Run(course(courseId), rig(rigId)), d = next.vehicle.drivetrain;
  next.jump(next.course.spots[0]!.s - 6);
  pilot = new Autopilot();
  pilot.s = next.s;
  if (courseId !== 'dunes') { d.mode = '4L'; d.frontLock = d.rearLock = true; }
  put(next);
  Object.assign(stage.cameras, { view: 'chase', yaw: 2.5, tilt: 0.16, distance: 6.2 });
}

function start(): void {
  audio.start();
  parked = null;
  finishShown = false;
  busy(() => {
    put(new Run(course(courseId), rig(rigId)));
    Object.assign(stage.cameras, { view: 'chase', yaw: 0.45, tilt: 0.26, distance: 6.6 });
    hud.show(run);
    setScreen('drive');
    hud.say(courseId === 'dunes' ? 'Carry speed over the crests. Gates glow amber.' : courseId === 'canyon' ? 'Follow the amber gates. Switch to 4L before the ledges.' : 'Follow the amber gates, or pick an obstacle under Tune.', 5);
  });
}

function openMenu(): void {
  if (!run.finished) parked = run;
  $('resume').hidden = parked === null;
  setScreen('menu');
  if (parked) return;
  busy(preview);
}

function resume(): void {
  if (!parked) return;
  if (run !== parked) put(parked);
  parked = null;
  setScreen('drive');
}

function setMode(m: DriveMode): void {
  const d = run.vehicle.drivetrain;
  if (d.mode === m) return;
  d.mode = m;
  run.events.push('shift');
  hud.say(m === '2WD' ? '2WD: rear axle only' : m === '4H' ? '4H: both axles, high range' : '4L: 2.8 times the torque, low speed', 2.2);
}

function setLocks(front: boolean, rear: boolean): void {
  const d = run.vehicle.drivetrain;
  d.frontLock = front;
  d.rearLock = rear;
  run.events.push('lock');
  hud.say(front && rear ? 'Both diffs locked' : front ? 'Front diff locked' : rear ? 'Rear diff locked' : 'Diffs open', 2.2);
}

function savePhoto(): void {
  // Draw and read in one go, while the picture is still in the buffer.
  stage.draw(run, 0, 0, 0, true);
  canvas.toBlob((b) => {
    if (!b) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = `trail-crawler-${run.course.id}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
}

function act(a: Action): void {
  if (a === 'mute') { $('mute').textContent = audio.toggle() ? 'Sound off' : 'Sound on'; return; }
  if (screen === 'menu') { if (a === 'pause') resume(); return; }
  if (screen === 'photo') {
    if (a === 'photo' || a === 'pause') { setScreen('drive'); stage.cameras.cut(); }
    if (a === 'save') savePhoto();
    return;
  }
  const d = run.vehicle.drivetrain, cams = stage.cameras;
  if (a === 'locks') { const x = !(d.frontLock && d.rearLock); setLocks(x, x); }
  else if (a === 'mode') setMode(MODES[(MODES.indexOf(d.mode) + 1) % MODES.length]!);
  else if (a === 'winch') run.toggleWinch();
  else if (a === 'camera') hud.say(cams.next(), 1.6);
  else if (a === 'wheel') { if (cams.view === 'wheel') cams.wheel = (cams.wheel + 1) % 4; else cams.view = 'wheel'; cams.cut(); hud.say(cams.label(), 1.6); }
  else if (a === 'reset') run.recover();
  else if (a === 'photo') setScreen('photo');
  else if (a === 'tune') $('tuning').hidden = !$('tuning').hidden;
  else if (a === 'pause') openMenu();
}

function events(): void {
  for (const e of run.events.splice(0)) {
    if (screen !== 'drive') continue;
    audio.event(e);
    if (e === 'gate') hud.say(`Gate ${run.passed}`, 1.4);
    else if (e === 'recover') { stage.cut(); hud.say('Back on the trail', 1.6); }
    else if (e === 'hooked') hud.say('Hooked. The winch reels in by itself; E lets go.', 2.6);
    else if (e === 'released') hud.say('Winch released', 1.4);
    else if (e === 'no-anchor') hud.say(`No anchor ahead within ${WINCH_RANGE} m`, 2);
    else if (e === 'finish') finish();
  }
}

function finish(): void {
  const key = `trail-crawler:${run.course.id}:${run.vehicle.spec.id}`;
  let best = Infinity;
  try { best = Number(localStorage.getItem(key)) || Infinity; } catch { /* storage is blocked: no record kept */ }
  const record = !run.practice && run.time < best;
  if (record) try { localStorage.setItem(key, String(run.time)); } catch { /* as above */ }
  $('f-time').textContent = run.practice ? 'Practice' : clock(run.time);
  $('f-note').textContent = run.practice ? 'Drive from the start to set a time.' : record ? `Best time for the ${run.vehicle.spec.name} here` : `Best with the ${run.vehicle.spec.name}: ${clock(best)}`;
  finishShown = true;
  $('finish').hidden = false;
}

// --- Menu and buttons -----------------------------------------------------------------------
function options(id: string, list: readonly { id: string; name: string; note: string; blurb: string }[], chosen: () => string, pick: (id: string) => void): void {
  const box = $(id), mark = () => { for (const b of box.children as HTMLCollectionOf<HTMLElement>) b.setAttribute('aria-pressed', String(b.dataset.id === chosen())); };
  for (const o of list) {
    const b = document.createElement('button');
    b.dataset.id = o.id;
    for (const [tag, text] of [['b', o.name], ['small', o.note], ['span', o.blurb]] as const) { const e = document.createElement(tag); e.textContent = text; b.append(e); }
    b.onclick = () => { if (chosen() === o.id && !parked) return; pick(o.id); mark(); parked = null; $('resume').hidden = true; busy(preview); };
    box.append(b);
  }
  mark();
}
options('rigs', RIGS.map((r) => ({ ...r, note: r.kind })), () => rigId, (id) => { rigId = id as RigId; });
options('courses', COURSES.map((c) => ({ ...c, note: c.best })), () => courseId, (id) => { courseId = id as CourseId; });

$('start').onclick = start;
$('resume').onclick = resume;
$('f-again').onclick = start;
$('f-menu').onclick = openMenu;
$('photo-save').onclick = savePhoto;
$('lock-f').onclick = () => { const d = run.vehicle.drivetrain; setLocks(!d.frontLock, d.rearLock); };
$('lock-r').onclick = () => { const d = run.vehicle.drivetrain; setLocks(d.frontLock, !d.rearLock); };
$('winch').onclick = () => act('winch');
for (const b of document.querySelectorAll<HTMLElement>('[data-act]')) b.onclick = () => act(b.dataset.act as Action);
// Driving keys must go to the rig, not to the last button clicked.
$('hud').addEventListener('click', (e) => { if (e.target instanceof HTMLButtonElement && e.detail > 0) e.target.blur(); });
for (const b of document.querySelectorAll<HTMLElement>('[data-steer], [data-drive]')) {
  const key = b.dataset.steer ? 'steer' : 'drive', value = Number(b.dataset.steer ?? b.dataset.drive);
  b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); input.touch[key] = value; b.classList.add('held'); });
  for (const n of ['pointerup', 'pointercancel'] as const) b.addEventListener(n, () => { if (input.touch[key] === value) input.touch[key] = 0; b.classList.remove('held'); });
}
addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'drive' && !finishShown) openMenu(); });

// --- Frame loop -----------------------------------------------------------------------------
let last = performance.now(), frames = 0, since = last;
function frame(now: number): void {
  requestAnimationFrame(frame);
  if (!run || !$('busy').hidden) return;
  const real = Math.min((now - last) / 1000, 0.1);
  last = now;
  frames++;
  if (now - since > 500) {
    fps = (frames * 1000) / (now - since);
    hud.setFps(fps);
    if (screen === 'drive') stage.quality(fps);
    frames = 0;
    since = now;
  }
  const moving = screen === 'drive' || (screen === 'menu' && !parked), dt = moving ? real : 0;
  if (screen === 'menu' && !parked) {
    run.update(dt, pilot.steer(run.vehicle, run.course.trail, courseId === 'dunes' ? 11 : 2.6));
    if (run.finished || pilot.s > run.course.trail.length - 12) preview();
    stage.cameras.orbit(-real * 0.05, 0);
  } else if (moving) run.update(dt, input.read(real));
  events();
  if (screen === 'drive') hud.update(run, dt);
  audio.update(run.vehicle, screen === 'drive');
  stage.draw(run, dt, real, run.ahead, screen !== 'drive');
}

/** Read-only view of the game for the browser tests. Null until the first course is built. */
declare global { interface Window { trail: { snapshot(): unknown } } }
window.trail = {
  snapshot: () => {
    if (!run) return null;
    const v = run.vehicle, d = v.drivetrain, near = run.course.trail.nearest(v.pos.x, v.pos.z, run.s), f = v.forward(), deg = 180 / Math.PI;
    return {
      screen, busy: !$('busy').hidden, fps, course: run.course.id, rig: v.spec.id, view: stage.cameras.view, passed: run.passed, finished: run.finished, time: run.time, s: near.s, d: near.d, length: run.course.trail.length,
      pos: v.pos.toArray(), forward: f.toArray(), kmh: v.speed * 3.6, pitch: v.pitch * deg, roll: v.bank * deg, mode: d.mode, frontLock: d.frontLock, rearLock: d.rearLock, torque: d.torque,
      wheels: v.wheels.map((w) => ({ mm: w.comp * 1000, load: w.load, air: w.air, omega: w.omega, steer: w.steer })), winch: { state: v.winch.state, tension: v.winch.tension, length: v.winch.length }, tuning: { ...v.tuning },
      aim: run.course.trail.at(near.s + 4.5 + Math.abs(v.speed) * 0.7), wheelbase: v.spec.front + v.spec.rear, lock: v.spec.steer,
    };
  },
};

busy(() => void document.fonts.load('700 50px "Barlow Condensed"').then(() => { preview(); requestAnimationFrame(frame); }));
