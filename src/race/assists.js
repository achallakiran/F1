// Driving help for the player: braking assist, a painted racing-line guide
// and trackside braking boards (300 / 200 / 100 m). All of them read the
// same racing line + speed plan the AI drives on.
import * as THREE from 'three';

export const PRESETS = {
  beginner: { id: 'beginner', name: 'BEGINNER', steer: 'high',   brake: 'full',    line: 'full' },
  standard: { id: 'standard', name: 'STANDARD', steer: 'medium', brake: 'corners', line: 'braking' },
  pro:      { id: 'pro',      name: 'PRO',      steer: 'low',    brake: 'off',     line: 'off' },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Adds brake (and lifts throttle in Full) only when the car is clearly too
// fast for what is coming. Returns a new input object; flags c.assistBraking.
export function assistInput(race, c, inp, mode) {
  c.assistBraking = false;
  if (mode === 'off') return inp;
  const p = c.physics, t = race.track, v = Math.max(0, p.speed);
  if (v < 15 || p.surface === 2 || p.surface === 3) return inp;
  const grip = Math.sqrt(Math.max(0.3, p.mods.grip * p.perf.grip));
  const ahead = t.idx(p.i + Math.round(v * 0.15));
  // Off the racing line the corner is tighter: allow a little less speed
  const off = Math.min(1, Math.abs(p.d - race.line[p.i]) / 6);
  const vt = race.plan[ahead] * grip * (1 - 0.05 * off) * (mode === 'full' ? 1.0 : 1.04);
  const out = { ...inp };
  if (v > vt + 1.5) {
    const b = clamp((v - vt) / 6, 0.3, 1);
    if (b > out.brake) { out.brake = b; out.throttle = 0; c.assistBraking = true; }
  } else if (mode === 'full' && out.throttle > 0 && !out.brake && v > vt - 0.5) {
    out.throttle = 0.3;
  }
  return out;
}

// Dashed line on the racing line: green = accelerate, yellow = lift/turn, red = brake.
export function buildLineGuide(track, line, plan, brakingOnly) {
  const { N } = track;
  const pos = [], col = [], idx = [];
  const red = new THREE.Color(0xff3030), yel = new THREE.Color(0xffd23a), grn = new THREE.Color(0x3cff6a);
  let vert = 0, prevIn = false;
  for (let i = 0; i < N; i++) {
    const v = plan[i], vAhead = plan[track.idx(i + 4)];
    const braking = vAhead < v - 0.35;
    const corner = !braking && v < 80 && plan[track.idx(i + 4)] < v + 0.6;
    const include = (i % 4) !== 3 && (brakingOnly ? braking : true);
    if (!include) { prevIn = false; continue; }
    const c = braking ? red : corner ? yel : grn;
    const L = track.point(i, line[i] - 0.32, 0.05), R = track.point(i, line[i] + 0.32, 0.05);
    pos.push(...L, ...R);
    for (let k = 0; k < 2; k++) col.push(c.r, c.g, c.b);
    if (prevIn) idx.push(vert - 2, vert - 1, vert, vert - 1, vert + 1, vert);
    vert += 2; prevIn = true;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, toneMapped: false });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 2;
  return mesh;
}

// Braking boards before every big stop. Turn-in = where the plan stops falling.
export function buildBrakingBoards(track, plan) {
  const { N } = track;
  const group = new THREE.Group();
  if (track.def.style === 'oval') return group;
  // Generic look hook: def.look.boards = { paint(ctx2d, n, w, h), plain, post }
  const look = track.def.look?.boards || {};
  const mats = [100, 200, 300].map((n) => {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64;
    const x = cv.getContext('2d');
    if (look.paint) look.paint(x, n, 128, 64);
    else {
      x.fillStyle = '#f4f1ea'; x.fillRect(0, 0, 128, 64);
      x.fillStyle = '#d0202e'; x.fillRect(0, 0, 128, 8); x.fillRect(0, 56, 128, 8);
      x.fillStyle = '#16161c'; x.font = '900 40px Arial Black, Impact, sans-serif'; x.textAlign = 'center';
      x.fillText(String(n), 64, 47);
    }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
    return new THREE.MeshLambertMaterial({ map: tex });
  });
  const plain = new THREE.MeshLambertMaterial({ color: look.plain ?? 0xf4f1ea });
  const post = new THREE.MeshLambertMaterial({ color: look.post ?? 0x2a2a30 });
  const boxG = new THREE.BoxGeometry(1.7, 0.85, 0.14), postG = new THREE.BoxGeometry(0.14, 1.1, 0.14);
  const used = [];
  for (let a = 0; a < N; a++) {
    const v = plan[a];
    if (v > 72) continue;
    // local minimum of the plan
    if (!(v <= plan[track.idx(a - 1)] && v < plan[track.idx(a + 1)])) continue;
    let s = a; let peak = v;
    for (let k = 1; k < 600; k++) { const j = track.idx(a - k); if (plan[j] < peak - 0.05) break; peak = plan[j]; s = j; }
    if (peak - v < 16) continue;
    if (used.some((u) => Math.min(Math.abs(u - a), N - Math.abs(u - a)) < 300)) continue;
    used.push(a);
    // turn-in: where speed is within 1.5 m/s of the corner minimum
    let e = a;
    for (let k = 1; k < 300; k++) { const j = track.idx(a - k); if (plan[j] > v + 1.5) { e = j; break; } }
    const side = track.K[a] > 0 ? 1 : -1;     // outside of the coming corner
    [100, 200, 300].forEach((dist, n) => {
      const i = track.idx(e - Math.round(dist / track.spacing));
      if (Math.abs(track.K[i]) > 1 / 200) return;   // not on a straight: skip
      const sd = side > 0 ? track.right : track.left;
      if (sd.type[i] === 5) return;                  // pit lane side
      // Street circuits: boards stand just behind the wall
      const d = side * (track.def.style === 'street' ? sd.barrier[i] + 0.9 : Math.min(track.HW[i] + sd.kw[i] + 3.2, sd.barrier[i] - 0.6));
      const [x, y, z] = track.point(i, d);
      const yaw = Math.atan2(-track.TX[i], -track.TZ[i]);   // face oncoming cars
      const g = new THREE.Group();
      const board = new THREE.Mesh(boxG, [plain, plain, plain, plain, mats[n], plain]);
      board.position.y = 1.45; g.add(board);
      for (const o of [-0.6, 0.6]) { const p = new THREE.Mesh(postG, post); p.position.set(o, 0.55, 0); g.add(p); }
      g.position.set(x, y, z); g.rotation.y = yaw;
      group.add(g);
    });
  }
  return group;
}
