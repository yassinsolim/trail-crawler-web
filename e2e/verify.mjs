// Plays the built game in Chromium with real keys, clicks and touches.
//   npm run e2e                                  tests dist/
//   npm run e2e -- https://example.com/game/     tests a deployed copy
// SHOTS=<folder> chooses where the pictures go.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { preview } from 'vite';

const shots = process.env.SHOTS ?? 'test-results', ci = Boolean(process.env.GITHUB_ACTIONS);
mkdirSync(shots, { recursive: true });
let url = process.argv[2], server;
if (!url) { server = await preview({ preview: { port: 4387, strictPort: true }, logLevel: 'error' }); url = 'http://localhost:4387/'; }

// The CI machine has no GPU, so it draws in software there.
const browser = await chromium.launch({ channel: 'chromium', args: ci ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])] });
const problems = [], patience = ci ? 8 : 1;

async function open(options) {
  const context = await browser.newContext(options), page = await context.newPage();
  page.setDefaultTimeout(30_000 * patience);
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') { if (!/GPU stall due to ReadPixels/.test(m.text())) problems.push(`console ${m.type()}: ${m.text()}`); } });
  page.on('pageerror', (e) => problems.push(`page: ${e.stack}`));
  page.on('requestfailed', (r) => problems.push(`request: ${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`); });
  await page.addInitScript(readFileSync(new URL('./driver.js', import.meta.url), 'utf8'));
  await page.goto(url);
  await ready(page);
  return page;
}
const ready = (page) => page.waitForFunction(() => window.trail?.snapshot() && document.getElementById('busy').hidden);
const look = (page) => page.evaluate(() => window.trail.snapshot());
const until = (page, test, arg, seconds = 30) => page.waitForFunction(test, arg, { timeout: seconds * 1000 * patience });
const text = (page, id) => page.locator(`#${id}`).textContent();

/** Saves the picture and proves it is not blank: a blank or flat canvas has hardly any distinct colours. */
async function shot(page, name) {
  const png = await page.screenshot({ path: `${shots}/${name}.png` });
  const colours = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const c = document.createElement('canvas');
    c.width = 160; c.height = 90;
    const g = c.getContext('2d');
    g.drawImage(image, 0, 0, 160, 90);
    const d = g.getImageData(0, 0, 160, 90).data, seen = new Set();
    for (let i = 0; i < d.length; i += 4) seen.add(((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3));
    return seen.size;
  }, png.toString('base64'));
  assert.ok(colours > 150, `${name}: only ${colours} colours`);
}

async function begin(page, rig, course) {
  if ((await look(page)).screen !== 'menu') await page.keyboard.press('Escape');
  await ready(page);
  await page.click(`[data-id=${rig}]`); await ready(page);
  await page.click(`[data-id=${course}]`); await ready(page);
  await page.click('#start'); await ready(page);
  await until(page, () => window.trail.snapshot().screen === 'drive');
  const s = await look(page);
  assert.deepEqual([s.rig, s.course, s.passed], [rig, course, 0]);
}
async function spot(page, name) {
  await page.keyboard.press('t');
  await page.locator('#spots button', { hasText: name }).click();
  await page.keyboard.press('t');
}
const bot = (page, speed) => page.evaluate((v) => { bot.forget(); Object.assign(bot, { on: true, speed: v }); }, speed);
const stop = (page) => page.evaluate(() => { bot.stop(); return bot.report(); });
async function low(page) {
  await page.click('[data-mode="4L"]');
  const s = await look(page);
  if (!s.frontLock || !s.rearLock) await page.keyboard.press('l');
}

let passed = 0;
const failed = [];
async function check(name, work) {
  const t = Date.now();
  try { await work(); passed++; console.log(`ok    ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`); } catch (e) { failed.push(name); console.log(`FAIL  ${name}\n${e.stack}`); }
}

// Software drawing is slow, so CI uses a smaller window.
const page = await open({ viewport: ci ? { width: 960, height: 540 } : { width: 1600, height: 900 } });

await check('menu shows three rigs and three courses over a live scene', async () => {
  assert.equal(await page.locator('#rigs button').count(), 3);
  assert.equal(await page.locator('#courses button').count(), 3);
  const a = await look(page);
  await until(page, (x) => Math.hypot(window.trail.snapshot().pos[0] - x[0], window.trail.snapshot().pos[2] - x[2]) > 0.5, a.pos);
  await shot(page, '01-menu');
});

