/* Brickyard Carom: input, screens and the game loop. */
{
  const $ = id => document.getElementById(id), stage = $('stage'), panel = $('panel'), knob = $('knob'), aimknob = $('aimknob');
  const LIVES = 3, STEP = 1 / 60;
  let world, level = 0, lives = LIVES, alive = null, best = 0, state = 'title', wait = 0, last = 0, acc = 0, kills = 0, bannerT = 0;
  try { best = clamp(parseInt(localStorage.getItem('carom-best')) || 0, 0, LEVELS.length - 1); } catch (e) {}
  const keys = new Set(), mouse = { x: 0, y: 0, seen: false };
  let move = null, aimT = null, touch = matchMedia('(pointer: coarse)').matches;

  /* mode: 'levels' (level = index), 'endless' (level = wave - 1) or 'custom' (a yard from the builder) */
  let mode = 'levels', yard = null, spent = { time: 0, shots: 0, hits: 0, lost: 0 }, medals = {}, bestWave = 0, freeze = 0;
  try { const m = JSON.parse(localStorage.getItem('carom-medals')); if (m && typeof m === 'object') medals = m; bestWave = parseInt(localStorage.getItem('carom-wave')) || 0; } catch (e) {}
  const store = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const now = () => mode === 'levels' ? LEVELS[level] : yard;
  const MEDALS = ['Quick', 'Sharp', 'Clean'], bitsOf = i => (medals[i] && medals[i][0]) | 0;
  /* Quick: seconds allowed for a yard, from how many enemies it holds. */
  const par = l => 14 + [...l.map].reduce((n, c) => n + (c === 'B' ? 16 : LETTER[c] ? 6 : 0), 0);

  /* ---------- screens ---------- */
  function show(kind, html) { panel.hidden = false; panel.dataset.kind = kind; panel.innerHTML = html; panel.scrollTop = 0; const b = panel.querySelector('.go'); if (b) b.focus({ preventScroll: true }); }
  const HOW = `<dl><dt>Drive</dt><dd>WASD or arrows · left thumb</dd><dt>Fire</dt><dd>Click · tap the spot, or drag your right thumb to aim and let go</dd><dt>Charge</dt><dd>Space or right click · Charge button</dd><dt>Pause</dt><dd>Esc or P</dd></dl>`;
  function title() {
    state = 'title'; $('bar').hidden = true; $('charge').hidden = true; $('banner').hidden = true; Sound.music(false);
    show('title', `<div class="menu"><h1>Brickyard Carom</h1><p>Bank your shells off the blocks and clear 20 yards of rival tanks.</p><div class="row"><button class="go" data-do="${best ? 'continue' : 'new'}">${best ? 'Continue at level ' + (best + 1) : 'Play'}</button><button data-do="levels">Levels</button><button data-do="endless">Endless${bestWave ? ` · best ${bestWave}` : ''}</button><button data-do="build">Builder</button><button data-do="how">Controls</button></div></div>`);
  }
  const box = h => show('box', `<div class="box">${h}</div>`);
  function levelGrid() {
    const n = LEVELS.reduce((a, _, i) => a + MEDALS.filter((_, k) => bitsOf(i) >> k & 1).length, 0);
    return `<div class="levels">${LEVELS.map((l, i) => { const got = MEDALS.filter((_, k) => bitsOf(i) >> k & 1); return `<button data-level="${i}" title="${l.name}" aria-label="Level ${i + 1}, ${l.name}${got.length ? ', medals: ' + got.join(', ') : ''}" ${i > best ? 'disabled' : ''}>${i + 1}<span>${MEDALS.map((_, k) => `<i class="m${k}${bitsOf(i) >> k & 1 ? ' on' : ''}"></i>`).join('')}</span></button>`; }).join('')}</div>
      <p class="key"><b>${n} of ${LEVELS.length * 3} medals.</b> <i class="m0 on"></i> Quick: beat the target time. <i class="m1 on"></i> Sharp: land half your shells. <i class="m2 on"></i> Clean: lose no tanks.</p>`;
  }
  const back = () => state === 'paused' ? 'resume' : 'title';
  let resumeTo = 'play';
  function pause() { if (state !== 'play' && state !== 'ready') return; resumeTo = state; state = 'paused'; release(); Sound.music(false); pauseBox(); }
  function pauseBox() { box(`<h2>Paused</h2>${HOW}<div class="row"><button class="go" data-do="resume">Resume</button>${mode === 'custom' ? '<button data-do="build">Back to builder</button>' : '<button data-do="levels">Levels</button>'}<button data-do="title">Quit to title</button></div>`); }
  function resume() { panel.hidden = true; state = resumeTo; last = 0; hud(); music(); }
  function play(m, l, custom) { mode = m; level = l; lives = m === 'custom' ? 1 : LIVES; kills = 0; yard = m === 'endless' ? makeWave(l + 1) : custom || null; fresh(); begin(); }
  function build() { state = 'build'; $('bar').hidden = true; $('charge').hidden = true; $('banner').hidden = true; Sound.music(false); Builder.open(panel, l => play('custom', 0, l), title); }

  panel.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; Sound.start();
    if (state === 'build' && Builder.click(b)) return;
    if (b.dataset.level) return play('levels', +b.dataset.level);
    ({ new: () => play('levels', 0), continue: () => play('levels', best), endless: () => play('endless', 0), build,
      levels: () => box(`<h2>Pick a level</h2>${levelGrid()}<div class="row"><button data-do="${back()}">Back</button></div>`),
      how: () => box(`<h2>Controls</h2>${HOW}<p>One hit wrecks you, and your own shells count. You carry ${PLAYER_SHELLS} shells and ${PLAYER_CHARGES} charges at a time.</p><div class="row"><button class="go" data-do="title">Got it</button></div>`),
      title, resume, retry: () => play(mode, level, yard) })[b.dataset.do]?.();
  });

  /* ---------- level flow ---------- */
  function fresh() { spent = { time: 0, shots: 0, hits: 0, lost: 0 }; }
  function begin(keep) {
    alive = keep || null; world = new World(now(), alive); Render.clear(); release();
    panel.hidden = true; $('bar').hidden = false; $('charge').hidden = !touch;
    state = 'ready'; wait = 1.9; last = 0; acc = 0; freeze = 0; fit(); hud(); music();
    banner(mode === 'levels' ? `Level ${level + 1}` : now().name, now().tip, 1.9);
    if (mode === 'levels' && level > best) { best = level; store('carom-best', best); }
  }
  function banner(h, p, t) { const b = $('banner'); b.children[0].textContent = h; b.children[1].textContent = p; b.hidden = false; bannerT = t; }
  function hud() {
    if (!world) return;
    const left = world.enemies();
    $('where').textContent = mode === 'levels' ? `${level + 1}. ${LEVELS[level].name}` : now().name;
    $('foes').innerHTML = world.tanks.filter(t => t.foe).map(t => `<b style="--c:${t.kind === 'foreman' ? '#ffc14d' : LOOK[t.kind][2]}" class="${t.dead ? 'out' : ''}"></b>`).join('');
    $('foes').setAttribute('aria-label', `${left.length} enemies left`);
    $('lives').innerHTML = `<b style="--c:#1fb8aa"></b> × ${lives}`;
    $('mute').textContent = Sound.on ? 'Mute' : 'Unmute';
  }
  /* The band joins in as the yard empties: shaker, then drums, then a faster last stand. */
  function music() { const all = world.enemyTotal, left = world.enemies().length; Sound.music(true, all > 1 && left <= 1 ? 3 : left <= all / 2 ? 2 : left < all || all > 4 ? 1 : 0); }
  function tally() { spent.time += world.time; spent.shots += Math.max(0, world.shots); spent.hits += world.hits; }
  function award() {
    const t = spent.time - 1.3, acc = spent.shots > 0 ? spent.hits / spent.shots : 1;     // 1.3 s is the pause after the last hit
    const got = (t <= par(now()) ? 1 : 0) | (acc >= .5 ? 2 : 0) | (spent.lost ? 0 : 4), old = medals[level] || [0, 1e9];
    medals[level] = [old[0] | got, Math.min(old[1], Math.round(t * 10) / 10)]; store('carom-medals', JSON.stringify(medals));
    const names = MEDALS.filter((_, k) => got >> k & 1); if (got & ~old[0]) Sound.play('medal');
    return `${Math.max(0, t).toFixed(1)} s (target ${par(now())}), ${Math.round(Math.min(1, acc) * 100)}% accuracy. ${names.length ? 'Medals: ' + names.join(', ') + '.' : 'No medals this time.'}`;
  }
  function cleared() {
    tally(); Sound.play('clear');
    if (mode === 'custom') { state = 'over'; Sound.music(false); return box(`<h2>Yard cleared</h2><p>${spent.time.toFixed(1)} s, ${kills} ${kills === 1 ? 'tank' : 'tanks'} wrecked.</p><div class="row"><button class="go" data-do="retry">Play again</button><button data-do="build">Back to builder</button><button data-do="title">Title</button></div>`); }
    let text = '';
    if (mode === 'levels') text = award(); else if (level + 1 > bestWave) { bestWave = level + 1; store('carom-wave', bestWave); }
    level++; fresh();
    if (mode === 'levels' && level >= LEVELS.length) { level--; state = 'over'; Sound.music(false); return box(`<h2>The yard is yours</h2><p>All 20 yards cleared, with ${kills} tanks wrecked this run. ${text}</p>${levelGrid()}<div class="row"><button class="go" data-do="endless">Try endless</button><button data-do="title">Back to title</button></div>`); }
    const bonus = level % 5 === 0; if (bonus) lives++;
    if (mode === 'endless') yard = makeWave(level + 1);
    state = 'won'; wait = mode === 'levels' ? 2.8 : 1.6; hud(); banner('Cleared', (text + (bonus ? ' Bonus tank earned.' : '')).trim() || `Wave ${level + 1} is next.`, wait);
  }
  function lost() {
    tally(); spent.lost++; lives--; hud();
    if (lives > 0) return begin(world.enemies().map(t => t.id));
    state = 'over'; Sound.music(false); Sound.play('lose');
    if (mode === 'custom') return box(`<h2>Wrecked</h2><p>Your yard won this round.</p><div class="row"><button class="go" data-do="retry">Try again</button><button data-do="build">Back to builder</button><button data-do="title">Title</button></div>`);
    if (mode === 'endless') return box(`<h2>Out of tanks</h2><p>You cleared ${level} ${level === 1 ? 'wave' : 'waves'} and wrecked ${kills} tanks. Your best is ${bestWave}.</p><div class="row"><button class="go" data-do="endless">Go again</button><button data-do="title">Title</button></div>`);
    box(`<h2>Out of tanks</h2><p>You reached level ${level + 1}, ${LEVELS[level].name}, and wrecked ${kills} this run.</p><div class="row"><button class="go" data-do="retry">Retry level ${level + 1}</button><button data-do="levels">Levels</button><button data-do="title">Title</button></div>`);
  }

  /* ---------- input ---------- */
  const DIRS = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
  addEventListener('keydown', e => {
    if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.code === 'Escape' || e.code === 'KeyP') { if (state === 'paused') resume(); else pause(); return; }
    if (e.code === 'KeyM' && !e.repeat) { Sound.toggle(); hud(); return; }
    if (state !== 'play' && state !== 'ready') return;
    if (DIRS[e.code]) { keys.add(e.code); e.preventDefault(); }
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) charge(); }
  });
  addEventListener('keyup', e => keys.delete(e.code));
  function release() { keys.clear(); move = aimT = null; knob.hidden = aimknob.hidden = true; }
  addEventListener('blur', () => { release(); if (state === 'play') pause(); });
  document.fonts?.ready.then(() => state === 'build' && Builder.redraw());
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  $('pause').onclick = () => { pause(); }; $('mute').onclick = e => { Sound.start(); Sound.toggle(); hud(); e.currentTarget.blur(); };
  function charge() { if (state === 'play') world.lay(world.player); }
  function shoot(a) { if (state !== 'play') return; const p = world.player; p.aim = p.turret = a; world.fire(p, a); }
  const angleTo = q => Math.atan2(q.y - world.player.y, q.x - world.player.x);
  const local = e => { const b = stage.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  function stick(el, s, on) { el.hidden = !on; if (!on) return; el.style.left = s.ox + 'px'; el.style.top = s.oy + 'px'; const d = Math.hypot(s.dx, s.dy), k = d > 40 ? 40 / d : 1; el.firstChild.style.transform = `translate(${s.dx * k}px,${s.dy * k}px)`; }

  $('charge').addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); charge(); });
  stage.addEventListener('contextmenu', e => e.preventDefault());
  stage.addEventListener('pointerdown', e => {
    if (!world) return; Sound.start(); e.preventDefault();
    if (e.pointerType === 'mouse') { setMouse(e); if (e.button === 0) shoot(angleTo(mouse)); else if (e.button === 2) charge(); return; }
    if (!touch) { touch = true; $('charge').hidden = false; }
    mouse.seen = false;
    const p = local(e), s = { id: e.pointerId, ox: p.x, oy: p.y, dx: 0, dy: 0, t: performance.now(), far: 0 };
    if (p.x < stage.clientWidth / 2 && !move) move = s; else if (!aimT) aimT = s;
    try { stage.setPointerCapture(e.pointerId); } catch (_) {}
  });
  function setMouse(e) { Object.assign(mouse, Render.toWorld(e.clientX, e.clientY)); mouse.seen = true; }
  stage.addEventListener('pointermove', e => {
    if (!world) return;
    if (e.pointerType === 'mouse') return setMouse(e);
    const s = move?.id === e.pointerId ? move : aimT?.id === e.pointerId ? aimT : null; if (!s) return;
    const p = local(e); s.dx = p.x - s.ox; s.dy = p.y - s.oy; s.far = Math.max(s.far, Math.hypot(s.dx, s.dy));
    if (s === move) {                      // the stick follows a thumb that slides past its rim
      const d = Math.hypot(s.dx, s.dy); if (d > 56) { const k = (d - 56) / d; s.ox += s.dx * k; s.oy += s.dy * k; s.dx -= s.dx * k; s.dy -= s.dy * k; }
    } else if (Math.hypot(s.dx, s.dy) > 14) world.player.aim = Math.atan2(s.dy, s.dx);
    stick(s === move ? knob : aimknob, s, s.far > 10);
  });
  function up(e, cancel) {
    const s = move?.id === e.pointerId ? move : aimT?.id === e.pointerId ? aimT : null; if (!s) return;
    if (!cancel && s.far < 12 && performance.now() - s.t < 300) shoot(angleTo(Render.toWorld(e.clientX, e.clientY)));
    else if (!cancel && s === aimT && Math.hypot(s.dx, s.dy) > 14) shoot(Math.atan2(s.dy, s.dx));
    if (s === move) { move = null; knob.hidden = true; } else { aimT = null; aimknob.hidden = true; }
  }
  stage.addEventListener('pointerup', e => up(e)); stage.addEventListener('pointercancel', e => up(e, true));

  function drivePlayer() {
    const p = world.player; let x = 0, y = 0;
    for (const k of keys) { x += DIRS[k][0]; y += DIRS[k][1]; }
    if (move && Math.hypot(move.dx, move.dy) > 10) { x = move.dx / 40; y = move.dy / 40; }
    const d = Math.hypot(x, y); if (d > 1) { x /= d; y /= d; }
    p.mx = x; p.my = y;
    if (mouse.seen) p.aim = angleTo(mouse);
  }

  /* ---------- loop ---------- */
  const prints = new WeakMap();
  function buzz(ms) { if (touch) try { navigator.vibrate?.(ms); } catch (e) {} }
  function events() {
    const heard = new Set();
    for (const e of world.events) {
      Render.react(e, world);
      const id = e.type + (e.kind || ''); if (!heard.has(id)) { heard.add(id); Sound.play(e.type, e.kind); }
      if (e.type === 'fire' && !e.foe) buzz(12);
      if (e.type === 'boom') { freeze = Math.max(freeze, .05); buzz(45); }
      if (e.type === 'dead') { if (e.tank.foe) kills++; freeze = Math.max(freeze, e.tank.foe ? .07 : .16); buzz(e.tank.foe ? 30 : [90, 40, 120]); hud(); music(); }
    }
    world.events.length = 0;
    for (const t of world.tanks) if (!t.dead && t.step - (prints.get(t) || 0) > 7) { prints.set(t, t.step); Render.print(t); }
  }
  function frame(now) {
    requestAnimationFrame(frame);
    if (state === 'title') return Render.poster(now / 1000);
    if (!world || state === 'paused' || state === 'build') return;
    const dt = last ? Math.min(.05, (now - last) / 1000) : 0; last = now;
    if (bannerT > 0 && (bannerT -= dt) <= 0) $('banner').hidden = true;
    if (state === 'ready') { if (mouse.seen) world.player.turret = angleTo(mouse); if ((wait -= dt) <= 0) state = 'play'; }
    else if (state === 'play' || state === 'ending') {
      if (freeze > 0) freeze -= dt; else acc += dt;          // a hit holds the world still for a moment
      while (acc >= STEP) { acc -= STEP; drivePlayer(); world.step(STEP); }
      events();
      if (state === 'play' && (world.player.dead || !world.enemies().length)) { state = 'ending'; wait = 1.3; }
      else if (state === 'ending' && (wait -= dt) <= 0) { if (!world.enemies().length) cleared(); else lost(); }
    } else if (state === 'won' && (wait -= dt) <= 0) begin();
    const p = world.player, aiming = aimT && Math.hypot(aimT.dx, aimT.dy) > 14;
    Render.draw(world, freeze > 0 ? dt * .15 : dt, aiming ? { touch: true, a: p.aim } : mouse.seen ? { a: angleTo(mouse), x: mouse.x, y: mouse.y } : null);
  }
  function fit() {
    if (state === 'build') return Builder.redraw();
    if (!world || state === 'title' || !stage.clientWidth) return;
    if ((stage.clientHeight > stage.clientWidth) !== world.flipped) { world.flip(); release(); }
    Render.size(world, stage.clientWidth, stage.clientHeight);
    if (state === 'paused') Render.draw(world, 0, null);
  }
  new ResizeObserver(fit).observe(document.body);

  /* Keep a game going if the page reloads for a new version. */
  function boot(saved) {
    const s = saved || {}, okMap = s.yard && typeof s.yard.map === 'string' && s.yard.map.split('P').length === 2, m = s.mode || 'levels';
    if (s.build) build();
    else if (Number.isInteger(s.level) && s.level >= 0 && s.lives > 0 && (m === 'levels' ? s.level < LEVELS.length : okMap)) {
      mode = m; level = s.level; lives = s.lives; kills = s.kills | 0; yard = m === 'levels' ? null : s.yard; if (s.spent) spent = s.spent;
      begin(Array.isArray(s.alive) ? s.alive : null); pause();
    } else title();
    requestAnimationFrame(frame);
  }
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => state === 'build' ? { build: true } : ['title', 'over'].includes(state) || !world ? {} : { mode, level, lives, kills, yard, spent, alive: state === 'won' ? null : world.enemies().map(t => t.id) });
  if (hot?.ready) hot.ready(boot); else boot(hot?.data);
}
