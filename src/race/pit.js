// Pit lane: an automatic run from the entry road, down the lane under the
// speed limiter, into the team box, the stop itself with a voxel crew, and
// back out to the track. Distances are metres from the start line (entry is
// negative, the box and exit are positive).
import * as THREE from 'three';
import { VoxelGrid, voxelMaterial } from '../voxel/VoxelGrid.js';
import { SURF } from '../tracks/Track.js';
import { TEAMS } from '../cars/teams.js';

export const PIT_LIMIT = 33.3; // m/s = 120 km/h
const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

// Signed distance (m) from the start line for a sample index
export function lineDistance(track, i) {
  const m = i * track.spacing;
  return m > track.length / 2 ? m - track.length : m;
}

export function stopTime(choice, rnd = Math.random) {
  let t = 2.2 + rnd() * 0.7;
  if (choice.fw || choice.rw) t += 2.5;   // nose / wing swap, done alongside the tyres
  if (choice.fw && choice.rw) t += 1.0;
  if (choice.fuel) t += 1.0;
  return t;
}

export class PitRun {
  constructor(race, car, choice) {
    const t = race.track, P = t.def.pit;
    this.race = race; this.car = car; this.t = t; this.P = P;
    this.side = P.side;
    this.choice = choice;
    const p = car.physics;
    this.r = lineDistance(t, p.i);
    this.r0 = this.r;
    this.boxGap = 12;
    this.d0 = p.d;
    this.v = Math.max(0, p.speed);
    const teamIdx = TEAMS.findIndex((x) => x.id === car.team.id);
    this.boxR = P.from + 6 + 14 * teamIdx;  // matches the garages built every 14 m
    this.phase = 'in';
    this.stopLeft = 0;
    this.locked = false;
    this.done = false;
  }

  // Entering and merging cars are still near the racing line: others must see them
  get visible() { return this.phase === 'in' || this.phase === 'merge'; }

  laneD(r) { const i = this.idx(r); return this.side * (this.t.HW[i] + 2.2 + 6); }
  boxD(r) { const i = this.idx(r); return this.side * (this.t.HW[i] + 2.2 + 12.3); }
  exitD(r) { const i = this.idx(r); return this.side * (this.t.HW[i] - 1.3); }
  idx(r) { return this.t.idx(Math.round(r / this.t.spacing)); }

  offset(r) {
    const { from, to, exit } = this.P, b = this.boxR;
    // Leave the racing surface quickly at speed, then brake in the entry road
    const blend = Math.min(70, from - 12 - this.r0);
    if (r < this.r0 + blend) return this.d0 + (this.laneD(r) - this.d0) * smooth((r - this.r0) / blend);
    if (r < b - 22) return this.laneD(r);
    if (r < b) return this.laneD(r) + (this.boxD(r) - this.laneD(r)) * smooth((r - (b - 22)) / 22);
    if (r < b + 22) return this.boxD(r) + (this.laneD(r) - this.boxD(r)) * smooth((r - b) / 22);
    if (r < to) return this.laneD(r);
    // Stay in the exit lane while accelerating, then blend onto the track edge
    return this.laneD(r) + (this.exitD(r) - this.laneD(r)) * smooth((r - to - (exit - to) * 0.4) / ((exit - to) * 0.6));
  }

  // Position on the path, interpolated between 1 m track samples so the
  // car moves smoothly (no snapping to sample points).
  pose(r) {
    const t = this.t, sp = r / t.spacing;
    const i0 = Math.floor(sp), f = sp - i0;
    const a = t.idx(i0), b = t.idx(i0 + 1);
    const d = this.offset(r);
    const pa = t.point(a, d), pb = t.point(b, d);
    return [pa[0] + (pb[0] - pa[0]) * f, pa[2] + (pb[2] - pa[2]) * f, f < 0.5 ? a : b];
  }

