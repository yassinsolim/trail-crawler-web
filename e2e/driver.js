// Runs inside the page. Drives with real keyboard events from what the snapshot shows, like a player would.
(() => {
  const held = new Set();
  const key = (code, down) => {
    if (down === held.has(code)) return;
    if (down) held.add(code); else held.delete(code);
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true, cancelable: true }));
  };
  const bot = { on: false, speed: 2.5, seen: null, debt: 0, pedal: 0, held: 0 };
  window.bot = bot;
  bot.forget = () => { bot.seen = { samples: 0, mm: [0, 1, 2, 3].map(() => [Infinity, -Infinity]), axle: 0, pitch: [0, 0], roll: [0, 0], top: 0, tension: 0, airborne: 0, shown: new Set() }; };
  bot.stop = () => { bot.on = false; for (const k of [...held]) key(k, false); };
  bot.report = () => ({ ...bot.seen, shown: [...bot.seen.shown].length });
  bot.forget();

  const note = (s) => {
    const n = bot.seen;
    n.samples++;
    s.wheels.forEach((w, i) => { n.mm[i][0] = Math.min(n.mm[i][0], w.mm); n.mm[i][1] = Math.max(n.mm[i][1], w.mm); });
    n.axle = Math.max(n.axle, Math.abs(s.wheels[0].mm - s.wheels[1].mm), Math.abs(s.wheels[2].mm - s.wheels[3].mm));
    n.pitch = [Math.min(n.pitch[0], s.pitch), Math.max(n.pitch[1], s.pitch)];
    n.roll = [Math.min(n.roll[0], s.roll), Math.max(n.roll[1], s.roll)];
    n.top = Math.max(n.top, s.kmh);
    n.tension = Math.max(n.tension, s.winch.tension);
    if (s.wheels.every((w) => w.air > 0.05)) n.airborne++;
    // What the instruments on screen say, not just what the game knows.
    n.shown.add(['mm-FL', 'mm-FR', 'mm-RL', 'mm-RR', 'pitch', 'roll'].map((id) => document.getElementById(id).textContent).join(' '));
  };

  const tick = () => {
    requestAnimationFrame(tick);
    const s = window.trail?.snapshot();
    if (!s || s.screen !== 'drive' || s.busy) return;
    note(s);
    if (!bot.on) return;
    const [fx, , fz] = s.forward, flat = Math.hypot(fx, fz) || 1, dx = s.aim.x - s.pos[0], dz = s.aim.z - s.pos[2];
    const across = (dz * fx - dx * fz) / flat, ahead = (dx * fx + dz * fz) / flat, v = s.kmh / 3.6;
    const want = Math.max(-1, Math.min(1, (Math.atan((2 * across) / (dx * dx + dz * dz) * s.wheelbase) / s.lock) * (1 + (v / 13) ** 2) * (ahead < 0 ? 3 : 1.2)));
    // Keys are on or off, so steer and throttle by tapping.
    bot.debt = Math.max(-1.5, Math.min(1.5, bot.debt + want));
    const dir = bot.debt > 0.5 ? 1 : bot.debt < -0.5 ? -1 : 0;
    bot.debt -= dir;
    key('KeyD', dir > 0);
    key('KeyA', dir < 0);
    const error = bot.speed / (1 + Math.abs(want) * bot.speed * 0.06) - v;
    bot.held = Math.max(0, Math.min(1, bot.held + error * 0.012));
    bot.pedal = Math.min(1.5, bot.pedal + Math.max(0, Math.min(1, error * 0.45 + bot.held)));
    const gas = bot.pedal > 0.5;
    if (gas) bot.pedal -= 1;
    key('KeyW', gas);
    key('KeyS', error < -2);
  };
  requestAnimationFrame(tick);
})();
