/* Endless mode: builds a fresh yard for any wave number, a little harder each time. */
const makeWave = (() => {
  const COST = { a: 1, b: 2, c: 3, d: 3, e: 4, f: 4, g: 5, h: 4, B: 10 }, FROM = { a: 1, b: 1, c: 3, d: 4, e: 5, h: 6, f: 7, g: 8, B: 10 };
  const PIECES = ['###', '#/#/#', '##/#.', '#./##', '##/##', 'sss', 's/s/s', '~~/~~', '~~~', '#s#', '#/s/#', '.##/#..', '#..#/####', '~/~/~'];
  const any = a => a[Math.floor(Math.random() * a.length)], int = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  function draft(wave) {
    const g = Array.from({ length: 13 }, () => Array(22).fill('.')), even = Math.random() < .7;
    for (let i = int(5, 7); i--;) {
      const p = any(PIECES).split('/'), x = int(4, 17), y = int(0, even ? 5 : 11);
      p.forEach((line, r) => [...line].forEach((ch, c) => {
        if (ch === '.' || x + c > 18 || y + r > 12) return;
        g[y + r][x + c] = ch; if (even) g[12 - y - r][x + c] = ch;
      }));
    }
    g[6][1] = 'P'; for (const [r, c] of [[5, 1], [7, 1], [6, 2], [6, 0]]) g[r][c] = '.';
    let budget = 2 + wave * 1.35, left = 8; const pick = Object.keys(COST).filter(k => FROM[k] <= wave);
    if (wave % 10 === 0) { g[6][18] = 'B'; for (const r of [5, 6, 7]) for (const c of [17, 18, 19]) if (r !== 6 || c !== 18) g[r][c] = '.'; budget -= COST.B; left--; }
    while (budget >= 1 && left > 0) {
      const ok = pick.filter(k => k !== 'B' && COST[k] <= budget); if (!ok.length) break;
      const k = Math.random() < .5 ? ok[ok.length - 1 - int(0, Math.min(2, ok.length - 1))] : any(ok);
      for (let t = 0; t < 40; t++) { const c = int(13, 21), r = int(0, 12); if (g[r][c] === '.') { g[r][c] = k; budget -= COST[k]; left--; break; } if (t === 39) left--; }
    }
    return '\n' + g.map(l => l.join('')).join('\n') + '\n';
  }
  return wave => {
    for (;;) {
      const map = draft(wave), w = new World({ map });
      if (w.enemyTotal && w.tanks.every(t => w.flow[Math.floor(t.y / T) * w.cols + Math.floor(t.x / T)] >= 0)) return { name: `Wave ${wave}`, tip: wave === 1 ? 'A new yard every wave. How far can you get?' : wave % 10 === 0 ? 'A foreman has turned up.' : `${w.enemyTotal} tanks in this one.`, map };
    }
  };
})();
if (typeof module !== 'undefined') module.exports = makeWave;
