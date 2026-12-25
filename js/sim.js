/* Brickyard Carom simulation: no drawing, no DOM, so it also runs in Node for tests. */
const T = 40, COLS = 22, ROWS = 13;
const FLOOR = 0, ICE = 1, BRICK = 2, WATER = 3;
const TAU = Math.PI * 2;
const PLAYER_SHELLS = 5, PLAYER_CHARGES = 2, BLAST = 64;

/* speed px/s · shell px/s · bounces · max live shells · gap seconds between shots
   turn: turret rad/s · near: distance it likes to keep · err: aim error in radians */
const KINDS = {
  player: { speed: 108, shell: 215, bounces: 1, max: PLAYER_SHELLS, gap: .16, turn: 16 },
  stump:  { speed: 0,   shell: 165, bounces: 1, max: 1, gap: 2.4, turn: 1.3, err: .07, near: 0, pts: 100 },
  skater: { speed: 62,  shell: 175, bounces: 1, max: 1, gap: 2.0, turn: 2.0, err: .06, near: 190, pts: 200 },
  lancer: { speed: 48,  shell: 460, bounces: 0, max: 1, gap: 2.8, turn: 1.7, err: .01, near: 300, pts: 300, charge: .85 },
  layer:  { speed: 98,  shell: 175, bounces: 1, max: 1, gap: 3.2, turn: 2.0, err: .09, near: 130, pts: 300, charges: 3 },
  trio:   { speed: 46,  shell: 180, bounces: 1, max: 3, gap: 2.9, turn: 1.8, err: .04, near: 210, pts: 400, fan: 3 },
  banker: { speed: 0,   shell: 270, bounces: 2, max: 2, gap: 2.1, turn: 2.2, err: .01, near: 0, pts: 400, tries: 14 },
  warden: { speed: 52,  shell: 185, bounces: 1, max: 1, gap: 2.4, turn: 1.6, err: .05, near: 120, pts: 500, shield: 1 },
  mole:   { speed: 84,  shell: 200, bounces: 1, max: 2, gap: .7,  turn: 4.0, err: .06, near: 150, pts: 500, burrow: 1 },
  foreman: { speed: 44, shell: 185, bounces: 1, max: 10, gap: 2.6, turn: 1.4, err: .04, near: 170, pts: 2000, fan: 5, charges: 2, hp: 6, r: 24 },
};
const LETTER = { a: 'stump', b: 'skater', c: 'lancer', d: 'layer', e: 'trio', f: 'banker', g: 'warden', h: 'mole', B: 'foreman' };

const wrap = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const turnTo = (a, b, m) => a + clamp(wrap(b - a), -m, m);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