  // Returns true when the car is handed back to normal driving
  step(dt) {
    const { from, to, exit } = this.P;
    const b = this.boxR;
    let vt;
    if (this.phase === 'in') {
      // Never speed up on the entry road: hold speed while leaving the track,
      // then brake so the car is at the limit by the pit-lane line
      const brakeCurve = Math.max(PIT_LIMIT, Math.sqrt(PIT_LIMIT ** 2 + 2 * 10 * Math.max(0, from - 5 - this.r)));
      // ...and so it can stop in its box even when the box is right at the lane start
      const boxCurve = Math.sqrt(2 * 9 * Math.max(0, b - this.r)) + 0.4;
      vt = Math.min(this.v, brakeCurve, boxCurve);
      if (this.r >= from - 5) { this.phase = 'lane'; if (this.car.isPlayer) this.race.emit('pitstop', 'lane', this); }
    }
    if (this.phase === 'lane') {
      vt = Math.min(PIT_LIMIT, Math.sqrt(2 * 9 * Math.max(0, b - this.r)) + 0.4);
      if (b - this.r < 0.3) {
        this.r = b; this.v = 0; this.phase = 'stop'; this.locked = true;
        this.stopLeft = this.total = stopTime(this.choice);
        this.race.onPitStopStart(this.car, this);
      }
    }
    if (this.phase === 'stop') {
      vt = 0;
      this.stopLeft -= dt;
      if (this.stopLeft <= 0 && this.race.safeRelease(this.car, this)) {
        this.phase = 'out';
        this.race.onPitStopEnd(this.car, this);
      }
    }
    if (this.phase === 'out') {
      vt = PIT_LIMIT;
      if (this.r >= to) this.phase = 'merge';
    }
    if (this.phase === 'merge') vt = Math.max(40, this.race.plan[this.idx(this.r + 40)] * 0.92);

    const acc = this.phase === 'merge' ? 17 : 13, dec = 12;
    if (this.v < vt) this.v = Math.min(vt, this.v + acc * dt);
    else this.v = Math.max(vt, this.v - dec * dt);
    if (this.phase !== 'stop') this.r += this.v * dt;

    // Write the pose into the physics state
    const p = this.car.physics;
    const [x, z, i] = this.pose(this.r);
    // Heading from points 2 m behind and ahead; while stopped keep the last one
    if (this.phase !== 'stop') {
      const [xa, za] = this.pose(this.r - 2), [xb, zb] = this.pose(this.r + 2);
      const target = Math.atan2(-(xb - xa), -(zb - za));
      let dh = target - p.heading;
      while (dh > Math.PI) dh -= 2 * Math.PI;
      while (dh < -Math.PI) dh += 2 * Math.PI;
      p.heading += dh * Math.min(1, dt * 12);
    }
    p.x = x; p.z = z; p.i = p.j = i;
    p.d = this.offset(this.r);
    const fx = -Math.sin(p.heading), fz = -Math.cos(p.heading);
    p.vx = fx * this.v; p.vz = fz * this.v; p.speed = this.v; p.vR = 0;
    p.y = this.t.surfaceY(i, p.d);
    p.surface = SURF.PIT;
    p.distance += this.v * dt;
    p.steer = 0; p.slip = 0; p.drift = 0; p.lockup = 0; p.tow = 0; p.dirty = 0; p.hitWall = 0;
    p.updateGear(this.v, dt);
    p.input = { throttle: this.v < vt ? 1 : 0, brake: 0, steer: 0 };

    if (this.r >= exit) { this.done = true; return true; }
    return false;
  }
}

