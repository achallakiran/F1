// Grandstand crowd: instanced voxel spectators that react to the race.
// Three instanced meshes (body, head, raised arms) + flags, so the whole crowd
// costs four draw calls. Only sections near the camera are animated.
import * as THREE from 'three';

const SHIRTS = [0xd8262b, 0x1e9fe6, 0xf2c014, 0xf4f4f4, 0x1fd15a, 0xff7a12, 0x3a1fb8, 0x14161a, 0xb7bec6, 0xff2e7a];
const SKIN = [0xf1c9a5, 0xd9a57a, 0xb47a52, 0x8a5a3a, 0x5e3b26];

// Each figure part is a few solid blocks (12 triangles each) instead of
// per-voxel faces: the crowd is thousands of instances, so this keeps it cheap.
function blocks(list, s, o) {
  const pos = [], nor = [], col = [], idx = [];
  const c = new THREE.Color();
  for (const [x0, x1, y0, y1, z0, z1, hex] of list) {
    const g = new THREE.BoxGeometry((x1 - x0 + 1) * s, (y1 - y0 + 1) * s, (z1 - z0 + 1) * s);
    g.translate(((x0 + x1 + 1) / 2 + o[0]) * s, ((y0 + y1 + 1) / 2 + o[1]) * s, ((z0 + z1 + 1) / 2 + o[2]) * s);
    const P = g.attributes.position, N = g.attributes.normal, base = pos.length / 3;
    c.setHex(hex);
    for (let k = 0; k < P.count; k++) { pos.push(P.getX(k), P.getY(k), P.getZ(k)); nor.push(N.getX(k), N.getY(k), N.getZ(k)); col.push(c.r, c.g, c.b); }
    for (const v of g.index.array) idx.push(v + base);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}
const personGeo = () => blocks([
  [-2, 1, 0, 1, 0, 3, 0x2a2e38],      // legs (seated, forward)
  [-2, 1, 2, 7, -1, 1, 0xffffff],     // torso (tinted by instance colour)
  [-3, -3, 3, 6, -1, 1, 0xffffff],    // arms down
  [2, 2, 3, 6, -1, 1, 0xffffff],
], 0.11, [-0.5, 0, -0.5]);
const headGeo = () => blocks([[-1, 0, 8, 10, -1, 1, 0xffffff]], 0.11, [-0.5, 0, -0.5]);
const armsGeo = () => blocks([[-3, -3, 7, 12, 0, 0, 0xffffff], [2, 2, 7, 12, 0, 0, 0xffffff]], 0.11, [-0.5, 0, -0.5]);
const flagGeo = () => blocks([[0, 0, 0, 16, 0, 0, 0x8a8f96], [1, 7, 11, 16, 0, 0, 0xffffff]], 0.11, [0, 0, 0]);

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();

export class Crowd {
  constructor(scene, sections, homeTeam, density = 0.75, rnd = Math.random, palette = null) {
    const SH = palette?.shirts || SHIRTS, SK = palette?.skin || SKIN;
    this.scene = scene;
    this.sections = sections.map((s, idx) => ({ ...s, idx, mode: 'idle', until: 0, level: 0, people: [] }));
    const people = [];
    this.sections.forEach((sec, si) => {
      const home = sec.stand === 0;   // first stand is the home stand in the player's colours
      for (let n = 0; n < sec.seats.length; n += 5) {
        if (rnd() > density) continue;
        const team = home && rnd() < 0.6;
        const shirt = team ? (rnd() < 0.5 ? homeTeam.primary : homeTeam.accent) : SH[Math.floor(rnd() * SH.length)];
        people.push({
          x: sec.seats[n], y: sec.seats[n + 1], z: sec.seats[n + 2], a: sec.seats[n + 3], r: sec.seats[n + 4],
          sec: si, shirt, skin: SK[Math.floor(rnd() * SK.length)], phase: rnd() * 6.28,
          flag: rnd() < (home ? 0.25 : 0.07), flagColor: home ? homeTeam.primary : SH[Math.floor(rnd() * SH.length)],
          along: sec.k * 20 + sec.seats[n + 3],
        });
        sec.people.push(people.length - 1);
      }
    });
    this.people = people;
    const n = people.length;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.body = new THREE.InstancedMesh(personGeo(), mat, n);
    this.head = new THREE.InstancedMesh(headGeo(), mat, n);
    this.arms = new THREE.InstancedMesh(armsGeo(), mat, n);
    const flags = people.filter((p) => p.flag);
    this.flagIdx = people.map((p) => (p.flag ? flags.indexOf(p) : -1));
    this.flags = new THREE.InstancedMesh(flagGeo(), mat, Math.max(1, flags.length));
    for (const im of [this.body, this.head, this.arms, this.flags]) { im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; }
    const col = new THREE.Color();
    people.forEach((p, k) => {
      this.body.setColorAt(k, col.setHex(p.shirt));
      this.head.setColorAt(k, col.setHex(p.skin));
      this.arms.setColorAt(k, col.setHex(p.shirt));
      if (p.flag) this.flags.setColorAt(this.flagIdx[k], col.setHex(p.flagColor));
    });
    if (!flags.length) this.flags.setColorAt(0, col.setHex(0xffffff));
    scene.add(this.body, this.head, this.arms, this.flags);
    this.time = 0;
    this.wave = null;
    this.quietT = 0;
    this.tick = 0;
    for (let k = 0; k < n; k++) this.pose(k, 'idle', 0, false);
    this.flush();
  }

  // ---- reactions ----
  react(mode, pos, radius, duration, level = 1) {
    for (const sec of this.sections) {
      if (pos && sec.center.distanceTo(pos) > radius) continue;
      if (sec.mode === 'cheer' && mode === 'stand' && sec.until > this.time) continue;
      sec.mode = mode; sec.until = this.time + duration; sec.level = level;
    }
    this.quietT = 0;
  }
  startWave() {
    const main = this.sections.filter((s) => s.stand === 0);
    if (!main.length) return;
    this.wave = { t: 0, len: main.length * 20 + 20 };
  }
  // Loudness near a point (for the crowd sound): 0 .. 1
  excitement(pos) {
    let best = 0;
    for (const sec of this.sections) {
      const d = sec.center.distanceTo(pos);
      if (d > 220) continue;
      const near = 1 - d / 220;
      const lvl = sec.mode === 'cheer' ? 1 : sec.mode === 'stand' ? 0.6 : sec.mode === 'gasp' ? 0.7 : 0.25;
      best = Math.max(best, near * lvl);
    }
    return best;
  }
  nearness(pos) {
    let best = 0;
    for (const sec of this.sections) best = Math.max(best, 1 - Math.min(1, sec.center.distanceTo(pos) / 220));
    return best;
  }

  pose(k, mode, t, flagWave) {
    const p = this.people[k];
    const sec = this.sections[p.sec];
    let stand = 0, jump = 0, arms = 0, armY = 1;
    if (mode === 'stand') stand = 1;
    else if (mode === 'cheer') { stand = 1; arms = 1; jump = Math.max(0, Math.sin(t * 9 + p.phase)) * 0.25; }
    else if (mode === 'gasp') { stand = 1; arms = 1; armY = 0.55; }
    else if (mode === 'wave') { stand = 1; arms = 1; jump = 0.15; }
    const bob = mode === 'idle' ? Math.sin(t * 1.5 + p.phase) * 0.02 : 0;
    const sy = 1 + stand * 0.4;
    _q.setFromEuler(_e.set(0, sec.yaw, 0));
    _p.set(p.x, p.y + jump + bob, p.z);
    _m.compose(_p, _q, _s.set(1, sy, 1));
    this.body.setMatrixAt(k, _m);
    _p.y += stand * 0.33;
    _m.compose(_p, _q, _s.set(1, 1, 1));
    this.head.setMatrixAt(k, _m);
    _m.compose(_p.set(p.x, p.y + jump + bob + stand * 0.33, p.z), _q, _s.set(arms ? 1 : 0, arms ? armY : 0, arms ? 1 : 0));
    this.arms.setMatrixAt(k, _m);
    if (p.flag) {
      const sway = flagWave ? Math.sin(t * 6 + p.phase) * 0.5 : 0.1;
      _q.setFromEuler(_e.set(sway, sec.yaw, 0));
      _m.compose(_p.set(p.x + 0.15, p.y + jump + 0.5 + stand * 0.3, p.z), _q, _s.set(1, 1, 1));
      this.flags.setMatrixAt(this.flagIdx[k], _m);
    }
  }

  flush() {
    for (const im of [this.body, this.head, this.arms, this.flags]) im.instanceMatrix.needsUpdate = true;
  }

  update(dt, camPos) {
    this.time += dt;
    this.quietT += dt;
    if (this.quietT > 25 && !this.wave) { this.startWave(); this.quietT = 0; }
    if (this.wave) { this.wave.t += dt * 22; if (this.wave.t > this.wave.len + 10) this.wave = null; }
    // Animate at 30 Hz, only sections within reach of the camera
    this.tick ^= 1;
    if (this.tick) return;
    const t = this.time;
    for (const sec of this.sections) {
      if (sec.mode !== 'idle' && t > sec.until) sec.mode = 'idle';
      const d = sec.center.distanceTo(camPos);
      if (d > 260 && !sec.wasNear) continue;
      sec.wasNear = d <= 260;
      const flagWave = sec.mode !== 'idle' || sec.stand === 0;
      for (const k of sec.people) {
        let mode = sec.mode;
        if (mode === 'idle' && this.wave && sec.stand === 0) {
          const p = this.people[k];
          if (Math.abs(p.along - this.wave.t) < 2.5) mode = 'wave';
        }
        this.pose(k, mode, t, flagWave);
      }
    }
    this.flush();
  }

  // Seat positions of the front row of a section (for flares and confetti)
  frontRow(sec) {
    const out = [];
    for (let n = 0; n < sec.seats.length; n += 5) if (sec.seats[n + 4] === 0) out.push(new THREE.Vector3(sec.seats[n], sec.seats[n + 1], sec.seats[n + 2]));
    return out;
  }

  dispose() { for (const im of [this.body, this.head, this.arms, this.flags]) { this.scene.remove(im); im.geometry.dispose(); } }
}
