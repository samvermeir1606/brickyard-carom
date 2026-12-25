/* Level builder: paint a yard, test it, keep it in this browser, or swap it as a short code. */
const Builder = (() => {
  const TOOLS = [['.', 'Floor', '#f2cd9f'], ['#', 'Block', '#c65a38'], ['s', 'Bricks', '#f2b632'], ['~', 'Pool', '#1795a5'], ['P', 'You', '#12988d'],
    ['a', 'Stump'], ['b', 'Skater'], ['c', 'Lancer'], ['d', 'Layer'], ['e', 'Trio'], ['f', 'Banker'], ['g', 'Warden'], ['h', 'Mole'], ['B', 'Foreman']].map(([k, n, c]) => ({ k, n, c: c || LOOK[LETTER[k]][0] }));
  const START = '.'.repeat(COLS * 6) + '.P' + '.'.repeat(COLS - 2) + '.'.repeat(COLS * 6), MAX = 12;
  let cells = [...START], name = 'My yard', tool = '#', undo = [], cv, tall = false, cs = 20, host, note = '', painting = false, onPlay, onExit;
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const valid = s => typeof s === 'string' && s.length === COLS * ROWS && /^[.#s~Pa-hB]*$/.test(s) && s.split('P').length === 2;
  const saved = () => { const l = read('carom-yards', []); return Array.isArray(l) ? l.filter(y => y && valid(y.cells) && typeof y.name === 'string') : []; };
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  { const d = read('carom-draft'); if (d && valid(d.cells)) { cells = [...d.cells]; name = String(d.name || name).slice(0, 24); } }
  const keep = () => write('carom-draft', { name, cells: cells.join('') });
  const pack = s => 'BY1:' + s.replace(/(.)\1+/g, (m, c) => m.length + c);
  const unpack = s => { const m = /^\s*BY1:([\d.#s~Pa-hB]+)\s*$/.exec(s); if (!m) return null; let ok = true; const o = m[1].replace(/(\d+)(\D)/g, (_, n, c) => n > 286 ? (ok = false, '') : c.repeat(+n)); return ok && valid(o) ? o : null; };
  const level = () => ({ name: name || 'My yard', tip: 'Your own yard.', map: '\n' + cells.join('').match(new RegExp(`.{${COLS}}`, 'g')).join('\n') + '\n' });
  /* Why a yard can't be played, or '' if it can. Shells cross water and charges open bricks, so only blocks seal a tank in. */
  function problem() {
    const foes = cells.filter(c => LETTER[c]).length;
    if (!foes) return 'Add at least one enemy.'; if (foes > MAX) return `Use ${MAX} enemies or fewer.`;
    const seen = new Set([cells.indexOf('P')]);
    for (const i of seen) for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const c = i % COLS + dc, r = Math.floor(i / COLS) + dr; if (c >= 0 && r >= 0 && c < COLS && r < ROWS && cells[r * COLS + c] !== '#') seen.add(r * COLS + c); }
    return cells.some((c, i) => LETTER[c] && !seen.has(i)) ? 'An enemy is sealed in by solid blocks.' : '';
  }
  function draw() {
    if (!cv) return;
    tall = host.clientHeight > host.clientWidth; const cols = tall ? ROWS : COLS, rows = tall ? COLS : ROWS, box = cv.parentElement;
    cs = Math.max(12, Math.floor(Math.min(box.clientWidth / cols, box.clientHeight / rows))); const d = Math.min(devicePixelRatio || 1, 2);
    cv.style.width = cols * cs + 'px'; cv.style.height = rows * cs + 'px'; cv.width = cols * cs * d; cv.height = rows * cs * d;
    const x = cv.getContext('2d'); x.scale(d, d);
    cells.forEach((k, i) => {
      const c = tall ? Math.floor(i / COLS) : i % COLS, r = tall ? i % COLS : Math.floor(i / COLS), X = c * cs, Y = r * cs, t = TOOLS.find(o => o.k === k);
      x.fillStyle = (c + r) % 2 ? '#f2cd9f' : '#eec495'; x.fillRect(X, Y, cs, cs);
      if (k === '.') return;
      if (k === '#' || k === '~') { x.fillStyle = t.c; x.fillRect(X, Y, cs, cs); x.fillStyle = k === '#' ? '#e0805c' : '#0d5c69'; x.fillRect(X, Y, cs, Math.max(2, cs * .16)); }
      else if (k === 's') { x.fillStyle = t.c; for (const a of [0, 1]) for (const b of [0, 1]) x.fillRect(X + 1 + a * cs / 2, Y + 1 + b * cs / 2, cs / 2 - 2, cs / 2 - 2); }
      else { x.fillStyle = t.c; x.beginPath(); x.arc(X + cs / 2, Y + cs / 2, cs * (k === 'B' ? .5 : .4), 0, TAU); x.fill(); x.fillStyle = '#fff'; x.font = `800 ${Math.round(cs * .5)}px Grandstander, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t.n[0], X + cs / 2, Y + cs * .54); }
    });
  }
  function say(t) { note = t; const p = host.querySelector('#bnote'); if (p) p.textContent = t || `${cells.filter(c => LETTER[c]).length} of ${MAX} enemies`; }
  function paint(e) {
    const b = cv.getBoundingClientRect(), a = Math.floor((e.clientX - b.left) / cs), z = Math.floor((e.clientY - b.top) / cs), c = tall ? z : a, r = tall ? a : z;
    if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return; const i = r * COLS + c;
    if (cells[i] === tool || cells[i] === 'P') return;                 // your tank only moves when you place it elsewhere
    if (tool === 'P') cells[cells.indexOf('P')] = '.';
    cells[i] = tool; keep(); say(''); draw();
  }
  function change(next, n) { undo.push(cells.join('')); cells = [...next]; if (n) name = n; keep(); render(); }
  function render() {
    host.dataset.kind = 'build'; host.hidden = false;
    host.innerHTML = `<div class="build"><div class="row head"><input id="yard-name" maxlength="24" aria-label="Yard name" value="${esc(name)}"><button class="go" data-b="play">Test</button><button data-b="undo">Undo</button><button data-b="clear">Clear</button><button data-b="save">Save</button><button data-b="files">Saved and codes</button><button data-b="exit">Done</button></div>
      <div class="tools">${TOOLS.map(t => `<button data-tool="${t.k}" aria-pressed="${t.k === tool}"><i style="background:${t.c}"></i>${t.n}</button>`).join('')}</div><p id="bnote" aria-live="polite"></p><div class="board"><canvas aria-label="Yard plan"></canvas></div></div>`;
    cv = host.querySelector('canvas'); say(note); draw();
    host.querySelector('#yard-name').oninput = e => { name = e.target.value; keep(); };
    cv.onpointerdown = e => { e.preventDefault(); painting = true; undo.push(cells.join('')); if (undo.length > 60) undo.shift(); try { cv.setPointerCapture(e.pointerId); } catch (_) {} paint(e); };
    cv.onpointermove = e => { if (painting) paint(e); };
    cv.onpointerup = cv.onpointercancel = () => { painting = false; if (undo[undo.length - 1] === cells.join('')) undo.pop(); };
  }
  function files(msg = '') {
    cv = null; host.dataset.kind = 'box';
    host.innerHTML = `<div class="box"><h2>Saved yards</h2><p>Kept in this browser only. Copy a code to move one to another device or share it.</p><div class="yards">${saved().map((y, i) => `<div class="row"><b>${esc(y.name)}</b><button data-b="open" data-i="${i}">Open</button><button data-b="drop" data-i="${i}">Delete</button></div>`).join('') || '<p>Nothing saved yet.</p>'}</div>
      <label for="yard-code">Yard code</label><textarea id="yard-code" rows="3" spellcheck="false">${esc(pack(cells.join('')))}</textarea><p id="bnote" aria-live="polite">${esc(msg)}</p><div class="row"><button class="go" data-b="back">Back</button><button data-b="copy">Copy code</button><button data-b="load">Load this code</button></div></div>`;
  }
  const ACT = {
    play() { const p = problem(); if (p) return say(p); note = ''; cv = null; onPlay(level()); },
    undo() { if (undo.length) { cells = [...undo.pop()]; keep(); say(''); draw(); } else say('Nothing to undo.'); },
    clear() { change(START); say('Cleared. Undo brings it back.'); },
    save() { const l = saved(), n = name.trim() || 'My yard', i = l.findIndex(y => y.name === n), y = { name: n, cells: cells.join('') }; if (i >= 0) l[i] = y; else l.push(y); say(write('carom-yards', l) ? `Saved "${n}".` : 'This browser blocked saving. Copy the code instead.'); },
    files: () => files(), back: () => { note = ''; render(); }, exit() { cv = null; note = ''; onExit(); },
    open(b) { const y = saved()[b.dataset.i]; if (y) { note = ''; change(y.cells, y.name); } },
    drop(b) { if (b.textContent === 'Delete') { b.textContent = 'Really delete?'; return; } const l = saved(); l.splice(b.dataset.i, 1); write('carom-yards', l); files('Deleted.'); },
    copy() { const a = host.querySelector('#yard-code'), done = t => { host.querySelector('#bnote').textContent = t; }; Promise.resolve().then(() => navigator.clipboard.writeText(a.value)).then(() => done('Copied.'), () => { a.select(); done('Select the code and copy it.'); }); },
    load() { const s = unpack(host.querySelector('#yard-code').value); if (!s) { host.querySelector('#bnote').textContent = 'That code isn\'t a valid yard.'; return; } note = ''; change(s, 'Loaded yard'); },
  };
  return {
    open(el, play, exit) { host = el; onPlay = play; onExit = exit; render(); },
    click(b) { if (b.dataset.tool) { tool = b.dataset.tool; for (const t of host.querySelectorAll('[data-tool]')) t.setAttribute('aria-pressed', t === b); return true; } if (b.dataset.b) { ACT[b.dataset.b](b); return true; } return false; },
    redraw: draw, level, pack, unpack, problem,
  };
})();
