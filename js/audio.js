/* All sound is synthesised here; there are no audio files. The tune is original to this game. */
const Sound = (() => {
  let ac, out, band, noise, timer = 0, beat = 0, nextAt = 0, on = true, heat = 0;
  try { on = localStorage.getItem('carom-sound') !== 'off'; } catch (e) {}
  function start() {
    if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { ac = new AC(); } catch (e) { return; }
    const squash = ac.createDynamicsCompressor(); squash.connect(ac.destination);
    out = ac.createGain(); out.gain.value = on ? .55 : 0; out.connect(squash);
    band = ac.createGain(); band.gain.value = .6; band.connect(out);
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  function tone(f0, f1, len, vol, type = 'triangle', at = ac.currentTime, to = out) {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type;
    o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(f1, at + len);
    g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(.001, at + len);
    o.connect(g).connect(to); o.start(at); o.stop(at + len + .02);
  }
  function hiss(freq, len, vol, at = ac.currentTime, type = 'lowpass', to = out) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; f.type = type; f.frequency.setValueAtTime(freq, at); f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * .2), at + len);
    g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(.001, at + len);
    s.connect(f).connect(g).connect(to); s.start(at, Math.random() * .5, len + .02);
  }
  const later = s => ac.currentTime + s;
  /* Each tank type has its own voice when it fires. */
  const GUNS = {
    player: () => { tone(340, 85, .14, .34); hiss(2200, .08, .26); },
    stump: () => { tone(190, 80, .16, .3); hiss(900, .09, .2); },
    skater: () => { tone(460, 170, .1, .26); hiss(2600, .05, .16); },
    lancer: () => { tone(1500, 170, .22, .16, 'sawtooth'); hiss(5000, .12, .22); },
    layer: () => { tone(280, 210, .07, .24, 'square'); tone(210, 120, .1, .2, 'square', later(.06)); },
    trio: () => [0, .045, .09].forEach((d, i) => tone(300 + i * 70, 110, .11, .22, 'triangle', later(d))),
    banker: () => { tone(620, 300, .2, .24, 'sine'); tone(1240, 900, .1, .08, 'sine'); hiss(1500, .05, .14); },
    warden: () => { tone(150, 55, .24, .4); hiss(600, .14, .26); },
    mole: () => { tone(120, 330, .09, .26, 'sawtooth'); hiss(1200, .1, .2, later(.05)); },
    foreman: () => { tone(105, 36, .36, .5); tone(210, 70, .2, .14, 'square'); hiss(700, .25, .4); },
  };
  const FX = {
    fire: k => (GUNS[k] || GUNS.stump)(),
    bounce: () => { tone(980, 700, .06, .13, 'sine'); hiss(3000, .03, .07); },
    clang: () => { tone(740, 700, .3, .13, 'square'); tone(1130, 1040, .24, .1); },
    fizzle: () => hiss(3500, .1, .12),
    lay: () => { tone(170, 130, .12, .25, 'sine'); tone(240, 200, .1, .12, 'sine', later(.09)); },
    boom: () => { hiss(1000, .8, .85); tone(120, 30, .55, .6, 'sine'); hiss(3500, .12, .4); },
    brick: () => [0, .05, .11, .16].forEach(d => hiss(1500 + Math.random() * 1500, .06, .16, later(d), 'bandpass')),
    dead: () => { hiss(1500, .5, .55); tone(230, 40, .42, .32, 'square'); [.22, .34, .43].forEach(d => tone(520 + Math.random() * 400, 380, .06, .09, 'square', later(d))); },
    hurt: () => { tone(200, 120, .14, .3, 'square'); tone(900, 700, .12, .1); },
    dig: () => hiss(700, .35, .3),
    charge: () => tone(320, 1250, .8, .07, 'sawtooth'),
    medal: () => [784, 988, 1319].forEach((f, i) => tone(f, f, .35, .12, 'sine', later(.5 + i * .13))),
    clear: () => [392, 494, 587, 784, 740, 784].forEach((f, i) => tone(f, f, i > 4 ? .5 : .2, .2, 'triangle', later(i * .11))),
    lose: () => [392, 370, 330, 247].forEach((f, i) => tone(f, f * .97, .35, .2, 'triangle', later(i * .2))),
  };

  /* "Yard work": eight swung bars in G. Eighth notes; numbers are semitones from G; _ rests. */
  const _ = null, ROOT = [0, -3, 5, 7, 0, 4, 5, 7], MINOR = [0, 1, 0, 0, 0, 1, 0, 0], WALK = [0, _, _, 0, 7, _, 0, 7];
  const TUNE = [
    [4, _, 7, 4, _, 2, 0, _], [_, 4, _, 2, -3, _, 0, _], [5, _, 9, 5, _, 4, 2, _], [_, 2, 6, _, 9, _, 7, 6],
    [7, _, 11, 7, _, 4, 2, _], [_, 4, 8, _, 11, _, 8, 4], [9, _, 7, 5, _, 9, 12, _], [11, 9, _, 6, 7, _, _, _]];
  const hz = (n, base) => base * Math.pow(2, n / 12);
  const mallet = (f, v, at) => { tone(f, f * .998, .32, v, 'sine', at, band); tone(f * 4, f * 4, .06, v * .4, 'sine', at, band); };
  function tick() {
    if (ac.currentTime - nextAt > 1) nextAt = ac.currentTime + .05;
    while (nextAt < ac.currentTime + .18) {
      const step = beat % 8, bar = Math.floor(beat / 8) % 8, lap = Math.floor(beat / 64), at = nextAt, root = ROOT[bar], third = MINOR[bar] ? 3 : 4;
      if (WALK[step] !== _) tone(hz(root + WALK[step] - (root + WALK[step] > 9 ? 12 : 0), 98), hz(root + WALK[step] - (root + WALK[step] > 9 ? 12 : 0), 97), .2, .3, 'triangle', at, band);
      if (step % 4 === 2) for (const n of [0, third, 7]) mallet(hz(root + n - (root > 4 ? 12 : 0), 392), .06, at);
      const n = TUNE[bar][step];
      if (n !== _ && (lap % 4 || bar > 3 || heat)) mallet(hz(n, lap % 2 ? 784 : 392), lap % 2 ? .13 : .17, at);
      if (heat >= 1) hiss(9000, .03, step % 2 ? .1 : .05, at, 'highpass', band);                         // shaker
      if (heat >= 2) { if (step % 4 === 0) tone(130, 45, .14, .45, 'sine', at, band); if (step % 4 === 2) hiss(2600, .11, .22, at, 'bandpass', band); }  // drums
      if (heat >= 3) tone(hz(root + [0, 7, 12, 12 + third][beat % 4] - (root > 4 ? 12 : 0), 392), hz(root, 392), .09, .05, 'square', at, band);  // hurry-up line
      const beatLen = heat >= 3 ? .43 : .48; nextAt += beatLen * (beat % 2 ? .42 : .58); beat++;
    }
  }
  return {
    start,
    play(n, arg) { if (ac && on && ac.state === 'running' && FX[n]) FX[n](arg); },
    /* h: 0 calm, 1 shaker, 2 drums, 3 last tank standing */
    music(go, h = 0) { heat = h; if (!ac) return; if (go && !timer) { nextAt = ac.currentTime + .05; beat -= beat % 8; timer = setInterval(tick, 50); } else if (!go && timer) { clearInterval(timer); timer = 0; } },
    toggle() { on = !on; if (out) out.gain.value = on ? .55 : 0; try { localStorage.setItem('carom-sound', on ? 'on' : 'off'); } catch (e) {} return on; },
    get on() { return on; },
  };
})();
