// Places the village around the circuit: house clusters (bazaar, main road,
// round-hut hamlet, well square), the great banyan at the hairpin, the temple
// pond, fields with bunds, the canal, orchards, near hills, animals and
// villagers. Everything goes into a few instanced batches.
import * as THREE from 'three';
import * as K from './kit.js';

const TAU = Math.PI * 2;

// Zones along the lap (metres): which houses and how dense
const ZONES = [
  { from: -260, to: 260, kind: 'main', dens: 0.55 },
  { from: 300, to: 620, kind: 'bazaar', dens: 0.75 },
  { from: 1950, to: 2350, kind: 'hamlet', dens: 0.6 },
  { from: 2700, to: 3137, kind: 'well', dens: 0.55 },
  { from: 1180, to: 1420, kind: 'main', dens: 0.45 },
  { from: 1560, to: 1760, kind: 'hamlet', dens: 0.4 },
];

export function buildVillageScenery(track, group, ctx) {
  const { dist, rnd, nearPit, BoxBatch, lite } = ctx;
  const L = track.length, gy = track.groundY;
  const zoneAt = (m) => {
    for (const z of ZONES) {
      let mm = m;
      if (z.from < 0 && m > L + z.from) mm = m - L;
      if (mm >= z.from && mm <= z.to) return z;
    }
    return null;
  };
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < track.N; i++) { minX = Math.min(minX, track.X[i]); maxX = Math.max(maxX, track.X[i]); minZ = Math.min(minZ, track.Z[i]); maxZ = Math.max(maxZ, track.Z[i]); }
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;

  // Coarse nearest-sample lookup (every 4th sample) for placement
  const near = (x, z) => {
    let best = 0, bd = Infinity;
    for (let i = 0; i < track.N; i += 4) { const d = (track.X[i] - x) ** 2 + (track.Z[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
    return best;
  };
  // Face the road: rotation so the house's +z points to the nearest track point
  const faceRoad = (x, z, i) => Math.atan2(track.X[i] - x, track.Z[i] - z);

  const houses = new BoxBatch();
  const roof = new BoxBatch();          // rooftop villagers (animated by life.js)
  const roofFigs = [];
  const smokes = [];                    // chulha smoke points
  const nature = new BoxBatch();
  const fields = new BoxBatch();
  const occupied = [];
  const free = (x, z, r) => !occupied.some(([ox, oz, or]) => (ox - x) ** 2 + (oz - z) ** 2 < (or + r) ** 2);
  const take = (x, z, r) => occupied.push([x, z, r]);

  // Keep-outs: grandstands
  for (const st of track.def.stands || []) for (let m = st.at - st.len / 2 - 6; m <= st.at + st.len / 2 + 6; m += 8) {
    const i = track.idx(Math.round(m / track.spacing));
    const sd = st.side > 0 ? track.right : track.left;
    const [x, , z] = track.point(i, st.side * (sd.barrier[i] + 9));
    take(x, z, 11);
  }

  // ---------- landmarks ----------
  const apex = (m) => track.idx(Math.round(m / track.spacing));
  const inside = (i, extra) => {
    const s = track.K[i] > 0 ? -1 : 1;     // inside of the corner
    const sd = s > 0 ? track.right : track.left;
    return track.point(i, s * (sd.barrier[i] + extra));
  };
  // Great banyan inside the hairpin
  { const i = apex(745); const [x, , z] = inside(i, 16); K.banyan(nature, x, gy, z, rnd, 1.25); take(x, z, 24);
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; K.villager(houses, x + Math.cos(a) * 4.6, gy + 1.0, z + Math.sin(a) * 4.6, -a + Math.PI / 2, rnd); } }
  // Temple pond inside the banked bend, temple beside it
  { const i = apex(1090); const [x, , z] = inside(i, 30);
    const pond = new THREE.Mesh(new THREE.BoxGeometry(36, 0.4, 26), new THREE.MeshStandardMaterial({ color: 0x3f7f86, roughness: 0.25, metalness: 0.1 }));
    pond.position.set(x, gy + 0.05, z); pond.rotation.y = 0.3; group.add(pond);
    // ghat steps around the water
    const cs = Math.cos(0.3), sn = Math.sin(0.3);
    for (let k = 0; k < 3; k++) {
      const W = 38 + k * 2.4, D = 28 + k * 2.4, h = 0.35 + k * 0.3, c = k & 1 ? 0xc9b896 : 0xbfae8a;
      for (const [lx, lz, w, l] of [[0, D / 2, W, 1.2], [0, -D / 2, W, 1.2], [W / 2, 0, 1.2, D], [-W / 2, 0, 1.2, D]]) {
        houses.at(x + lx * cs + lz * sn, gy, z - lx * sn + lz * cs, w, h, l, 0.3, c);
      }
    }
    const tx = x + Math.cos(0.3) * 28, tz = z - Math.sin(0.3) * 28;
    K.temple(houses, tx, gy, tz, faceRoad(tx, tz, near(tx, tz)));
    take(x, z, 26); take(tx, tz, 10);
    for (let k = 0; k < 3; k++) K.flagPole(houses, x - 18 + k * 6, gy, z + 16);
  }
  // Well square and hand pump near the last corners
  { const i = apex(2900); const sd = track.right; const [x, , z] = track.point(i, sd.barrier[i] + 12);
    K.well(houses, x, gy, z); K.handPump(houses, x + 6, gy, z + 2, 0.4); take(x, z, 8);
    for (let k = 0; k < 4; k++) K.villager(houses, x - 2 + k * 1.3, gy, z + 3, Math.PI, rnd); }
  // Fair ground by the start: stalls, flags, bullock carts
  { for (let k = 0; k < 8; k++) {
      const i = apex(-40 + k * 26); const sd = track.right;
      const [x, , z] = track.point(i, sd.barrier[i] + 24);
      if (!free(x, z, 3)) continue;
      K.stall(houses, x, gy, z, faceRoad(x, z, i), rnd); take(x, z, 4);
      K.flagPole(houses, x + 3, gy, z + 3, 7);
    }
    const i = apex(250); const [x, , z] = track.point(i, track.right.barrier[i] + 10);
    K.cart(houses, x, gy, z, 0.8); take(x, z, 6);
  }

  // ---------- houses on a grid, by zone ----------
  const cell = 12;
  const fieldCells = [];
  for (let x = minX - 220; x < maxX + 220; x += cell) for (let z = minZ - 220; z < maxZ + 220; z += cell) {
    const jx = x + (rnd() - 0.5) * 3, jz = z + (rnd() - 0.5) * 3;
    const d = dist(jx, jz);
    if (d < 3.5) continue;
    if (nearPit(jx, jz) && d < 40) continue;
    const houseOk = d > 7.5;
    const i = near(jx, jz);
    const m = i * track.spacing;
    const zone = zoneAt(m);
    const dens = zone ? zone.dens * Math.max(0, 1 - d / 75) : 0.22 * Math.max(0, 1 - d / 45);
    if (houseOk && rnd() < dens && free(jx, jz, 5)) {
      const rot = faceRoad(jx, jz, i) + (rnd() < 0.7 ? 0 : (rnd() < 0.5 ? 1 : -1) * Math.PI / 2);
      const r = rnd();
      const kind = zone?.kind;
      let fn;
      if (kind === 'hamlet') fn = r < 0.65 ? K.roundHut : r < 0.9 ? K.mudHut : K.tinShed;
      else if (kind === 'bazaar') fn = r < 0.45 ? K.flatHouse : r < 0.8 ? K.tileCottage : K.tinShed;
      else if (kind) fn = r < 0.35 ? K.tileCottage : r < 0.6 ? K.mudHut : r < 0.85 ? K.flatHouse : K.roundHut;
      else fn = r < 0.5 ? K.mudHut : K.tileCottage;
      // Compound wall around the yard (only where the whole yard is clear of the road and neighbours)
      const cs = Math.cos(rot), sn = Math.sin(rot);
      const loc = (lx, lz) => [jx + lx * cs + lz * sn, jz - lx * sn + lz * cs];
      const ymid = (K.YARD.front + K.YARD.back) / 2;
      const [ycx, ycz] = loc(0, ymid);
      let yard = fn !== K.tinShed && d > 14 && rnd() < (lite ? 0.25 : 0.5) && free(ycx, ycz, 7.5);
      if (yard) for (const [lx, lz] of [[-6, K.YARD.back], [6, K.YARD.back], [-6, K.YARD.front], [6, K.YARD.front]]) {
        const [qx, qz] = loc(lx, lz);
        if (dist(qx, qz) < 4.5 || (nearPit(qx, qz) && dist(qx, qz) < 40)) { yard = false; break; }
      }
      const info = fn(houses, jx, gy, jz, rot, rnd);
      if (yard) { K.compoundWall(houses, jx, gy, jz, rot, rnd); take(ycx, ycz, 8); }
      take(jx, jz, 6);
      // Cooking fire: chulha in the yard (or in front of a hamlet hut) with a smoke wisp
      if (!lite && smokes.length < 70 && ((yard && rnd() < 0.6) || (kind === 'hamlet' && rnd() < 0.3))) {
        smokes.push(K.chulha(houses, jx, gy, jz, rot, yard ? -4.4 : 2.6, yard ? 5.7 : 4.6));
      }
      // Villagers on flat roofs near the road: they cheer when cars pass
      if (fn === K.flatHouse && info && d < 42) {
        const n = lite ? (rnd() < 0.5 ? 1 : 0) : 1 + Math.floor(rnd() * 3);
        for (let k = 0; k < n; k++) {
          const s0 = roof.items.length;
          const lx = -info.w / 2 + 1 + k * 1.4, lz = info.l / 2 - 0.9;
          const [fx, fz] = loc(lx, lz);
          K.villager(roof, fx, info.roofY - 0.2, fz, rot, rnd);
          roofFigs.push({ s: s0, e: roof.items.length, x: fx, z: fz, ph: rnd() * 6 });
        }
      }
      // yard life
      const yx = jx + Math.sin(rot) * 5 + (rnd() - 0.5) * 3, yz = jz + Math.cos(rot) * 5;
      const p = rnd();
      if (lite && rnd() < 0.5) { /* lighter yards */ } else if (p < 0.18) K.cow(houses, yx, gy, yz, rnd() * 6, rnd);
      else if (p < 0.26) K.buffalo(houses, yx, gy, yz, rnd() * 6, rnd);
      else if (p < 0.36) K.goat(houses, yx, gy, yz, rnd() * 6, rnd);
      else if (p < 0.46) K.haystack(houses, yx + 2, gy, yz, rnd);
      else if (p < 0.56) K.pots(houses, yx, gy, yz, rot, rnd);
      if (!lite && rnd() < 0.35) K.bananaPlant(nature, jx - Math.cos(rot) * 5, gy, jz + Math.sin(rot) * 5, rnd);
      if (zone && d < 14 && rnd() < (lite ? 0.2 : 0.5)) K.villager(houses, yx, gy, yz, rot + Math.PI, rnd);
      continue;
    }
  }

  // ---------- fields: crop plots with earth bunds; trees along the edges ----------
  const crops = [[0x6aa83f, 0x64a03b], [0xe8c43a, 0xe0bb34], [0xc9a84f, 0xc2a049], [0x7fb04a, 0x78a945], [0x9c7a4f, 0x957449], [0x6aa83f, 0x64a03b]];
  // Separate, coarser grid for the fields (22 m plots) reaching out to the hills
  const FC = 22;
  for (let x = minX - 600; x < maxX + 600; x += FC) for (let z = minZ - 600; z < maxZ + 600; z += FC) {
    const d = dist(x, z);
    if (d < 14 || !free(x, z, 9)) continue;
    if (Math.hypot(x - cx, z - cz) > 860) continue;
    const plot = crops[((Math.floor(x / 44) * 7 + Math.floor(z / 66) * 13) % crops.length + crops.length) % crops.length];
    const rot = 0.15;
    fields.at(x, gy, z, FC - 0.8, 0.18, FC - 0.8, rot, plot[0]);
    if (!lite) {
      fields.at(x, gy + 0.18, z, 1.0, 0.1, FC - 2, rot, plot[1]);              // furrow
      fields.at(x, gy, z + FC / 2 - 0.3, FC, 0.32, 0.6, rot, 0x9b7650);          // bund
    }
    const t = rnd();
    if (t < 0.04) K.neem(nature, x + cell / 2, gy, z, rnd);
    else if (t < 0.06) K.palm(nature, x + cell / 2, gy, z, rnd);
    else if (t < 0.08 && d > 40) K.haystack(nature, x, gy + 0.2, z, rnd);
    else if (t < 0.085 && d > 30) K.cow(nature, x, gy + 0.2, z, rnd() * 6, rnd);
  }
  // Mango orchard by the last sector, trees along the main road
  for (let m = 2380; m < 2620; m += 10) {
    const i = track.idx(Math.round(m / track.spacing));
    for (const s of [-1, 1]) {
      const sd = s > 0 ? track.right : track.left;
      for (let row = 0; row < 3; row++) {
        const [x, , z] = track.point(i, s * (sd.barrier[i] + 8 + row * 9 + rnd() * 2));
        if (free(x, z, 3)) { K.mango(nature, x, gy, z, rnd); take(x, z, 3.5); }
      }
    }
  }
  for (let m = 0; m < L; m += 28) {
    const i = track.idx(Math.round(m / track.spacing));
    for (const s of [-1, 1]) {
      if (rnd() < (lite ? 0.7 : 0.4)) continue;
      const sd = s > 0 ? track.right : track.left;
      const [x, , z] = track.point(i, s * (sd.barrier[i] + 4 + rnd() * 4));
      if (!free(x, z, 2.5) || (nearPit(x, z) && s === track.def.pit.side)) continue;
      const t = rnd();
      (t < 0.45 ? K.neem : t < 0.75 ? K.palm : K.bananaPlant)(nature, x, gy, z, rnd);
      take(x, z, 2.5);
    }
  }

  // ---------- canal across the fields (the road crosses on its embankment) ----------
  { const i = apex(1820);
    const f = track.frame(i);
    const water = new THREE.MeshStandardMaterial({ color: 0x3f7f86, roughness: 0.25, metalness: 0.1 });
    for (const s of [-1, 1]) {
      const sd = s > 0 ? track.right : track.left;
      const start = sd.barrier[i] + 1;
      const len = 600;
      const mx = f.cx + f.rx * s * (start + len / 2), mz = f.cz + f.rz * s * (start + len / 2);
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.3, 7), water);
      m.position.set(mx, gy - 0.05, mz); m.rotation.y = Math.atan2(-f.rz, f.rx);
      group.add(m);
      for (const e of [-1, 1]) fields.at(mx + f.tx * e * 4.2, gy, mz + f.tz * e * 4.2, len, 0.5, 1.2, Math.atan2(-f.rz, f.rx), 0x9b7650);
    }
    // stone parapets on the causeway
    for (const s of [-1, 1]) for (let k = -6; k <= 6; k++) {
      const j = track.idx(i + k);
      const sd = s > 0 ? track.right : track.left;
      houses.onTrack(track, j, s * (sd.barrier[j] + 0.6), 0.6, 1.0, 1.1, 0xbcb3a2, -0.05, true);
    }
  }

  // ---------- near hills (voxel steps) closing the valley ----------
  const hills = new BoxBatch();
  for (let a = 0; a < 70; a++) {
    const ang = a / 70 * TAU;
    const r = 900 + 260 * Math.abs(Math.sin(a * 1.7));
    const x = cx + Math.cos(ang) * r, z = cz + Math.sin(ang) * r;
    const h = 30 + 70 * Math.abs(Math.sin(a * 0.9) * Math.cos(a * 0.37));
    for (let k = 0; k < 4; k++) {
      const s = 150 - k * 32;
      hills.at(x, gy + k * h / 4, z, s, h / 4 + 0.5, s, ang, [0x7f9a55, 0x8aa35d, 0x94a965, 0xa8b07a][k]);
    }
  }
  group.add(hills.mesh(new THREE.MeshStandardMaterial({ roughness: 1 })));

  const mat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  const hm = houses.mesh(mat, false); hm.name = 'village-houses';
  const nm = nature.mesh(new THREE.MeshStandardMaterial({ roughness: 0.95 }), false);
  const fm = fields.mesh(new THREE.MeshStandardMaterial({ roughness: 1 }), false);
  group.add(hm, nm, fm);

  // Rooftop spectators: their own instanced mesh so they can jump and cheer
  if (roof.items.length) {
    const rm = roof.mesh(new THREE.MeshStandardMaterial({ roughness: 0.9 }), false);
    rm.name = 'village-roof';
    rm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    rm.userData = { figs: roofFigs, base: rm.instanceMatrix.array.slice() };
    group.add(rm);
  }
  // Chulha smoke: a few pale puffs per fire, moved by life.js (none in lite scenery)
  if (smokes.length) {
    const P = 7;
    const sm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshLambertMaterial({ color: 0xe4e0d8, transparent: true, opacity: 0.42, depthWrite: false }), smokes.length * P);
    sm.name = 'village-smoke';
    sm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    sm.userData = { sources: smokes, P };
    sm.frustumCulled = false;
    group.add(sm);
  }
}