await check('G, L and the buttons work the transfer case and the locks', async () => {
  await begin(page, 'nomad', 'canyon');
  assert.equal((await look(page)).mode, '4H');
  await page.keyboard.press('g');
  assert.equal((await look(page)).mode, '4L');
  await page.keyboard.press('g');
  assert.equal((await look(page)).mode, '2WD');
  await page.click('[data-mode="4L"]');
  // The instruments repaint on the next frame.
  await page.waitForSelector('[data-mode="4L"][aria-pressed=true]');
  await page.keyboard.press('l');
  let s = await look(page);
  assert.ok(s.frontLock && s.rearLock);
  await page.click('#lock-f');
  s = await look(page);
  assert.ok(!s.frontLock && s.rearLock);
  await page.click('#lock-f');
});

await check('canyon: the Nomad flexes over the cross-axle steps', async () => {
  await low(page);
  await spot(page, 'Cross-axle steps');
  await bot(page, 2.5);
  await until(page, () => bot.seen.axle > 120 && bot.seen.shown.size > 20);
  await shot(page, '02-canyon-cross-axle');
  await page.keyboard.press('c');
  assert.equal((await look(page)).view, 'wheel');
  await page.waitForTimeout(400);
  await shot(page, '03-canyon-suspension-cam');
  await page.keyboard.press('v');
  await page.waitForTimeout(300);
  await page.keyboard.press('c');
  assert.equal((await look(page)).view, 'hood');
  await page.waitForTimeout(300);
  await shot(page, '04-canyon-hood-cam');
  await page.keyboard.press('c');
  assert.equal((await look(page)).view, 'chase');
  await stop(page);
});

await check('canyon: gates count as the rig drives through them', async () => {
  await spot(page, 'Boulder garden');
  const from = (await look(page)).passed;
  await bot(page, 3);
  await until(page, (n) => window.trail.snapshot().passed > n, from, 40);
  assert.equal(await text(page, 'gate-n'), String((await look(page)).passed));
  await shot(page, '05-canyon-boulders');
  await stop(page);
});

await check('dunes: the Dune Runner leaves the ground and lands', async () => {
  await begin(page, 'dune', 'dunes');
  await bot(page, 19);
  await until(page, () => bot.seen.airborne > 2, null, 40);
  await shot(page, '06-dunes-air');
  await page.waitForTimeout(1500);
  const r = await stop(page), s = await look(page);
  assert.ok(r.top > 45, `top speed ${r.top}`);
  assert.ok(Math.abs(s.roll) < 60);
  await spot(page, 'Oasis');
  await bot(page, 12);
  await page.waitForTimeout(3500);
  await shot(page, '07-dunes-oasis');
  await stop(page);
});

await check('proving ground: the ramp tilts the Atlas and lifts a wheel', async () => {
  await begin(page, 'atlas', 'proving');
  await low(page);
  await spot(page, 'RTI ramp');
  await bot(page, 2.5);
  await until(page, () => Math.abs(window.trail.snapshot().roll) > 14);
  await shot(page, '08-proving-rti-ramp');
  const r = await stop(page);
  assert.ok(r.axle > 100, `left and right differ by ${r.axle} mm`);
  assert.ok(r.shown > 20, 'the instruments move');
});

await check('proving ground: open diffs stall on the moguls, locks climb them', async () => {
  await begin(page, 'nomad', 'proving');
  await page.click('[data-mode="4L"]');
  const far = async (locks) => {
    let s = await look(page);
    if (s.rearLock !== locks) await page.keyboard.press('l');
    await spot(page, 'Mogul climb');
    const from = (await look(page)).s, t = (await look(page)).time;
    await bot(page, 1.5);
    // Stops early once the climb is done; game time, so a slow machine gets the same chance.
    await until(page, ([a, b]) => window.trail.snapshot().s > a + 36 || window.trail.snapshot().time > b + 32, [from, t], 60);
    await shot(page, locks ? '10-proving-moguls-locked' : '09-proving-moguls-open');
    await stop(page);
    s = await look(page);
    return s.s - from;
  };
  const open = await far(false), locked = await far(true);
  console.log(`      open ${open.toFixed(1)} m, locked ${locked.toFixed(1)} m`);
  assert.ok(open < 28, `open went ${open} m`);
  assert.ok(locked > 35, `locked went ${locked} m`);
});

