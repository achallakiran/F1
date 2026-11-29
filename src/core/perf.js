// Graphics governor. Modes:
//   quality     - full resolution, shadows, full scenery
//   performance - 75% resolution, no shadows, lighter scenery and crowd
//   auto        - starts at full quality and steps down (or back up) from the
//                 measured frame time during races; the level it settles on
//                 is remembered, and if that is low, lighter scenery is used
//                 from the next race.
const LEVELS = [
  { scale: 1.0, shadows: true },
  { scale: 0.85, shadows: true },
  { scale: 0.85, shadows: false },
  { scale: 0.7, shadows: false },
];

export class PerfGovernor {
  constructor(viewport, store) {
    this.viewport = viewport;
    this.store = store;
    this.mode = store.get('vgp.gfx', 'auto');
    if (!['auto', 'quality', 'performance'].includes(this.mode)) this.mode = 'auto';
    this.level = 0;
    this.samples = [];
    this.hold = 0;
    this.goodFor = 0;
    this.race = null;
  }

  // Scenery density for the next track build
  get lite() {
    if (this.mode === 'performance') return true;
    if (this.mode === 'quality') return false;
    return (+this.store.get('vgp.autoLevel', 0) || 0) >= 2;
  }
  get label() {
    if (this.mode !== 'auto') return this.mode.toUpperCase();
    return this.level === 0 ? 'AUTO' : `AUTO · ${Math.round(LEVELS[this.level].scale * 100)}%`;
  }

  setMode(m) {
    this.mode = m;
    this.store.set('vgp.gfx', m);
    this.reset();
  }
  cycle() {
    const order = ['auto', 'quality', 'performance'];
    this.setMode(order[(order.indexOf(this.mode) + 1) % order.length]);
    return this.mode;
  }

  // Called when a race starts (and when the mode changes)
  attach(race) { this.race = race; this.reset(); }
  reset() {
    this.samples = []; this.hold = 3; this.goodFor = 0;
    if (this.mode === 'performance') this.apply(3);
    else if (this.mode === 'quality') this.apply(0);
    else this.apply(Math.min(1, +this.store.get('vgp.autoLevel', 0) || 0));
  }
  apply(level) {
    this.level = level;
    const L = LEVELS[level];
    this.viewport.setRenderScale(L.scale);
    if (this.race?.sun) this.race.sun.castShadow = L.shadows;
  }
  // Leaving the race (menus run at full resolution)
  detach() { this.race = null; this.viewport.setRenderScale(1); }

  // Feed real frame times (seconds) while racing and not paused
  sample(dt) {
    if (this.mode !== 'auto' || !this.race) return;
    if (this.hold > 0) { this.hold -= dt; return; }
    this.samples.push(dt);
    if (this.samples.length < 60) return;
    const avg = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
    this.samples = [];
    if (avg > 0.024 && this.level < LEVELS.length - 1) {          // under ~42 fps
      this.apply(this.level + 1); this.hold = 1.5; this.goodFor = 0;
      this.store.set('vgp.autoLevel', this.level);
    } else if (avg < 0.0125 && this.level > 0) {                  // comfortably over 80 fps
      this.goodFor += 1.5;
      if (this.goodFor >= 6) { this.apply(this.level - 1); this.hold = 2.5; this.goodFor = 0; this.store.set('vgp.autoLevel', this.level); }
    } else this.goodFor = 0;
  }
}