// ---------- boundary: wooden picket fences on the earth bund ----------
function panelGeometry(variant) {
  // 2.4 m panel built from plain boxes, merged into one geometry
  const pos = [], nor = [], col = [], idx = [];
  const c = new THREE.Color();
  const box = (x, y, z, w, h, d, hex) => {
    const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y + h / 2, z);
    const p = g.attributes.position, n = g.attributes.normal, ix = g.index.array;
    const base = pos.length / 3;
    c.setHex(hex);
    for (let k = 0; k < p.count; k++) { pos.push(p.getX(k), p.getY(k), p.getZ(k)); nor.push(n.getX(k), n.getY(k), n.getZ(k)); col.push(c.r, c.g, c.b); }
    for (const v of ix) idx.push(v + base);
  };
  const woods = [[0x8f8a7f, 0x9a948a, 0x7f7a70], [0xc28a4c, 0xb97f42, 0xcc9555], [0x6b4426, 0x5e3a20, 0x7a5030]][variant];
  const rail = variant === 0 ? 0x77726a : variant === 1 ? 0xa8743a : 0x4e311b;
  box(0, 0.35, 0, 2.4, 0.12, 0.08, rail);
  box(0, 0.85, 0, 2.4, 0.12, 0.08, rail);
  const n = variant === 0 ? 7 : 8;
  for (let k = 0; k < n; k++) {
    const x = -1.1 + k * (2.2 / (n - 1));
    const h = variant === 0 ? 1.0 + ((k * 37) % 5) * 0.08 : 1.15;
    box(x, 0, 0.07, 0.14, h, 0.06, woods[k % 3]);
    if (variant > 0) box(x, h, 0.07, 0.08, 0.1, 0.06, woods[k % 3]);   // pointed tip
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

export function buildVillageFence(track, group, ctx) {
  const { SURF } = ctx;
  const lists = [[], [], []];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
  let seed = 99;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const s of [-1, 1]) {
    const sd = s > 0 ? track.right : track.left;
    let i = 0;
    while (i < track.N) {
      const j = track.idx(i + 2);
      if (sd.type[i] === SURF.PIT || sd.open[i]) { i += 2; continue; }
      const a = track.point(i, s * (sd.barrier[i] + 0.25)), b = track.point(j, s * (sd.barrier[j] + 0.25));
      const y = track.surfaceY(i, s * track.HW[i]) + 0.15;
      const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]) + Math.PI / 2;
      const zoneVariant = Math.floor(i / 260) % 3;
      if (r() < 0.025) { i += 2; continue; }        // gaps, like gates left open
      e.set(0, yaw, (r() - 0.5) * 0.07);
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3((a[0] + b[0]) / 2, y, (a[2] + b[2]) / 2), q, one);
      lists[zoneVariant].push(m4.clone());
      i += 2;
    }
  }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  lists.forEach((list, v) => {
    const im = new THREE.InstancedMesh(panelGeometry(v), mat, list.length);
    list.forEach((m, k) => im.setMatrixAt(k, m));
    im.receiveShadow = true;
    group.add(im);
  });
}