// ---------------- voxel pit crew ----------------
const crewGeo = new Map();
function crewGeometry(team) {
  if (crewGeo.has(team.id)) return crewGeo.get(team.id);
  const g = new VoxelGrid();
  const suit = team.primary, trim = team.secondary, helmet = team.helmet;
  g.box(-1, -1, 0, 7, 0, 0, 0x1c1e22); g.box(1, 1, 0, 7, 0, 0, 0x1c1e22);      // legs
  g.box(-1, 1, 3, 7, 0, 0, suit);
  g.box(-2, 2, 8, 13, -1, 1, suit);                                           // torso
  g.box(-2, 2, 10, 10, -1, 1, trim);                                          // chest band
  g.box(-3, -3, 8, 12, 0, 0, suit); g.box(3, 3, 8, 12, 0, 0, suit);           // arms
  g.box(-1, 1, 14, 16, -1, 1, helmet);                                        // helmet
  g.box(-1, 1, 15, 15, -2, -2, 0x0a0c10);                                     // visor
  const geo = g.toGeometry(0.11, [0, 0, 0], 0.02);
  crewGeo.set(team.id, geo);
  return geo;
}

export class PitCrew {
  // Places 10 crew around the car in its box and animates the stop
  constructor(scene, car, run) {
    this.scene = scene; this.car = car; this.run = run;
    this.group = new THREE.Group();
    const geo = crewGeometry(car.team);
    const mat = voxelMaterial();
    const s = run.side;
    // [lateral, along (+ = ahead of car centre), facing yaw]
    this.spots = [
      [-1.9, 1.6, Math.PI / 2], [1.9, 1.6, -Math.PI / 2], [-1.9, -1.6, Math.PI / 2], [1.9, -1.6, -Math.PI / 2],
      [-2.6, 1.6, Math.PI / 2], [2.6, 1.6, -Math.PI / 2], [-2.6, -1.6, Math.PI / 2], [2.6, -1.6, -Math.PI / 2],
      [0, 3.6, Math.PI], [0, -3.4, 0], [-1.2, 4.6, Math.PI],
    ];
    this.men = this.spots.map(() => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; this.group.add(m); return m; });
    this.garageSide = s;
    this.t = 0;
    this.wheelsSwapped = false;
    scene.add(this.group);
    this.update(0);
  }

  update(dt) {
    this.t += dt;
    const run = this.run, total = run.total || 2.5;
    const prog = run.phase === 'stop' ? 1 - Math.max(0, run.stopLeft) / total : 1;
    const p = this.car.physics;
    const fx = -Math.sin(p.heading), fz = -Math.cos(p.heading);
    const rx = Math.cos(p.heading), rz = -Math.sin(p.heading);
    // Crew walk in from the garage side at the start and back after release
    const away = run.phase === 'stop' ? Math.max(0, 1 - this.t / 0.35) : Math.min(1, (this.t - this.releaseT) / 0.6 || 0);
    this.men.forEach((m, k) => {
      const [lat, along, yaw] = this.spots[k];
      const off = away * 6 * this.garageSide;
      const crouch = run.phase === 'stop' && k < 8 ? 0.78 + 0.04 * Math.sin(this.t * 20 + k) : 1;
      m.position.set(p.x + rx * (lat + off) + fx * along, p.y, p.z + rz * (lat + off) + fz * along);
      m.rotation.y = p.heading + yaw;
      m.scale.set(1, crouch, 1);
    });
    // Lollipop man raises his arm on release (simple lift)
    this.men[10].position.y += run.phase === 'stop' && prog > 0.92 ? 0.15 : 0;
    // Tyres off and on
    const model = this.car.model;
    if (run.phase === 'stop') {
      model.lift(prog > 0.08 && prog < 0.95 ? 0.08 : 0);
      model.setWheelsVisible(!(prog > 0.25 && prog < 0.5));
      if (prog >= 0.5 && !this.wheelsSwapped) { this.wheelsSwapped = true; this.car.onTyresFitted?.(); }
    }
  }

  release() { this.releaseT = this.t; this.car.model.lift(0); this.car.model.setWheelsVisible(true); }
  get finished() { return this.releaseT !== undefined && this.t - this.releaseT > 1.2; }
  dispose() { this.scene.remove(this.group); }
}
