# Brickyard Carom

**Play it: https://samvermeir1606.github.io/brickyard-carom/**

An original ricochet-tank arcade game for the browser. No build step. three.js loads from cdnjs, so the first load needs a connection. Open `index.html`, or serve the folder with `python -m http.server`.

- `js/levels.js`: the 20 levels as ASCII maps, with a key at the top. Edit or add freely.
- `js/sim.js`: rules and enemy AI. Speeds, bounces and shell limits are in `KINDS`.
- `js/render.js`, `js/audio.js`, `js/main.js`: drawing, synthesised sound, input and screens.
- `node test/check.js [runs]`: validates every level and has a simple bot play them.
- `js/endless.js`: the wave generator for endless mode. `js/editor.js`: the level builder.
- Progress, medals and saved yards live in the browser's localStorage (`carom-*` keys).
