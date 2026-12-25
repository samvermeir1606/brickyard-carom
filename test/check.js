/* node test/check.js  — validates every level, then has a simple bot play each one. */
const LEVELS = require('../js/levels.js');
const { World, COLS, ROWS, T, FLOOR, dist } = require('../js/sim.js');
let bad = 0; const fail = m => { bad++; console.log('FAIL', m); };
const RUNS = +process.argv[2] || 12;
LEVELS.forEach((L, n) => {
  const rows = L.map.split('\n').slice(1, -1), tag = `${n + 1} ${L.name}`;
  if (rows.length > ROWS) fail(`${tag}: ${rows.length} rows`);
  rows.forEach((r, i) => { if (r.length > COLS) fail(`${tag}: row ${i} is ${r.length} wide`); if (/[^.#s~Pa-hB]/.test(r)) fail(`${tag}: bad character`); });
  if ((L.map.match(/P/g) || []).length !== 1) fail(`${tag}: needs one P`);
  const w0 = new World(L);
  for (const t of w0.tanks) if (w0.flow[Math.floor(t.y / T) * w0.cols + Math.floor(t.x / T)] < 0) fail(`${tag}: ${t.kind} unreachable`);
  let wins = 0, time = 0, shots = 0;
  for (let run = 0; run < RUNS; run++) {
    const w = new World(L), p = w.player; if (run % 2) w.flip();
    let think = 0;
    while (w.time < 150 && !p.dead && w.enemies().length) {
      if ((think -= 1 / 60) <= 0) {
        think = .1;
        const foes = w.enemies().sort((a, b) => dist(a, p) - dist(b, p)), near = foes[0];
        if (Math.random() < .06) p.wander = Math.random() * 6.28;
        const real = w.player; w.player = near; w.updateFlow(); w.player = real;
        w.steer(p, dist(near, p) > 200 ? .9 : -.6); w.flowAt = -1;
        for (const f of foes) { if (f.under) continue; f.dx = f.mx * f.k.speed; f.dy = f.my * f.k.speed;
          const a = w.findShot(p, f, 8); if (a !== null) { p.aim = p.turret = a; if (p.live < 3) w.fire(p); break; } }
        if (near.under && dist(near, p) < 90) w.lay(p);
      }
      w.step(1 / 60);
      for (const e of w.events) if (e.type === 'fire' && e.foe) shots++;
      w.events.length = 0;
      for (const t of w.tanks) if (!t.dead) {
        if (!Number.isFinite(t.x + t.y + t.turret)) { fail(`${tag}: NaN`); return; }
        if (w.cell(Math.floor(t.x / T), Math.floor(t.y / T)) !== FLOOR) { fail(`${tag}: ${t.kind} inside a wall`); return; }
        if (t.live < 0 || t.laid < 0) { fail(`${tag}: bad counts`); return; }
      }
    }
    if (!w.enemies().length) wins++; time += w.time;
  }
  // Enemies must open fire on a player parked somewhere in the yard (the bot can win before they shoot).
  let fired = false;
  for (let k = 0; k < 25 && !fired; k++) {
    const w = new World(L), open = [...w.flow.keys()].filter(c => w.flow[c] >= 0), c = open[Math.floor(Math.random() * open.length)];
    w.player.x = (c % w.cols + .5) * T; w.player.y = (Math.floor(c / w.cols) + .5) * T; w.updateFlow();
    while (w.time < 12 && !w.player.dead && !fired) { w.step(1 / 60); fired = w.events.some(e => e.type === 'fire' && e.foe); w.events.length = 0; }
  }
  if (!fired) fail(`${tag}: enemies never fire`);
  console.log(tag.padEnd(22), `foes ${w0.enemyTotal}  bot wins ${wins}/${RUNS}  avg ${(time / RUNS).toFixed(0)}s  enemy shots/run ${(shots / RUNS).toFixed(1)}`);
});
Object.assign(global, { World, T });
const makeWave = require('../js/endless.js'); let most = 0;
for (let n = 1; n <= 40; n++) for (let k = 0; k < 10; k++) {
  const L = makeWave(n), rows = L.map.split('\n').slice(1, -1), w = new World(L); most = Math.max(most, w.enemyTotal);
  if (rows.length !== ROWS || rows.some(r => r.length !== COLS)) fail(`wave ${n}: wrong size`);
  if ((L.map.match(/P/g) || []).length !== 1 || !w.enemyTotal) fail(`wave ${n}: bad contents`);
  if (n % 10 === 0 && !L.map.includes('B')) fail(`wave ${n}: no foreman`);
}
console.log(`Endless: 400 generated yards checked, up to ${most} enemies`);
console.log(bad ? `${bad} problem(s)` : 'All levels OK'); process.exit(bad ? 1 : 0);
