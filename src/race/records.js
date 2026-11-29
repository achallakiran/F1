// Best laps per track, a live delta to the best lap, and a ghost car that
// replays the best lap. The recorder samples the player's car every 0.1 s
// of race time during each lap; when a lap beats the record, that lap's
// samples become the new ghost. Saved in localStorage per track.
import * as THREE from 'three';
import { buildCar } from '../cars/carModel.js';

const KEY = 'vgp.rec';
const DT = 0.1;
const readAll = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const writeAll = (o) => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* storage full or blocked */ } };

export function getRecord(trackId) { return readAll()[trackId] || null; }

export function ghostEnabled() { try { return localStorage.getItem('vgp.ghost') === 'on'; } catch { return false; } }
export function setGhostEnabled(on) { try { localStorage.setItem('vgp.ghost', on ? 'on' : 'off'); } catch { /* blocked */ } }

export class LapRecorder {
  constructor(race) {
    this.race = race;
    this.trackId = race.def.id;
    this.rec = getRecord(this.trackId);
    this.samples = [];
    this.lastT = -1;
    this.newBest = false;
    this.ghost = null;
    if (this.rec?.ghost && ghostEnabled()) this.makeGhost();
  }

  makeGhost() {
    const team = this.race.player.team;
    const car = buildCar(team);
    car.root.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const out = mats.map((m) => { const c = m.clone(); c.transparent = true; c.opacity = 0.32; c.depthWrite = false; return c; });
      o.material = Array.isArray(o.material) ? out : out[0];
      o.castShadow = false;
    });
    car.root.visible = false;
    this.race.scene.add(car.root);
    this.ghost = car;
  }

  dispose() { if (this.ghost) this.race.scene.remove(this.ghost.root); this.ghost = null; }

  // Lap completed (or started): c.last is the time of the lap just done
  onLap(c) {
    if (c.lap >= 2 && c.last && this.samples.length > 20) {
      const best = this.rec?.bestLap;
      if (!best || c.last < best) {
        this.newBest = true;
        this.rec = { ...(this.rec || {}), bestLap: c.last, team: c.team.id, ghost: this.samples.map((s) => s.map((v) => Math.round(v * 100) / 100)) };
        const all = readAll(); all[this.trackId] = this.rec; writeAll(all);
      }
    }
    this.samples = [];
    this.lastT = -1;
  }

  onFinish(c) {
    if (!c.finishTime || c.retired) return;
    const all = readAll(); const r = all[this.trackId] || {};
    r.races = r.races || {};
    const key = String(this.race.laps);
    if (!r.races[key] || c.finishTime < r.races[key]) { r.races[key] = c.finishTime; this.newRace = true; }
    all[this.trackId] = { ...this.rec, ...r, races: r.races }; writeAll(all);
    this.rec = all[this.trackId];
  }

  // Lap time of the record at lap distance m (from the ghost samples)
  bestTimeAt(m) {
    const g = this.rec?.ghost;
    if (!g || g.length < 2) return null;
    let lo = 0, hi = g.length - 1;
    if (m <= g[0][1]) return g[0][0];
    if (m >= g[hi][1]) return g[hi][0];
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (g[mid][1] <= m) lo = mid; else hi = mid; }
    const a = g[lo], b = g[hi], f = (m - a[1]) / Math.max(0.01, b[1] - a[1]);
    return a[0] + (b[0] - a[0]) * f;
  }

  // Seconds ahead (-) or behind (+) the best lap at this point, or null
  delta() {
    const c = this.race.player;
    if (c.lap < 2 || c.finished || c.pit || !this.rec?.ghost) return null;   // lap 1 is a standing start
    const t = this.race.raceTime - c.lapStart;
    if (t < 3) return null;
    const ref = this.bestTimeAt(this.lapMeters());
    return ref === null ? null : t - ref;
  }

  lapMeters() {
    const p = this.race.player.physics, L = this.race.track.length;
    let m = p.i * this.race.track.spacing;
    if (m > L - 60 && this.race.raceTime - this.race.player.lapStart < 5) m -= L;   // just crossed the line
    return m;
  }

  update() {
    const R = this.race, c = R.player;
    if (!R.started || c.lap < 1 || c.finished) { if (this.ghost) this.ghost.root.visible = false; return; }
    const t = R.raceTime - c.lapStart;
    if (t - this.lastT >= DT && !c.pit) {
      const p = c.physics;
      this.samples.push([t, this.lapMeters(), p.x, p.y, p.z, p.heading]);
      this.lastT = t;
    }
    // Ghost replays the record lap in step with the current lap time
    const g = this.rec?.ghost;
    if (!this.ghost || !g) return;
    if (c.lap < 2) { this.ghost.root.visible = false; return; }
    let lo = 0, hi = g.length - 1;
    if (t < g[0][0] || t >= g[hi][0] || c.pit) { this.ghost.root.visible = false; return; }
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (g[mid][0] <= t) lo = mid; else hi = mid; }
    const k = lo;
    const a = g[k], b = g[k + 1], f = Math.max(0, Math.min(1, (t - a[0]) / Math.max(0.01, b[0] - a[0])));
    let dh = b[5] - a[5];
    while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
    const root = this.ghost.root;
    root.position.set(a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f, a[4] + (b[4] - a[4]) * f);
    root.rotation.set(0, a[5] + dh * f, 0);
    // Hide it when it would sit right on top of the player
    const near = root.position.distanceTo(c.model.root.position) < 3;
    root.visible = !near;
    this.ghost.update(c.physics.distance, 0, false, R.time);
  }
}