await check('the winch pulls the rig up the cliff', async () => {
  await low(page);
  await spot(page, 'Winch cliff');
  const from = (await look(page)).pos[1];
  await page.keyboard.press('e');
  assert.notEqual((await look(page)).winch.state, 'stowed');
  await bot(page, 2);
  await until(page, (y) => window.trail.snapshot().pos[1] > y + 2 && window.trail.snapshot().winch.tension > 2000, from, 45);
  await shot(page, '11-proving-winch');
  await until(page, (y) => window.trail.snapshot().pos[1] > y + 4.6, from, 45);
  const r = await stop(page);
  console.log(`      strongest pull ${(r.tension / 1000).toFixed(1)} kN`);
});

await check('tuning changes the ride while driving', async () => {
  await begin(page, 'nomad', 'proving');
  await page.waitForTimeout(2500 * patience);
  const mean = (s) => s.wheels.reduce((a, w) => a + w.mm, 0) / 4, before = mean(await look(page));
  await page.keyboard.press('t');
  const slide = (name, v) => page.locator('#sliders label', { hasText: name }).locator('input').evaluate((e, x) => { e.value = String(x === 'max' ? e.max : e.min); e.dispatchEvent(new Event('input', { bubbles: true })); }, v);
  await slide('Spring', 'max');
  await slide('Damping', 'max');
  await page.waitForTimeout(2500 * patience);
  const s = await look(page), after = mean(s);
  assert.ok(s.tuning.spring > 1 && s.tuning.damping > 1);
  assert.ok(Math.abs(after * s.tuning.spring - before) < before * 0.06, `sag ${before} then ${after} mm at ${s.tuning.spring}x`);
  await shot(page, '12-tuning');
  await page.click('#stock');
  assert.equal((await look(page)).tuning.spring, 1);
  await page.keyboard.press('t');
});

await check('photo mode, mute, recover and resume', async () => {
  await page.keyboard.press('p');
  assert.equal((await look(page)).screen, 'photo');
  await page.mouse.move(500, 300); await page.mouse.down(); await page.mouse.move(750, 280, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(300);
  await shot(page, '13-photo');
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#photo-save')]);
  assert.match(file.suggestedFilename(), /\.png$/);
  await page.keyboard.press('p');
  await page.keyboard.press('m');
  assert.match(await text(page, 'mute'), /off/i);
  await page.keyboard.press('m');
  await page.keyboard.press('r');
  assert.ok(Math.abs((await look(page)).roll) < 15);
  await page.keyboard.press('Escape');
  await page.click('#resume');
  assert.equal((await look(page)).screen, 'drive');
});

if (ci) console.log('skip  60 FPS: no GPU here');
else await check('runs at 60 FPS on every course', async () => {
  for (const [rig, course] of [['nomad', 'canyon'], ['dune', 'dunes'], ['atlas', 'proving']]) {
    await begin(page, rig, course);
    await bot(page, course === 'dunes' ? 15 : 3);
    await page.waitForTimeout(1200);
    const ms = await page.evaluate(() => new Promise((done) => { const t = []; const f = (n) => { t.push(n); if (t.length < 241) requestAnimationFrame(f); else done((t.at(-1) - t[0]) / 240); }; requestAnimationFrame(f); }));
    await stop(page);
    console.log(`      ${course} ${(1000 / ms).toFixed(1)} FPS`);
    assert.ok(1000 / ms > 57, `${course} ${1000 / ms} FPS`);
  }
});
await page.context().close();

await check('phone: touch pads drive, and nothing runs off the screen', async () => {
  const phone = await open({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await shot(phone, '14-phone-menu');
  await phone.tap('#start'); await ready(phone);
  const box = await phone.locator('#t-gas').boundingBox(), cdp = await phone.context().newCDPSession(phone);
  const from = (await look(phone)).s;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
  await until(phone, (s) => window.trail.snapshot().s > s + 2, from);
  await shot(phone, '15-phone-drive');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const off = await phone.evaluate(() => [...document.querySelectorAll('#hud section, #hud button, #hud nav')].filter((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed').map((e) => [e.id || e.textContent, e.getBoundingClientRect()]).filter(([, r]) => r.width > 0 && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)).map(([n]) => n));
  assert.deepEqual(off, []);
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.waitForTimeout(400);
  await shot(phone, '16-phone-portrait');
  await phone.context().close();
});

await check('no console, page or network problems', async () => assert.deepEqual(problems, []));

await browser.close();
await server?.close();
console.log(`\n${passed} passed, ${failed.length} failed on ${url}`);
process.exit(failed.length ? 1 : 0);
