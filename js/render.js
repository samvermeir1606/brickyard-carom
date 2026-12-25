/* Brickyard Carom drawing, in three.js. Sim x,y become 3D x,z; y is up. One sim px = one unit. */
const LOOK = {   // main, dark, light
  player: ['#12988d', '#0a5a58', '#fff3d9'], stump: ['#8d7aa6', '#564767', '#ddd0ee'], skater: ['#cf3f2a', '#7f2015', '#ffc9b8'],
  lancer: ['#c42f7e', '#7a164b', '#ffc6e2'], layer: ['#7f8c2b', '#4b5415', '#e9f0a8'], trio: ['#6440ad', '#3b2270', '#d9c9fb'],
  banker: ['#2f7446', '#184628', '#c3ecc9'], warden: ['#31509f', '#1a2d62', '#c9d6ff'], mole: ['#6b4633', '#3d251a', '#e2b797'],
  foreman: ['#35323d', '#1b1920', '#ffc14d'],
};
if (!window.THREE) document.getElementById('panel').textContent = 'The 3D library did not load. Check your connection and reload.';
const Render = (() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)'), cv = document.getElementById('game');
  const gl = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFSoftShadowMap;
  const HOVER = 14, TALL = 31, V = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), Z = new THREE.Vector3(), C = new THREE.Color();
  const rnd = n => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
  const mat = (color, o) => new THREE.MeshLambertMaterial({ color, ...o });
  const place = (x, y, z, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0) => M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, 0)), Z.set(sx, sy, sz));

  /* Box with softened edges, standing on y = 0. */
  function block(w, h, d, b = 2.5) {
    const s = new THREE.Shape(), x = w / 2 - b, y = d / 2 - b, r = Math.min(b, x, y);
    s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y);
    s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
    const g = new THREE.ExtrudeGeometry(s, { depth: h - b * 2, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 3 });
    return g.rotateX(-Math.PI / 2).translate(0, b, 0);
  }
  const GEO = {
    slab: block(T - 1, 40, T - 1, 1.4), solid: block(T - .6, TALL, T - .6, 3), loose: block(T / 2 - 1.5, 13.5, T / 2 - 1.5, 2), edge: block(T - 1, 50, 18, 3), cube: new THREE.BoxGeometry(1, 1, 1),
    ball: new THREE.SphereGeometry(1, 18, 12), dome: new THREE.SphereGeometry(1, 20, 10, 0, TAU, 0, Math.PI / 2), tube: new THREE.CylinderGeometry(1, 1, 1, 18), cone: new THREE.ConeGeometry(1, 1, 14),
    hull: block(27, 10, 19, 2.5), deck: block(17, 5, 15, 2), track: block(31, 11, 7, 3), base: block(30, 9, 30, 4), dot: new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2),
  };
  const CLAY = ['#c65a38', '#b94f30', '#d0663f', '#bf5535'], SAND = ['#f2cd9f', '#eec495', '#f5d4a9', '#ebbf8e'], BRICK_TONES = ['#f2b632', '#e7a526', '#f7c44c'];
  const white = mat('#fff'), stone = mat('#fff'), water = new THREE.MeshPhongMaterial({ color: '#1795a5', specular: '#bff6f5', shininess: 70, transparent: true, opacity: .86 });

  function many(geo, material, list, shadow = true) {       // list: [matrix, colour]
    const m = new THREE.InstancedMesh(geo, material, Math.max(1, list.length)); m.count = list.length; m.frustumCulled = false; m.setColorAt(0, C.set('#fff'));
    list.forEach(([a, c], i) => { m.setMatrixAt(i, a); m.setColorAt(i, C.set(c)); });
    m.castShadow = shadow; m.receiveShadow = true; return m;
  }
  function lit(scene, cx, cz, span) {
    scene.add(new THREE.HemisphereLight('#fff4e4', '#cf9a80', .66));
    const sun = new THREE.DirectionalLight('#ffeccb', .42); sun.position.set(cx - span * .45, span * .95, cz - span * .3); sun.target.position.set(cx, 0, cz);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0008; sun.shadow.normalBias = 1;
    Object.assign(sun.shadow.camera, { left: -span * .72, right: span * .72, top: span * .72, bottom: -span * .72, near: 10, far: span * 2.4 });
    sun.target.userData.aim = true; scene.add(sun, sun.target);
  }
  /* Everything built from the grid: paving, pools, kerbs, walls and the yard outside. */
  function yard(w) {
    const g = new THREE.Group(), slabs = [], kerbs = [], pools = [], rim = [];
    for (let r = 0; r < w.rows; r++) for (let c = 0; c < w.cols; c++) {
      const x = (c + .5) * T, z = (r + .5) * T, n = c * 31 + r * 17;
      if (w.cell(c, r) !== WATER) { slabs.push([place(x, -40 - rnd(n) * .6, z).clone(), SAND[Math.floor(rnd(n + 3) * 4)]]); continue; }
      pools.push([place(x, -21, z, 0, T, 2, T).clone(), '#fff']);
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (w.cell(c + dc, r + dr) !== WATER)
        kerbs.push([place(x + dc * (T / 2 - 3), -20, z + dr * (T / 2 - 3), 0, dc ? 6 : T, 1, dr ? 6 : T).multiply(new THREE.Matrix4().makeScale(1, 25, 1)).multiply(new THREE.Matrix4().makeTranslation(0, .5, 0)).clone(), '#fff1d4']);
    }
    for (let c = -1; c <= w.cols; c++) { const x = (c + .5) * T; rim.push([place(x, -31, -9.5).clone(), c % 2 ? '#fff0d6' : '#f6dfbc'], [place(x, -38, w.h + 9.5).clone(), c % 2 ? '#fff0d6' : '#f6dfbc']); }
    for (let r = 0; r < w.rows; r++) { const z = (r + .5) * T; for (const x of [-9.5, w.w + 9.5]) rim.push([place(x, -34, z, Math.PI / 2).clone(), r % 2 ? '#fff0d6' : '#f6dfbc']); }
    g.add(many(GEO.slab, stone, slabs, false), many(GEO.edge, white, rim));
    if (pools.length) { const p = many(GEO.cube, water, pools, false); const bed = many(GEO.cube, white, pools.map(([m]) => [m.clone().premultiply(new THREE.Matrix4().makeTranslation(0, -14, 0)), '#0d5c69']), false); g.add(p, bed, many(GEO.cube, white, kerbs)); }
    const out = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), mat('#d9935f')); out.position.y = -38; out.receiveShadow = true; g.add(out);
    // cypress trees and spare blocks around the yard
    const tree = [], trunk = [], spare = [];
    for (let i = 0; i < 30; i++) {
      const left = i % 2, x = left ? -95 - rnd(i) * 420 : w.w + 95 + rnd(i) * 420, z = rnd(i + 40) * (w.h + 260) - 150, s = .8 + rnd(i + 9) * .7;
      if (i % 3) { trunk.push([place(x, -30, z, 0, 5 * s, 24, 5 * s).clone(), '#7a4a30']); tree.push([place(x, 30 * s - 12, z, 0, 21 * s, 95 * s, 21 * s).clone(), i % 4 ? '#5d7f3d' : '#6d9147']); }
      else for (let k = 0; k < 3; k++) spare.push([place(x + k % 2 * 44, -38 + (k > 1 ? 31 : 0), z, rnd(i + k) * .5).clone(), CLAY[k]]);
    }
    g.add(many(GEO.tube, white, trunk), many(GEO.cone, white, tree), many(GEO.solid, white, spare));
    return g;
  }
  function walls(w) {
    const solid = [], loose = [];
    for (let r = 0; r < w.rows; r++) for (let c = 0; c < w.cols; c++) {
      const v = w.cell(c, r), x = (c + .5) * T, z = (r + .5) * T, n = c * 13 + r * 29;
      if (v === ICE) solid.push([place(x, 0, z).clone(), CLAY[Math.floor(rnd(n) * 4)]]);
      if (v === BRICK) for (let k = 0; k < 8; k++) loose.push([place(x + (k % 2 - .5) * T / 2, k > 3 ? 13.5 : 0, z + ((k >> 1) % 2 - .5) * T / 2, (rnd(n + k) - .5) * .22).clone(), BRICK_TONES[Math.floor(rnd(n + k * 5) * 3)]]);
    }
    const g = new THREE.Group(); g.add(many(GEO.solid, white, solid), many(GEO.loose, white, loose)); return g;
  }

  /* ---------- tanks ---------- */
  function tank(kind) {
    const [a, b, c] = LOOK[kind], K = KINDS[kind], g = new THREE.Group(), hull = new THREE.Group(), top = new THREE.Group();
    const main = mat(a), dark = mat(b), pale = mat(c), rubber = mat('#3a3234'), metal = mat('#8f8580');
    const add = (to, geo, m, x, y, z, sx = 1, sy = sx, sz = sx) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    if (K.speed) {
      for (const s of [-1, 1]) { add(hull, GEO.track, rubber, 0, 0, s * 11); for (const x of [-9, 0, 9]) add(hull, GEO.tube, metal, x, 5.5, s * 14.4, 3.4, 1.4, 3.4).rotation.x = Math.PI / 2; }
      add(hull, GEO.hull, main, 0, 5, 0); add(hull, GEO.cube, pale, 11, 15.1, 0, 3, .8, 13);
      add(hull, GEO.cube, dark, -11, 15.4, 0, 5, 1.6, 11);
    } else { add(hull, GEO.base, dark, 0, 0, 0); add(hull, GEO.tube, main, 0, 12, 0, 12.5, 6, 12.5); }
    // turret, with two small lamps so you can read which way it looks
    add(top, GEO.tube, dark, 0, 1, 0, 9.4, 2.4, 9.4); add(top, GEO.tube, main, 0, 4.5, 0, 8.6, 6, 8.6); add(top, GEO.dome, main, 0, 7.5, 0, 8.6, 4.6, 8.6);
    const lamp = new THREE.MeshBasicMaterial({ color: kind === 'player' ? '#fff6cf' : '#ffe08a' });
    for (const s of [-1, 1]) add(top, GEO.ball, lamp, 7.2, 6.6, s * 4.4, 1.7);
    const guns = new THREE.Group(); top.add(guns);
    const long = kind === 'lancer' ? 23 : 17, fat = kind === 'banker' ? 3.6 : kind === 'lancer' ? 2.1 : 2.8;
    for (const o of K.fan === 5 ? [-.48, -.24, 0, .24, .48] : K.fan ? [-.24, 0, .24] : [0]) {
      const arm = new THREE.Group(); arm.rotation.y = -o; guns.add(arm);
      add(arm, GEO.tube, dark, long / 2 + 3, 4.4, 0, fat, long, fat).rotation.z = Math.PI / 2; add(arm, GEO.tube, pale, long + 2, 4.4, 0, fat + 1, 4, fat + 1).rotation.z = Math.PI / 2;
    }
    if (kind === 'player') { add(top, GEO.tube, metal, -5, 14, 5, .5, 16, .5); add(top, GEO.cube, mat('#ffc14d'), -8.8, 20, 5, 7, 4.5, .8); }
    if (kind === 'layer') for (const s of [-1, 1]) add(hull, GEO.tube, pale, -10, 17, s * 4.6, 4, 4, 4);
    if (kind === 'mole') { const d = add(hull, GEO.cone, metal, 21, 8, 0, 7, 14, 7); d.rotation.z = -Math.PI / 2; }
    if (kind === 'foreman') { add(top, GEO.tube, pale, 0, 9, 0, 6, 3, 6); add(hull, GEO.cube, pale, 0, 15.2, 0, 24, .8, 3); }
    top.position.y = K.speed ? 15 : 14; g.add(hull, top);
    g.userData = { hull, top, guns, main, y: top.position.y, pips: [] };
    if (K.shield) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(22, 24, 24, 20, 1, true, Math.PI / 2 - .98, 1.96), new THREE.MeshLambertMaterial({ color: '#ffc14d', side: THREE.DoubleSide }));
      s.position.y = 13; s.castShadow = true; g.userData.shield = s; g.add(s);
    }
    if (K.hp) for (let i = 0; i < K.hp; i++) g.userData.pips.push(add(g, GEO.ball, new THREE.MeshBasicMaterial({ color: '#ff5b3d' }), (i - 2.5) * 7, 32, -4, 1.7));
    if (K.burrow) { const m = add(g, GEO.dome, mat('#b9774a'), 0, 0, 0, 18, 9, 16); g.userData.mound = m; m.visible = false; }
    if (K.r) { const s = K.r / 14; hull.scale.setScalar(s); top.scale.setScalar(s); g.userData.y = top.position.y *= s; }
    return g;
  }
  function pose(o, t, time) {
    const u = o.userData, roll = Math.sin((t.step || 0) * .22) * .35;
    o.position.set(t.x, 0, t.y); u.hull.rotation.y = -t.body; u.top.rotation.y = -t.turret;
    u.hull.position.y = roll; u.top.position.y = u.y + roll; u.guns.position.x = -(t.recoil || 0) * 5;
    u.main.emissive.setScalar(t.flash > 0 ? .7 : 0);
    if (u.shield) u.shield.rotation.y = -t.shield;
    u.pips.forEach((p, i) => { p.visible = i < t.hp; });
    if (u.mound) { u.mound.visible = !!t.under; u.hull.visible = u.top.visible = !t.under; if (t.under) u.mound.scale.y = 9 + Math.sin(time * 14); }
  }

  /* ---------- live scene ---------- */
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#d9935f');
  const cam = new THREE.PerspectiveCamera(30, 1, 50, 6000), live = new THREE.Group(), actors = new Map(), ray = new THREE.Raycaster();
  let built = null, wallSet = null, stage = null, bits = [], rings = [], shake = 0, home = new THREE.Vector3(), vw = 0, vh = 0, marks, markN = 0;
  const pool = (geo, material, n) => { const m = new THREE.InstancedMesh(geo, material, n); for (let i = 0; i < n; i++) m.setColorAt(i, C.set('#fff')); m.count = 0; m.frustumCulled = false; return m; };
  const dots = pool(GEO.dot, new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: .85, depthTest: false }), 220), chunks = pool(GEO.cube, white, 420); chunks.castShadow = true; dots.renderOrder = 5;
  const ringMark = new THREE.Mesh(new THREE.RingGeometry(8, 11, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#0a5a58', transparent: true, depthTest: false })); ringMark.renderOrder = 6;
  const beams = [0, 1, 2, 3].map(() => { const b = new THREE.Mesh(GEO.cube, new THREE.MeshBasicMaterial({ color: '#e0218a', transparent: true, opacity: .8 })); b.visible = false; return b; });
  const blasts = [0, 1, 2, 3, 4, 5].map(() => { const b = new THREE.Mesh(GEO.ball, new THREE.MeshBasicMaterial({ color: '#ffa53d', transparent: true })); b.visible = false; return b; });
  const trackGeo = new THREE.PlaneGeometry(4, 6).rotateX(-Math.PI / 2);
  const glow = new THREE.PointLight('#ffb25a', 0, 190, 1.6); glow.position.y = 34;
  const flashes = [0, 1, 2, 3, 4, 5].map(() => { const b = new THREE.Mesh(GEO.ball, new THREE.MeshBasicMaterial({ color: '#fff0b8' })); b.visible = false; b.userData.t = 0; return b; });
  const scorch = pool(GEO.dot, new THREE.MeshBasicMaterial({ color: '#4a2a1c', transparent: true, opacity: .34, depthWrite: false }), 48); let scorchN = 0, flashN = 0;
  scene.add(live, dots, chunks, ringMark, glow, scorch, ...beams, ...blasts, ...flashes);
  /* Burn marks shrink to stay off the water. */
  function burn(w, x, y, r) {
    for (let j = 0; j < w.rows; j++) for (let i = 0; i < w.cols; i++) if (w.cell(i, j) === WATER) r = Math.min(r, Math.hypot(clamp(x, i * T, i * T + T) - x, clamp(y, j * T, j * T + T) - y) - 3);
    if (r < 6) return;
    scorch.setMatrixAt(scorchN++ % 48, place(x, .7 + scorchN % 48 * .01, y, Math.random() * TAU, r, 1, r * .86)); scorch.count = Math.min(48, scorchN); scorch.instanceMatrix.needsUpdate = true;
  }
  function flare(x, y, power) { glow.position.x = x; glow.position.z = y; glow.intensity = Math.max(glow.intensity, power); }
  const scrap = o => o && o.traverse(n => { if (n.isInstancedMesh) n.dispose(); });

  function ground(w) {
    scene.children.filter(o => o !== glow && (o.isLight || o.userData.aim)).forEach(o => { if (o.shadow && o.shadow.map) o.shadow.map.dispose(); scene.remove(o); }); scorchN = scorch.count = 0; if (stage) { scrap(stage); scene.remove(stage); }
    if (marks) scene.remove(marks);
    marks = new THREE.InstancedMesh(trackGeo, new THREE.MeshBasicMaterial({ color: '#b5713f', transparent: true, opacity: .45, depthWrite: false }), 1400); marks.count = 0; markN = 0; marks.frustumCulled = false; scene.add(marks);
    lit(scene, w.w / 2, w.h / 2, Math.max(w.w, w.h)); stage = yard(w); scene.add(stage); raise(w); built = w;
  }
  function raise(w) { if (wallSet) { scrap(wallSet); scene.remove(wallSet); } wallSet = walls(w); scene.add(wallSet); }
  function resize(w, h) { if (w === vw && h === vh) return; vw = w; vh = h; gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); gl.setSize(w, h); }
  /* Pull the camera back until the whole yard just fits the screen. */
  function size(world, w, h) {
    resize(w, h);
    const tall = h > w, el = tall ? 1.13 : 1.02; let tz = world.h / 2, D = 1600; const tx = world.w / 2;
    cam.aspect = w / h; cam.updateProjectionMatrix();
    for (let i = 0; i < 24; i++) {
      cam.position.set(tx, Math.sin(el) * D, tz + Math.cos(el) * D); cam.lookAt(tx, 0, tz); cam.updateMatrixWorld();
      let hi = -9, lo = 9, side = 0;
      for (const x of [-44, world.w + 44]) for (const [y, z] of [[24, -20], [0, world.h + 24]]) { V.set(x, y, z).project(cam); hi = Math.max(hi, V.y); lo = Math.min(lo, V.y); side = Math.max(side, Math.abs(V.x)); }
      const half = (hi - lo) / 2, want = tall ? Math.max(0, .97 - half) * .8 : 0;
      tz -= ((hi + lo) / 2 - want) * D * Math.tan(Math.PI / 12) / Math.sin(el) * .8; D *= 1 + (Math.max(half, side) / .985 - 1) * .8;
    }
    home.copy(cam.position); ground(world);
  }
  function print(t) {
    if (!marks) return;
    for (const s of [-1, 1]) { const o = s * t.r * .78; marks.setMatrixAt(markN++ % 1400, place(t.x - Math.sin(t.body) * o, .4, t.y + Math.cos(t.body) * o, -t.body, t.under ? 2.4 : 1)); }
    marks.count = Math.min(markN, 1400); marks.instanceMatrix.needsUpdate = true;
  }
  function actor(key, make, seen) { let o = actors.get(key); if (!o) { o = make(); actors.set(key, o); live.add(o); } seen.add(key); return o; }
  function shellMesh(s) {
    const g = new THREE.Group(), b = new THREE.Mesh(GEO.tube, mat('#2d2527')), n = new THREE.Mesh(GEO.ball, mat(s.owner.foe ? LOOK[s.owner.kind][0] : '#12988d'));
    b.scale.set(3.6, 10, 3.6); b.rotation.z = Math.PI / 2; n.scale.set(5.5, 3.6, 3.6); n.position.x = 5; b.castShadow = n.castShadow = true; g.add(b, n); return g;
  }
  function chargeMesh() {
    const g = new THREE.Group(), a = new THREE.Mesh(GEO.tube, mat('#4a2f57')), d = new THREE.Mesh(GEO.dome, mat('#7b4d91')), l = new THREE.Mesh(GEO.ball, new THREE.MeshBasicMaterial({ color: '#ffc14d' }));
    a.scale.set(11, 5, 11); a.position.y = 2.5; d.scale.set(8.5, 5, 8.5); d.position.y = 5; l.position.y = 10; a.castShadow = d.castShadow = true; g.add(a, d, l); g.userData.lamp = l; return g;
  }
  /* A wreck is the real tank, charred, with its turret blown off. The turret tumbles until it settles. */
  function wreck(t) {
    const g = tank(t.kind), u = g.userData, seen = new Set(); pose(g, { ...t, under: false, flash: 0, recoil: 0, hp: 0 }, 0);
    g.traverse(n => { if (n.material && !seen.has(n.material)) { seen.add(n.material); n.material.color.lerp(C.set('#2c211d'), .68); } });
    if (u.shield) u.shield.visible = false;
    u.hull.rotation.z = (Math.random() - .5) * .16;
    const a = Math.random() * TAU; u.fly = { x: Math.cos(a) * 34, y: 170 + Math.random() * 60, z: Math.sin(a) * 34, rx: (Math.random() - .5) * 9, rz: 4 + Math.random() * 5, t: 0 };
    return g;
  }
  function tumble(o, t, dt) {
    const f = o.userData.fly, top = o.userData.top; f.t += dt;
    if (!f.done) {
      f.y -= 420 * dt; top.position.x += f.x * dt; top.position.y += f.y * dt; top.position.z += f.z * dt; top.rotation.x += f.rx * dt; top.rotation.z += f.rz * dt;
      if (top.position.y < 5 && f.y < 0) { top.position.y = 5; f.y *= -.36; f.x *= .5; f.z *= .5; f.rx *= .4; f.rz *= .4; if (f.y < 22) f.done = true; }
    }
    if (f.t < 7 && Math.random() < dt * 9) bits.push({ x: t.x + (Math.random() - .5) * 8, y: 16, z: t.y, vx: 6, vy: 26, vz: -4, r: 6, t: 1.1, l: 1.1, c: Math.random() < .5 ? '#6b5a52' : '#8a776c', g: 0 });
  }
  let dotN = 0;
  function dotted(pts, colour, gap, r) {
    let carry = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], L = Math.hypot(bx - ax, by - ay);
      let d = carry; for (; d < L && dotN < 220; d += gap) { dots.setMatrixAt(dotN, place(ax + (bx - ax) * d / L, HOVER, ay + (by - ay) * d / L, 0, r)); dots.setColorAt(dotN++, C.set(colour)); }
      carry = d - L;
    }
  }
  function draw(w, dt, aim) {
    if (built !== w) ground(w);
    const seen = new Set();
    for (const t of w.tanks) {
      if (t.dead) { const o = actor('w' + t.id, () => wreck(t), seen); o.position.set(t.x, 0, t.y); tumble(o, t, dt); continue; }
      pose(actor(t, () => tank(t.kind), seen), t, w.time);
    }
    for (const s of w.shells) { const o = actor(s, () => shellMesh(s), seen); o.position.set(s.x, HOVER, s.y); o.rotation.y = -Math.atan2(s.vy, s.vx); if (Math.random() < dt * 22) bits.push({ x: s.x, y: HOVER, z: s.y, vx: 0, vy: 9, vz: 0, r: 3.5, t: .4, l: .4, c: '#fff3df', g: 0 }); }
    for (const m of w.charges) { const o = actor(m, chargeMesh, seen), hot = m.fuse < 2 && Math.floor(m.fuse * 8) % 2; o.position.set(m.x, 0, m.y); o.userData.lamp.scale.setScalar(hot ? 4.5 : 2.6); o.userData.lamp.material.color.set(hot ? '#ff3a1f' : '#ffc14d'); }
    for (const [k, o] of actors) if (!seen.has(k)) { live.remove(o); actors.delete(k); }

    dotN = 0; ringMark.visible = false;
    if (aim && !w.player.dead) {
      const p = w.player, c = Math.cos(aim.a), s = Math.sin(aim.a);
      if (aim.touch) dotted(w.trace(p, aim.a, 1).pts, '#0a6f69', 13, 2.6);
      else { if (Math.hypot(aim.x - p.x, aim.y - p.y) > 44) dotted([[p.x + c * 34, p.y + s * 34], [aim.x, aim.y]], '#0a6f69', 15, 1.9); ringMark.visible = true; ringMark.position.set(aim.x, HOVER, aim.y); }
    }
    dots.count = dotN; dots.instanceMatrix.needsUpdate = true; dots.instanceColor.needsUpdate = true;
    let bi = 0;
    for (const t of w.tanks) if (t.charging && !t.dead && bi < 4) {
      const [a, b] = w.trace(t, t.turret, 0).pts, o = beams[bi++]; if (!b) { bi--; continue; }
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = 1 + (1 - t.charging / t.k.charge) * 3; o.visible = true; o.position.set((a[0] + b[0]) / 2, HOVER, (a[1] + b[1]) / 2); o.scale.set(L, k, k); o.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
    while (bi < 4) beams[bi++].visible = false;

    bits = bits.filter(p => (p.t -= dt) > 0).slice(-420);
    bits.forEach((p, i) => { p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 1 && p.g) { p.y = 1; p.vy *= -.35; p.vx *= .6; p.vz *= .6; } chunks.setMatrixAt(i, place(p.x, p.y, p.z, p.t * 9, p.r * Math.min(1, p.t / p.l * 1.6), undefined, undefined, p.t * 7)); chunks.setColorAt(i, C.set(p.c)); });
    chunks.count = bits.length; chunks.instanceMatrix.needsUpdate = true; chunks.instanceColor.needsUpdate = true;
    rings = rings.filter(o => (o.t += dt) < .42).slice(-6);
    blasts.forEach((b, i) => { const o = rings[i]; b.visible = !!o; if (o) { const f = o.t / .42; b.position.set(o.x, 4, o.y); b.scale.setScalar(BLAST * (.45 + .55 * Math.sqrt(f))); b.material.opacity = (1 - f) * .8; b.material.color.set(f < .25 ? '#fff0bd' : '#ff9a35'); } });

    for (const f of flashes) { f.userData.t -= dt; f.visible = f.userData.t > 0; }
    glow.intensity = Math.max(0, glow.intensity - dt * 13);
    shake = Math.max(0, shake - dt * 22); const q = reduce.matches ? 0 : shake;
    cam.position.set(home.x + (Math.random() - .5) * q, home.y, home.z + (Math.random() - .5) * q);
    gl.render(scene, cam);
  }
  function spray(x, y, n, cols, v, r, up = 90) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = v * (.3 + Math.random()), l = .4 + Math.random() * .6; bits.push({ x, y: HOVER, z: y, vx: Math.cos(a) * s, vy: up * (.4 + Math.random()), vz: Math.sin(a) * s, r: r * (.5 + Math.random()), t: l, l, c: cols[i % cols.length], g: 320 }); } }
  function react(e, w) {
    if (e.type === 'fire') {
      const f = flashes[flashN++ % 6], k = e.foe ? .8 : 1; f.userData.t = .06; f.position.set(e.x + Math.cos(e.a) * 7, HOVER + 3, e.y + Math.sin(e.a) * 7); f.rotation.y = -e.a; f.scale.set(14 * k, 7 * k, 7 * k);
      flare(e.x, e.y, 1.1); spray(e.x, e.y, 6, ['#fff3df', '#ffc14d', '#a58c7c'], 70, 4, 50); if (!e.foe) shake = Math.max(shake, 1.6);
    }
    else if (e.type === 'bounce') spray(e.x, e.y, 6, ['#d0663f', '#f2cd9f'], 70, 3);
    else if (e.type === 'clang') spray(e.x, e.y, 7, ['#ffc14d', '#fff3df'], 100, 3);
    else if (e.type === 'fizzle') spray(e.x, e.y, 6, ['#fff3df', '#a58c7c'], 50, 4, 60);
    else if (e.type === 'dig') spray(e.x, e.y, 18, ['#b9774a', '#8f5833', '#f2cd9f'], 90, 6, 130);
    else if (e.type === 'boom') { rings.push({ x: e.x, y: e.y, t: 0 }); spray(e.x, e.y, 24, ['#ffc14d', '#ff7a2e', '#4a3630'], 190, 8, 220); shake = 13; flare(e.x, e.y, 3.2); burn(w, e.x, e.y, 34); }
    else if (e.type === 'brick') { spray(e.x, e.y, 14, BRICK_TONES, 90, 11, 150); if (built === w) raise(w); }
    else if (e.type === 'dead') { spray(e.x, e.y, 26, [LOOK[e.tank.kind][0], LOOK[e.tank.kind][1], '#ffc14d'], 150, 9, 220); shake = Math.max(shake, e.tank.foe ? 8 : 12); rings.push({ x: e.x, y: e.y, t: .12 }); flare(e.x, e.y, 2.4); burn(w, e.x, e.y, 22); }
  }

  /* ---------- title: the same yard seen from the ground ---------- */
  let show;
  function poster(sec) {
    const p = cv.parentElement, w = p.clientWidth, h = p.clientHeight; if (!w || !h) return; resize(w, h);
    if (!show) {
      const s = new THREE.Scene(); s.background = new THREE.Color('#ffd79a'); s.fog = new THREE.Fog('#ffd79a', 420, 1500);
      const w0 = { cols: 16, rows: 12, w: 640, h: 480, cell(c, r) { return c < 0 || r < 0 || c > 15 || r > 11 ? ICE : (r === 2 && c > 1 && c < 7) || (r === 1 && c === 2) || (c === 12 && r > 1 && r < 5) ? ICE : (c > 13 && r === 5) || (c === 5 && r === 5) ? BRICK : c > 0 && c < 5 && r > 5 && r < 9 ? WATER : FLOOR; } };
      lit(s, 320, 240, 640); s.add(yard(w0), walls(w0));
      const put = (kind, x, y, body, turret) => { const o = tank(kind); pose(o, { x, y, body, turret, shield: turret, hp: 9 }, 0); s.add(o); return o; };
      show = { s, cam: new THREE.PerspectiveCamera(34, 1, 5, 4000), hero: put('player', 385, 318, .55, .35) }; put('banker', 300, 160, 0, 1.2); put('lancer', 450, 130, 1.9, 1.7); put('skater', 560, 290, 2.8, 2.7);
    }
    const c = show.cam, tall = h > w, sway = reduce.matches ? 0 : Math.sin(sec * .35);
    c.aspect = w / h; c.fov = tall ? 48 : 34;
    c.position.set((tall ? 400 : 345) + sway * 14, tall ? 92 : 78, tall ? 530 : 505); c.lookAt(tall ? 378 : 318, tall ? 62 : 34, 250); c.updateProjectionMatrix();
    show.hero.userData.top.rotation.y = -.35 - sway * .3;
    gl.render(show.s, c);
  }
  return { size, draw, react, print, poster, clear() { bits = []; rings = []; shake = 0; for (const [, o] of actors) live.remove(o); actors.clear(); },
    /* Where the pointer meets the height shells fly at. */
    toWorld(px, py) { const b = cv.getBoundingClientRect(); ray.setFromCamera({ x: (px - b.left) / b.width * 2 - 1, y: 1 - (py - b.top) / b.height * 2 }, cam); const k = (HOVER - ray.ray.origin.y) / ray.ray.direction.y; return { x: ray.ray.origin.x + ray.ray.direction.x * k, y: ray.ray.origin.z + ray.ray.direction.z * k }; } };
})();