class World {
  /* alive: optional list of enemy indexes still standing, for a retry */
  constructor(level, alive) {
    this.cols = COLS; this.rows = ROWS; this.time = 0; this.flipped = false;
    this.tanks = []; this.shells = []; this.charges = []; this.events = []; this.shots = this.hits = 0;
    this.grid = new Uint8Array(COLS * ROWS);
    const lines = level.map.split('\n').slice(1);
    let id = 0;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const ch = (lines[r] || '')[c] || '.';
      this.grid[r * COLS + c] = ch === '#' ? ICE : ch === 's' ? BRICK : ch === '~' ? WATER : FLOOR;
      const x = (c + .5) * T, y = (r + .5) * T;
      if (ch === 'P') this.player = this.spawn('player', x, y, -1);
      else if (LETTER[ch]) { if (!alive || alive.includes(id)) this.spawn(LETTER[ch], x, y, id); id++; }
    }
    this.enemyTotal = id;
    this.flowAt = -1;
    this.updateFlow();
  }
  spawn(kind, x, y, id) {
    const k = KINDS[kind], face = kind === 'player' ? 0 : Math.PI;
    const t = { kind, k, id, x, y, r: k.r || 14, hp: k.hp || 1, body: face, turret: face, aim: face, shield: face,
      cool: 1 + Math.random() * k.gap, think: Math.random() * .2, dx: 0, dy: 0, mx: 0, my: 0, wander: Math.random() * TAU,
      wanderT: 0, layT: 2 + Math.random() * 3, live: 0, laid: 0, dead: false, under: false, digT: 1 + Math.random() * 2,
      charging: 0, lock: 0, flash: 0, recoil: 0, step: 0, foe: kind !== 'player' };
    if (!t.foe) t.cool = 0;
    this.tanks.push(t); return t;
  }
  get w() { return this.cols * T; }
  get h() { return this.rows * T; }
  cell(c, r) { return c < 0 || r < 0 || c >= this.cols || r >= this.rows ? ICE : this.grid[r * this.cols + c]; }
  stopsShell(x, y) { const v = this.cell(Math.floor(x / T), Math.floor(y / T)); return v === ICE || v === BRICK; }
  enemies() { return this.tanks.filter(t => t.foe && !t.dead); }

  /* Mirror the whole arena across its diagonal: portrait phones play it tall. */
  flip() {
    const g = new Uint8Array(this.grid.length);
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) g[c * this.rows + r] = this.grid[r * this.cols + c];
    this.grid = g; [this.cols, this.rows] = [this.rows, this.cols];
    const sw = (o, a, b) => { const v = o[a]; o[a] = o[b]; o[b] = v; };
    for (const t of this.tanks) {
      sw(t, 'x', 'y'); sw(t, 'dx', 'dy'); sw(t, 'mx', 'my');
      for (const k of ['body', 'turret', 'aim', 'shield', 'wander']) t[k] = wrap(Math.PI / 2 - t[k]);
    }
    for (const s of this.shells) { sw(s, 'x', 'y'); sw(s, 'vx', 'vy'); }
    for (const m of this.charges) sw(m, 'x', 'y');
    this.flipped = !this.flipped; this.flowAt = -1; this.updateFlow();
  }

  step(dt) {
    this.time += dt;
    if (this.time - this.flowAt > .35) this.updateFlow();
    for (const t of this.tanks) {
      if (t.dead) continue;
      t.cool -= dt; t.flash = Math.max(0, t.flash - dt); t.recoil = Math.max(0, t.recoil - dt * 6);
      if (t.foe) this.brain(t, dt);
      else t.turret = turnTo(t.turret, t.aim, t.k.turn * dt);
      this.drive(t, dt);
    }
    this.separate();
    this.stepShells(dt);
    this.stepCharges(dt);
    this.shells = this.shells.filter(s => !s.gone);
    this.charges = this.charges.filter(m => !m.gone);
  }

  drive(t, dt) {
    const want = Math.hypot(t.mx, t.my);
    if (want < .15 || !t.k.speed) return;
    const a = Math.atan2(t.my, t.mx);
    let d = wrap(a - t.body), back = 1;
    if (Math.abs(d) > Math.PI / 2) { d = wrap(d + Math.PI); back = -1; }
    t.body = wrap(t.body + clamp(d, -9 * dt, 9 * dt));
    const v = t.k.speed * Math.min(1, want) * clamp(1.25 - Math.abs(d), 0, 1) * back * dt;
    const ox = t.x, oy = t.y;
    t.x += Math.cos(t.body) * v; t.y += Math.sin(t.body) * v;
    this.unstick(t);
    t.step += Math.hypot(t.x - ox, t.y - oy);
  }
  unstick(t) {
    for (let pass = 0; pass < 2; pass++) {
      const c0 = Math.floor((t.x - t.r) / T), c1 = Math.floor((t.x + t.r) / T);
      const r0 = Math.floor((t.y - t.r) / T), r1 = Math.floor((t.y + t.r) / T);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        if (c < 0 || r < 0 || c >= this.cols || r >= this.rows || this.cell(c, r) === FLOOR) continue;
        const nx = clamp(t.x, c * T, c * T + T), ny = clamp(t.y, r * T, r * T + T);
        const dx = t.x - nx, dy = t.y - ny, d = Math.hypot(dx, dy);
        if (d > 0 && d < t.r) { t.x = nx + dx / d * t.r; t.y = ny + dy / d * t.r; }
      }
      t.x = clamp(t.x, t.r, this.w - t.r); t.y = clamp(t.y, t.r, this.h - t.r);
    }
  }
  separate() {
    const a = this.tanks;
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
      const p = a[i], q = a[j];
      if (p.dead || q.dead) continue;
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || .01, o = p.r + q.r - d;
      if (o <= 0) continue;
      const pm = p.k.speed ? 1 : 0, qm = q.k.speed ? 1 : 0, sum = pm + qm || 1;
      p.x -= dx / d * o * pm / sum; p.y -= dy / d * o * pm / sum;
      q.x += dx / d * o * qm / sum; q.y += dy / d * o * qm / sum;
      this.unstick(p); this.unstick(q);
    }
  }

  fire(t, a = t.turret) {
    if (t.dead || t.under || t.cool > 0 || t.live >= t.k.max) return false;
    const n = t.k.fan || 1; let any = false;
    for (let i = 0; i < n; i++) {
      const b = a + (i - (n - 1) / 2) * .24, len = t.r + 8;
      const x = t.x + Math.cos(b) * len, y = t.y + Math.sin(b) * len;
      if (t.live >= t.k.max || this.stopsShell(x, y) || this.stopsShell((x + t.x) / 2, (y + t.y) / 2)) continue;
      this.shells.push({ x, y, vx: Math.cos(b) * t.k.shell, vy: Math.sin(b) * t.k.shell, left: t.k.bounces, owner: t, age: 0, loose: false, fast: t.k.shell > 400 });
      t.live++; any = true;
      if (!t.foe) this.shots++;
      this.events.push({ type: 'fire', kind: t.kind, x, y, a: b, foe: t.foe });
    }
    if (any) { t.cool = t.k.gap; t.recoil = 1; }
    return any;
  }
  lay(t) {
    const max = t.foe ? t.k.charges || 0 : PLAYER_CHARGES;
    if (t.dead || t.laid >= max || this.charges.some(m => dist(m, t) < 20)) return false;
    t.laid++;
    this.charges.push({ x: t.x, y: t.y, fuse: 8, age: 0, owner: t });
    this.events.push({ type: 'lay', x: t.x, y: t.y });
    return true;
  }
  stepShells(dt) {
    for (const s of this.shells) {
      if (s.gone) continue;
      s.age += dt;
      const n = Math.ceil(Math.hypot(s.vx, s.vy) * dt / 3), h = dt / n;
      for (let i = 0; i < n && !s.gone; i++) {
        let hit = false;
        const nx = s.x + s.vx * h;
        if (this.stopsShell(nx, s.y)) { s.vx = -s.vx; hit = true; } else s.x = nx;
        const ny = s.y + s.vy * h;
        if (this.stopsShell(s.x, ny)) { s.vy = -s.vy; hit = true; } else s.y = ny;
        if (hit) this.bounce(s);
        if (!s.gone) this.shellHits(s);
      }
    }
    const a = this.shells;
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++)
      if (!a[i].gone && !a[j].gone && dist(a[i], a[j]) < 9 && (a[i].owner !== a[j].owner || a[i].age > .15)) {
        if (a[i].owner.foe !== a[j].owner.foe) this.shots--;   // shooting down a shell doesn't cost accuracy
        this.drop(a[i]); this.drop(a[j]);
      }
  }
  bounce(s) {
    s.loose = true;
    if (s.left-- <= 0) return this.drop(s);
    this.events.push({ type: 'bounce', x: s.x, y: s.y });
  }
  drop(s) { s.gone = true; s.owner.live--; this.events.push({ type: 'fizzle', x: s.x, y: s.y }); }
  shellHits(s) {
    for (const t of this.tanks) {
      if (t.dead || t.under || (t === s.owner && !s.loose)) continue;
      const dx = s.x - t.x, dy = s.y - t.y, d = Math.hypot(dx, dy);
      if (t.k.shield && d < t.r + 11 && d > 1 && Math.abs(wrap(Math.atan2(dy, dx) - t.shield)) < 1.05) {
        const nx = dx / d, ny = dy / d, dot = s.vx * nx + s.vy * ny;
        if (dot < 0) {
          s.vx -= 2 * dot * nx; s.vy -= 2 * dot * ny;
          this.events.push({ type: 'clang', x: s.x, y: s.y }); this.bounce(s);
          return;
        }
      } else if (d < t.r + 3) { if (t.foe && !s.owner.foe) this.hits++; this.drop(s); this.hurt(t, 1); return; }
    }
    for (const m of this.charges) if (!m.gone && Math.hypot(m.x - s.x, m.y - s.y) < 13) { this.drop(s); this.explode(m); return; }
  }
  hurt(t, n) {
    if (t.dead) return;
    t.hp -= n; t.flash = .18;
    if (t.hp > 0) { this.events.push({ type: 'hurt', x: t.x, y: t.y }); return; }
    t.dead = true;
    this.events.push({ type: 'dead', x: t.x, y: t.y, tank: t });
  }
  stepCharges(dt) {
    for (const m of this.charges) {
      if (m.gone) continue;
      m.age += dt; m.fuse -= dt;
      if (m.age > 1 && m.fuse > .5 && this.tanks.some(t => !t.dead && t.foe !== m.owner.foe && dist(t, m) < 46)) m.fuse = .5;
      if (m.fuse <= 0) this.explode(m);
    }
  }
  explode(m) {
    if (m.gone) return;
    m.gone = true; m.owner.laid--;
    this.events.push({ type: 'boom', x: m.x, y: m.y });
    for (const t of this.tanks) if (!t.dead && dist(t, m) < BLAST + t.r * .4) this.hurt(t, 3);
    for (const s of this.shells) if (!s.gone && dist(s, m) < BLAST) this.drop(s);
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      if (this.cell(c, r) !== BRICK) continue;
      if (Math.hypot(clamp(m.x, c * T, c * T + T) - m.x, clamp(m.y, r * T, r * T + T) - m.y) < BLAST - 8) {
        this.grid[r * this.cols + c] = FLOOR;
        this.events.push({ type: 'brick', x: (c + .5) * T, y: (r + .5) * T, c, r });
      }
    }
    for (const o of this.charges) if (!o.gone && dist(o, m) < BLAST) this.explode(o);
  }

  /* Follow a would-be shell. Returns its path and the first crawler it meets. */
  trace(t, a, bounces, pad = 0) {
    let x = t.x + Math.cos(a) * (t.r + 8), y = t.y + Math.sin(a) * (t.r + 8), vx = Math.cos(a) * 5, vy = Math.sin(a) * 5, left = bounces;
    const pts = [[x, y]];
    if (this.stopsShell(x, y)) return { pts, hit: null };
    for (let i = 0; i < 330; i++) {
      let b = false;
      if (this.stopsShell(x + vx, y)) { vx = -vx; b = true; } else x += vx;
      if (this.stopsShell(x, y + vy)) { vy = -vy; b = true; } else y += vy;
      if (b) { pts.push([x, y]); if (left-- <= 0) return { pts, hit: null }; }
      for (const o of this.tanks) {
        if (o.dead || o.under || (o === t && left === bounces)) continue;
        if (Math.hypot(o.x - x, o.y - y) < o.r + (o.foe === t.foe ? 6 : pad)) { pts.push([x, y]); return { pts, hit: o }; }
      }
    }
    pts.push([x, y]); return { pts, hit: null };
  }

  /* Distance-to-player field, so enemies can find their way round walls. */
  updateFlow() {
    this.flowAt = this.time;
    const f = this.flow = new Int16Array(this.cols * this.rows).fill(-1);
    const c = Math.floor(this.player.x / T), r = Math.floor(this.player.y / T), q = [r * this.cols + c];
    f[q[0]] = 0;
    for (let i = 0; i < q.length; i++) {
      const p = q[i], pc = p % this.cols, pr = (p - pc) / this.cols;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (this.cell(pc + dc, pr + dr) !== FLOOR) continue;
        const n = (pr + dr) * this.cols + pc + dc;
        if (f[n] < 0) { f[n] = f[p] + 1; q.push(n); }
      }
    }
  }
  flowDir(t) {
    const c = Math.floor(t.x / T), r = Math.floor(t.y / T); let best = null, bv = 1e9;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (this.cell(c + dc, r + dr) !== FLOOR) continue;
      const v = this.flow[(r + dr) * this.cols + c + dc];
      if (v >= 0 && v < bv) { bv = v; best = Math.atan2((r + dr + .5) * T - t.y, (c + dc + .5) * T - t.x); }
    }
    return best;
  }
  clearRun(t, a, max) {
    const cx = Math.cos(a), cy = Math.sin(a), s = t.r - 2;
    for (let d = 8; d <= max; d += 8) for (const o of [-s, 0, s]) {
      const x = t.x + cx * (d + (o ? 4 : t.r)) - cy * o, y = t.y + cy * (d + (o ? 4 : t.r)) + cx * o;
      if (this.cell(Math.floor(x / T), Math.floor(y / T)) !== FLOOR) return d - 8;
    }
    return max;
  }
  /* Score 16 headings: go where wanted, not into walls, charges or incoming shells. */
  steer(t, pull) {
    const flow = this.flowDir(t); let best = -1e9, ba = null;
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * TAU, run = this.clearRun(t, a, 72);
      let s = run / 72 * .9 - (run < 16 ? 4 : 0) + Math.cos(a - t.wander) * .6;
      if (flow !== null) s += Math.cos(a - flow) * pull;
      s += Math.cos(a - Math.atan2(t.my, t.mx)) * .35;
      for (const m of this.charges) {
        const d = dist(m, t);
        if (d < 105) s -= Math.cos(Math.atan2(m.y - t.y, m.x - t.x) - a) * 3 * (1.3 - d / 105);
      }
      if (!t.under) for (const b of this.shells) {
        if (b.owner === t && !b.loose) continue;
        const v = Math.hypot(b.vx, b.vy), ux = b.vx / v, uy = b.vy / v, rx = t.x - b.x, ry = t.y - b.y;
        const along = rx * ux + ry * uy, side = -rx * uy + ry * ux;
        if (along > 0 && along < 190 && Math.abs(side) < t.r + 14) s += (-uy * Math.cos(a) + ux * Math.sin(a)) * (side >= 0 ? 1 : -1) * 2.6;
      }
      if (s > best) { best = s; ba = a; }
    }
    t.mx = Math.cos(ba); t.my = Math.sin(ba);
  }
  /* Best firing angle at the target: straight if open, otherwise try a few banks. */
  findShot(t, p, tries) {
    const d = dist(t, p), lead = Math.min(1, d / t.k.shell) * .55;
    const a = Math.atan2(p.y + p.dy * lead - t.y, p.x + p.dx * lead - t.x);
    if (this.trace(t, a, 0, 12).hit === p) return a;
    if (t.k.bounces) for (let i = 0; i < tries; i++) {
      const b = Math.random() * TAU;
      if (this.trace(t, b, t.k.bounces).hit === p) return b;
    }
    return null;
  }
  brain(t, dt) {
    const p = this.player, k = t.k, d = dist(t, p);
    p.dx = p.mx * p.k.speed; p.dy = p.my * p.k.speed;
    if (k.shield) t.shield = turnTo(t.shield, Math.atan2(p.y - t.y, p.x - t.x), 1.5 * dt);
    if (k.burrow) {
      t.digT -= dt;
      if (t.digT <= 0 && !p.dead) {
        if (!t.under) { t.under = true; t.digT = 2.6 + Math.random() * 2; this.events.push({ type: 'dig', x: t.x, y: t.y }); }
        else if (d > 95) { t.under = false; t.digT = 2.8; t.cool = .8; this.events.push({ type: 'dig', x: t.x, y: t.y }); }
      }
    }
    if ((t.wanderT -= dt) <= 0) { t.wanderT = 1 + Math.random() * 2; t.wander = Math.random() * TAU; }
    if ((t.think -= dt) <= 0) {
      t.think = .13;
      if (k.speed) {
        if (t.charging || (k.burrow && !t.under)) t.mx = t.my = 0;
        else this.steer(t, d > k.near ? 1.1 : -.5);
      }
      t.lock -= .13;
      const shot = p.dead ? null : this.findShot(t, p, k.tries || 2);
      if (shot !== null) { t.aim = shot + (Math.random() - .5) * 2 * k.err; t.lock = .8; }
      else if (t.lock <= 0) t.aim = Math.atan2(p.y - t.y, p.x - t.x) + Math.sin(this.time * .9 + t.id) * .5;
      if (t.lock > 0 && !t.charging && t.cool <= 0 && !p.dead && Math.abs(wrap(t.aim - t.turret)) < .07 && this.trace(t, t.turret, k.bounces, 10).hit === p) {
        if (k.charge) { t.charging = k.charge; this.events.push({ type: 'charge', x: t.x, y: t.y }); }
        else this.fire(t);
      }
    }
    if (t.charging) { if ((t.charging -= dt) <= 0) { t.charging = 0; this.fire(t); } }
    else t.turret = turnTo(t.turret, t.aim, k.turn * dt);
    if (k.charges && (t.layT -= dt) <= 0) {
      t.layT = 2.5 + Math.random() * 3;
      if (!p.dead && !this.enemies().some(o => o !== t && dist(o, t) < 80)) this.lay(t);
    }
  }
}
if (typeof module !== 'undefined') module.exports = { World, KINDS, T, COLS, ROWS, FLOOR, ICE, BRICK, WATER, dist, wrap };
