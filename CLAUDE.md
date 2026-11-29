# Voxel GP: build rules

- Static site for GitHub Pages. No build step. Three.js is vendored in `vendor/` and mapped via an importmap.
- Fixed logical resolution per orientation (`src/core/viewport.js`). All HUD lives inside `#stage` in logical pixels. Never add browser or camera zoom.
- Car space: 1 voxel = 0.1 m, x = 0 rear to 56 front tip, y = 0 ground, z mirrored about 0. Wheels use 0.05 m voxels. In the world the car faces -Z.
- Keep car parts as separate meshes (body, frontWing, rearWing, wheels) so damage and pit stops can act on them.
- Teams and drivers are fictional. Tracks are original and unnamed after real circuits.
- HUD during races: controls, pause, and transparent overlays (minimap, timing tower, car status) only.
- Phase plan lives in the claude.ai project doc `claude/f1-plan-v1.md`.
- Tracks: `src/tracks/defs.js` (control points), `Track.js` (lookup table, surface rules), `buildTrack.js` (visuals). Physics and visuals must both read `Track.surfaceY` / `surfaceType` so they never disagree.
- Bank is given as a magnitude per control point; direction comes from the corner so the outside is always higher.
- Test hooks: `window.__app.startDrive(track, team)` and `drive.autopilot = true` run scripted laps for verification.
- Start flow: ADA Studios intro (`modules/ada-intro/`, reusable by other games, no game code inside it) → title screen (`src/scenes/title.js`) → garage → race. `?nointro` skips the intro; `__app.startRace` skips it too.
- Player assists live in `src/race/assists.js` (presets Beginner / Standard / Pro: braking assist, line guide, steering). They must only read the racing line and speed plan, never change AI behaviour.
- Pit timing is tested with `tooling/pitphases.mjs`; keep the time lost per stop around 9–10 s.
- Track styles: `road`, `oval`, `street`. Street circuits use walls close to the road (`Track.buildSides`), the town builder in `buildTrack.js` (`buildTown`: harbour, pastel blocks up the hill, palms, lamps, tunnel from `def.tunnel`). The race darkens the picture and adds engine echo inside the tunnel.
- Records (`src/race/records.js`): best lap + ghost samples per track, best race time per lap count, live delta from lap 2. Stored in `vgp.rec`; ghost toggle in `vgp.ghost`.
- Bonus tracks are removable modules under `bonus/` (village: `bonus/village/`), registered with `registerTrack` and imported by one line in `src/main.js`. Generic track hooks the core supports: `def.look` (road, kerb, edge, run-off, barrier colours, stand style, crowd palette), `def.runMax`, `def.buildScenery`, `def.buildBoundary`, `def.buildGarage`, `def.attach({ race, sound })` (returns a detach function). Keep bonus-specific code out of `src/`.
- Graphics governor (`src/core/perf.js`): AUTO (default) / QUALITY / PERFORMANCE. AUTO steps render scale and shadows from measured frame time during races and remembers the level (`vgp.autoLevel`); low levels switch to lighter scenery (`buildTrack(track, { lite })`, `ctx.lite` for bonus scenery) from the next race. Menus always render at full scale. Crowd figures are solid blocks (keep them that way: thousands of instances).
- Hill circuits: `theme.terrain` makes the land follow the track height (`terrainField` in `buildTrack.js`; the ribbon's embankment ends on it), `theme.forest` builds terraced land, pines, dunes and slope spectators (`buildForest`), `theme.mist` gives close pale fog in the morning. Tree/figure geometry that is instanced thousands of times must be a few solid boxes.