// ---------- pit lane: the village mechanic's yard ----------
export function buildMechanicShed(batch, { c, rot, y, team, B, slot }) {
  const R = rot + Math.PI / 2;
  let [x, z] = c(B + 6);
  const tin = [0x9aa5ad, 0xa9b3ba, 0x8e99a1][slot % 3];
  batch.at(x, y, z, 12.6, 4.6, 11, R, tin);                       // shed
  batch.at(x, y + 1.4, z, 12.66, 0.5, 11.06, R, 0x9a5a35);         // rust band
  for (let k = 0; k < 4; k++) batch.at(x, y + 4.6 + k * 0.14, z, 13.6, 0.14, 12.4 - k * 2.6, R, k & 1 ? 0xb3bcc2 : 0x99a3aa);
  [x, z] = c(B - 0.1);
  batch.at(x, y, z, 9, 3.6, 0.3, R, 0x2b2b2b);                    // open front (dark)
  [x, z] = c(B - 0.2);
  batch.at(x, y + 3.7, z, 7, 0.9, 0.25, R, team.primary);          // hand-painted board
  batch.at(x, y + 3.95, z, 4.4, 0.4, 0.3, R, team.accent === 0x14161a ? 0xf4f4f4 : team.accent);
  // tyre stack and an oil drum by the door
  const [tx, tz] = c(B + 0.8);
  const off = [Math.cos(rot) * 5.5, -Math.sin(rot) * 5.5];
  for (let k = 0; k < 4; k++) batch.at(tx + off[0], y + k * 0.32, tz + off[1], 0.75, 0.3, 0.75, k * 0.4, 0x1b1b1d);
  batch.at(tx - off[0], y, tz - off[1], 0.7, 1.0, 0.7, 0, team.primary);
  if (slot === 9) {   // tea stall at the end of the yard
    [x, z] = c(B + 6);
    const along = [Math.cos(rot) * 10, -Math.sin(rot) * 10];
    batch.at(x + along[0], y, z + along[1], 3, 2.4, 2.4, R, 0xd9472f);
    batch.at(x + along[0], y + 2.4, z + along[1], 3.8, 0.15, 3.2, R, 0xf2a516);
  }
}
