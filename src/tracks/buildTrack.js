// Builds the visible circuit from a Track lookup table. Everything is
// generated, so a new track is just a list of control points.
// Draw calls are kept low: one ribbon mesh for surfaces and walls, and
// instanced meshes for decor (trees, hills, garages, decals).
import * as THREE from 'three';
import { SURF } from './Track.js';
import { VoxelGrid } from '../voxel/VoxelGrid.js';
import { TEAMS } from '../cars/teams.js';

const STEP = 3; // ribbon resolution in samples (~3 m)

const hash = (a, b) => {
  const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return h - Math.floor(h);
};
const col = new THREE.Color();
const SPONSORS = [0x1b3a8a, 0xd8262b, 0x15171a, 0x0e7c66, 0xf2c014, 0xf4f4f4, 0x6a2bd1];

function runoffColor(type, i, c, look) {
  const chk = (Math.floor(i / 4) + c) & 1;
  if (look?.runoff) return look.runoff(type, chk);
  switch (type) {
    case SURF.GRAVEL: return chk ? 0xd8c38c : 0xcfb982;
    case SURF.TARMAC: return chk ? 0x5b6066 : 0x575b61;
    case SURF.PIT: return 0x4a4e54;
    default: return chk ? 0x5aa43f : 0x539c3a;
  }
}

// ---------- ribbon: road, kerbs, run-off, walls, embankments ----------
function buildRibbon(track) {
  const { N } = track;
  const outPt = (i, s, d) => [track.X[i] - track.TZ[i] * s * d, track.Z[i] + track.TX[i] * s * d];
  const pos = [], cols = [];
  const rows = [];
  const samples = [];
  for (let i = 0; i < N; i += STEP) samples.push(i);
  samples.push(0);

  const sections = (i) => {
    const out = [];
    for (const s of [-1, 1]) {
      const sd = s > 0 ? track.right : track.left;
      const L = track.def.look || {};   // optional per-track look (bonus modules)
      const hw = track.HW[i], kw = sd.kw[i], B = sd.barrier[i], type = sd.type[i];
      const yC = track.Y[i];
      const yE = track.surfaceY(i, s * hw);
      const kH = kw > 0 ? 0.12 : 0;
      const pit = type === SURF.PIT;
      const open = pit && sd.open[i];
      const oval = track.def.style === 'oval';
      const H = open ? 0.12 : pit ? (L.pitWallH ?? 1.0) : L.barrierH !== undefined ? L.barrierH : oval && s > 0 ? 1.3 : 1.1;
      const slopeW = pit ? 16 : track.def.style === 'street' ? 1.5 : 20;
      const yOut = pit ? yE - 0.08 : track.def.theme.terrain ? Math.min(yE - 0.3, terrainField(track)(...outPt(i, s, B + 0.5 + slopeW))) : track.groundY;
      const block = Math.floor(i / STEP);
      const road = L.road || [0x3d4046, 0x404349, 0x393c41];
      const asph = (c) => { const v = hash(block, c * 7 + s); return v < 0.33 ? road[0] : v < 0.66 ? road[1] : road[2]; };
      const kerbs = L.kerb || [0xd8262b, 0xf4f4f4];
      const kerbC = kw > 0 ? ((block & 1) ? kerbs[0] : kerbs[1]) : (L.edgeDark ?? 0x2b2d31);
      const sp = SPONSORS[Math.floor(block / 4 + (s > 0 ? 3 : 0)) % SPONSORS.length];
      const face = open ? 0xf4f4f4 : type === SURF.GRAVEL ? ((block & 1) ? 0x1c1d20 : 0xd8262b)
        : pit ? 0xcfd3d8 : oval && s > 0 ? ((block & 3) === 0 ? 0x1b3a8a : 0xe8eaee)
        : track.def.style === 'street' ? ((block % 6) === 0 ? 0xf4f4f4 : 0x2c2a6b) : sp;
      let top = pit || (oval && s > 0) ? 0xb9bec4 : 0xf4f4f4;
      let face2 = face;
      if (L.barrier && !(pit && !open)) { face2 = L.barrier[0]; top = L.barrier[1]; }
      const slopeC = pit ? 0x45494f : track.def.theme.slope;
      // [d, y, colour of quad from this point to the next]
      const pts = [
        [0, yC, asph(0)],
        [hw * 0.35, null, asph(1)],
        [hw * 0.7, null, asph(2)],
        [hw - 0.45, null, L.edgeLine ?? 0xf2f2f2],
        [hw, yE, L.edgeDark ?? 0x1e2024],
        [hw, yE + kH, kerbC],
        [hw + kw, yE + kH, L.edgeDark ?? 0x1e2024],
        [hw + kw, yE - 0.08, runoffColor(type, i, s, L)],
        [B, yE - 0.08, face2],
        [B, yE + H, top],
        [B + 0.5, yE + H, L.barrier && !(pit && !open) ? L.barrier[1] : 0x8b9096],
        [B + 0.5, yE - 0.08, slopeC],
        [B + 0.5 + slopeW, yOut, slopeC],
      ];
      for (const p of pts) if (p[1] === null) p[1] = track.surfaceY(i, s * p[0]);
      out.push(pts.map(([d, y, c]) => ({ d: d * s, y, c })));
    }
    // left side runs outward from centre; flip it so the row goes left->right
    const left = out[0].slice().reverse();
    // colour of quad belongs to inner point; after reversing, shift colours
    const lcols = out[0].map((p) => p.c);
    for (let k = 0; k < left.length - 1; k++) left[k] = { ...left[k], c: lcols[left.length - 2 - k] };
    left[left.length - 1] = { ...left[left.length - 1], c: out[1][0].c };
    return left.concat(out[1].slice(1));
  };

  for (const i of samples) {
    const sec = sections(i);
    rows.push(sec.map((p) => {
      const tz = track.TZ[i], tx = track.TX[i];
      return { x: track.X[i] - tz * p.d, y: p.y, z: track.Z[i] + tx * p.d, c: p.c };
    }));
  }

  const push = (p, c) => { pos.push(p.x, p.y, p.z); col.setHex(c); cols.push(col.r, col.g, col.b); };
  for (let r = 0; r < rows.length - 1; r++) {
    const A = rows[r], B = rows[r + 1];
    for (let k = 0; k < A.length - 1; k++) {
      const c = A[k].c;
      push(A[k], c); push(B[k], c); push(B[k + 1], c);
      push(A[k], c); push(B[k + 1], c); push(A[k + 1], c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide, flatShading: true,
  }));
  m.receiveShadow = true;
  m.name = 'ribbon';
  return m;
}

// Catch fence above the outer wall of the bowl
function buildFence(track, sides = [1], base = 1.3, height = 4) {
  const pos = [];
  for (const s of sides) for (let i = 0; i < track.N; i += STEP) {
    const j = (i + STEP) % track.N;
    const sd = s > 0 ? track.right : track.left;
    if (sd.type[i] === SURF.PIT && !sd.open[i]) continue;
    const a = track.point(i, s * (sd.barrier[i] + 0.25)), b = track.point(j, s * (sd.barrier[j] + 0.25));
    const ya = track.surfaceY(i, s * track.HW[i]) + base, yb = track.surfaceY(j, s * track.HW[j]) + base;
    pos.push(a[0], ya, a[2], b[0], yb, b[2], b[0], yb + height, b[2], a[0], ya, a[2], b[0], yb + height, b[2], a[0], ya + height, a[2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({
    color: 0xc9d3dc, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false,
  }));
}

// ---------- instanced boxes oriented to the track frame ----------
class BoxBatch {
  constructor() { this.items = []; }
  // i: sample, d: lateral, w: width (lateral), h: height, l: length (along), lift above surface
  onTrack(track, i, d, w, h, l, color, lift = 0, flat = false) {
    const f = track.frame(i);
    const b = flat ? 0 : f.bank;
    const R = new THREE.Vector3(f.rx * Math.cos(b), Math.sin(b), f.rz * Math.cos(b));
    const U = flat ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(f.nx, f.ny, f.nz);
    const Z = new THREE.Vector3().crossVectors(R, U);
    const y = (flat ? track.surfaceY(i, d) : track.surfaceY(i, d)) + lift + h / 2;
    const p = new THREE.Vector3(f.cx + f.rx * d, y, f.cz + f.rz * d);
    const m = new THREE.Matrix4().makeBasis(R, U, Z).scale(new THREE.Vector3(w, h, l)).setPosition(p);
    this.items.push([m, color]);
  }
  at(x, y, z, w, h, l, rotY, color) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y + h / 2, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY), new THREE.Vector3(w, h, l));
    this.items.push([m, color]);
  }
  mesh(material, shadows = false) {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, this.items.length);
    this.items.forEach(([m, c], k) => { im.setMatrixAt(k, m); im.setColorAt(k, col.setHex(c)); });
    im.castShadow = shadows; im.receiveShadow = true;
    return im;
  }
}

function mergeGeometries(list) {
  let vCount = 0;
  for (const g of list) vCount += g.attributes.position.count;
  const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), colA = new Float32Array(vCount * 3);
  const idx = [];
  let off = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, off * 3);
    nor.set(g.attributes.normal.array, off * 3);
    colA.set(g.attributes.color.array, off * 3);
    for (const v of g.index.array) idx.push(v + off);
    off += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(colA, 3));
  out.setIndex(idx);
  return out;
}

const SEAT = [0xd8262b, 0x1e9fe6, 0xf2c014, 0xf4f4f4, 0x1fd15a, 0xff7a12, 0x3a1fb8];

// Grandstands are built in 20 m sections so they follow the track's curve.
function buildStands(track) {
  const geoms = [];
  const standSections = [];
  let standIdx = -1;
  for (const st of track.def.stands || []) {
    standIdx++;
    const s = st.side, sections = Math.max(1, Math.round(st.len / 20));
    for (let k = 0; k < sections; k++) {
      const meters = st.at + (k - (sections - 1) / 2) * 20;
      const i = track.idx(Math.round(meters / track.spacing));
      const sd = s > 0 ? track.right : track.left;
      if (sd.type[i] === SURF.PIT) continue;
      const g = new VoxelGrid();
      const yEdge = track.surfaceY(i, s * track.HW[i]);
      const base = Math.max(2, Math.ceil(yEdge - track.groundY + 1.6));
      const SL = track.def.look?.stand;
      const rows = SL?.rows ?? 12;
      const topY = base + Math.floor(rows * 0.9) + 1;
      for (let a = -10; a < 10; a++) {
        for (let r = 0; r < rows; r++) {
          const h = base + Math.floor(r * 0.9);
          for (let y = 0; y < h; y++) g.set(r, y, a, SL ? ((y + a) % 4 === 0 ? SL.post : SL.frame) : 0x9ea3aa);
          g.set(r, h, a, SL ? ((r + a) & 1 ? SL.seat[0] : SL.seat[1]) : (r + a) & 1 ? 0x2f3a52 : 0x34405a);
        }
        if (SL && SL.roof === false) continue;
        for (let y = topY; y < topY + 4; y++) g.set(rows, y, a, SL?.back ?? 0x6c7178);   // back wall
        g.box(0, rows + 1, topY + 4, topY + 4, a, a, SL?.roofC ?? 0xe8eaee);              // roof
        if ((a + 10) % 5 === 0) g.box(0, 0, base + 1, topY + 3, a, a, SL?.post ?? 0x7a8088); // roof posts
      }
      if (!SL || SL.roof !== false) g.box(0, 0, topY + 5, topY + 5, -10, 9, SL?.band ?? 0x1b3a8a);                    // roof edge band
      const geo = g.toGeometry(1, [0, 0, 0], 0.02);
      const f = track.frame(i);
      const d = s * (sd.barrier[i] + 3);
      const theta = Math.atan2(-s * f.tx, -s * f.tz);
      const m = new THREE.Matrix4().makeRotationY(theta).setPosition(f.cx + f.rx * d, track.groundY, f.cz + f.rz * d);
      geo.applyMatrix4(m);
      geoms.push(geo);
      // Seat positions (world) for the crowd: rows face the track (-x local)
      const seats = [];
      const v = new THREE.Vector3();
      for (let a = -10; a < 10; a++) for (let r = 0; r < rows; r++) {
        const h = base + Math.floor(r * 0.9);
        v.set(r + 0.5, h + 1, a + 0.5).applyMatrix4(m);
        seats.push(v.x, v.y, v.z, a + 10, r);
      }
      standSections.push({ seats, yaw: theta - Math.PI / 2, stand: standIdx, k, center: new THREE.Vector3(0.5 * rows, base, 0).applyMatrix4(m), meters });
    }
  }
  if (!geoms.length) return null;
  const mesh = new THREE.Mesh(mergeGeometries(geoms), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  mesh.receiveShadow = true;
  return { mesh, sections: standSections };
}

// ---------- start/finish: gantry, lights, checker line, grid boxes ----------
function buildStart(track, batch, glow) {
  const i = 0, hw = track.HW[0];
  const f = track.frame(i);
  // Checkered line
  for (let c = 0; c < Math.ceil(hw * 2); c++) for (let r = 0; r < 2; r++) {
    batch.onTrack(track, track.idx(i + r), -hw + c + 0.5, 1, 0.02, 1, (c + r) & 1 ? 0x111111 : 0xf4f4f4, 0.01);
  }
  // Grid boxes
  for (let slot = 0; slot < 20; slot++) {
    const p = track.startPose(slot);
    const j = track.idx(p.i + Math.round(2 / track.spacing));
    batch.onTrack(track, j, p.d, 2.6, 0.02, 0.25, 0xf4f4f4, 0.01);
    batch.onTrack(track, track.idx(j - 1), p.d - 1.3, 0.2, 0.02, 1.4, 0xf4f4f4, 0.01);
    batch.onTrack(track, track.idx(j - 1), p.d + 1.3, 0.2, 0.02, 1.4, 0xf4f4f4, 0.01);
  }
  // Gantry: two pillars and a beam (the pit side pillar stands beyond the pit lane)
  const spanR = track.right.open[0] ? track.right.barrier[0] + 17 : hw + 3;
  const spanL = track.left.open[0] ? track.left.barrier[0] + 17 : hw + 3;
  const span = hw + 3;
  const rot = Math.atan2(f.tx, f.tz);
  batch.at(f.cx + f.rx * spanR, f.cy, f.cz + f.rz * spanR, 1, 8.5, 1, rot, 0x2b2e33);
  batch.at(f.cx - f.rx * spanL, f.cy, f.cz - f.rz * spanL, 1, 8.5, 1, rot, 0x2b2e33);
  const mid = (spanR - spanL) / 2, width = spanR + spanL + 1;
  batch.at(f.cx + f.rx * mid, f.cy + 7.2, f.cz + f.rz * mid, 0.8, 1.3, width, rot + Math.PI / 2, 0x1b3a8a);
  batch.at(f.cx + f.rx * mid - f.tx * 0.1, f.cy + 8.5, f.cz + f.rz * mid - f.tz * 0.1, 0.9, 0.4, width, rot + Math.PI / 2, 0xf4f4f4);
  // Five light pods, two lamps each; lamps are kept for the race start sequence
  const lamps = [];
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x220404, emissive: 0xff1a1a, emissiveIntensity: 0 });
  for (let k = 0; k < 5; k++) {
    const off = (k - 2) * 1.6;
    batch.at(f.cx + f.rx * off - f.tx * 0.6, f.cy + 5.4, f.cz + f.rz * off - f.tz * 0.6, 1.1, 1.8, 0.5, rot, 0x111214);
    const pod = [];
    for (const dy of [6.6, 5.9]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.45, 0.2), lampMat.clone());
      lamp.position.set(f.cx + f.rx * off - f.tx * 0.9, f.cy + dy, f.cz + f.rz * off - f.tz * 0.9);
      lamp.rotation.y = rot;
      glow.add(lamp); pod.push(lamp);
    }
    lamps.push(pod);
  }
  return lamps;
}

// ---------- pit garages ----------
function buildGarages(track, batch) {
  const pit = track.def.pit;
  if (!pit) return;
  const s = pit.side;
  const sd = s > 0 ? track.right : track.left;
  let t = 0;
  for (let m = pit.from + 6; m <= pit.to - 6; m += 14) {
    const i = track.idx(Math.round(m / track.spacing));
    const f = track.frame(i);
    const B = sd.barrier[i] + 0.5 + 16;
    const rot = Math.atan2(f.tx, f.tz);
    const y = track.surfaceY(i, s * track.HW[i]) - 0.08;
    const c = (dd) => [f.cx + f.rx * dd * s, f.cz + f.rz * dd * s];
    const team = TEAMS[t++ % TEAMS.length];
    if (track.def.buildGarage) { track.def.buildGarage(batch, { c, rot, y, team, B, slot: t - 1 }); continue; }
    let [x, z] = c(B + 7);
    batch.at(x, y, z, 13.6, 7, 14, rot + Math.PI / 2, 0xd4d7dc);       // garage body
    [x, z] = c(B - 0.1);
    batch.at(x, y, z, 10.5, 5, 0.4, rot + Math.PI / 2, team.primary);  // door / team panel
    [x, z] = c(B - 0.15);
    batch.at(x, y + 5.4, z, 13.6, 1, 0.5, rot + Math.PI / 2, team.accent === 0x14161a ? 0xf4f4f4 : team.accent);
    [x, z] = c(B + 7);
    batch.at(x, y + 7, z, 13.8, 0.6, 14.4, rot + Math.PI / 2, 0x2b2e33); // roof
  }
  // Pit entry and exit: white lines marking the road off the track
  for (const [a, b] of [[pit.entry, pit.from], [pit.to, pit.exit]]) {
    for (let m = a; m <= b; m += 3) {
      const i = track.idx(Math.round(m / track.spacing));
      batch.onTrack(track, i, s * (track.HW[i] + 0.6), 0.25, 0.02, 1.8, 0xf4f4f4, 0.0, true);
    }
  }
  // Speed-limit boards at both ends of the lane
  for (const m of [pit.from - 4, pit.to + 4]) {
    const i = track.idx(Math.round(m / track.spacing));
    const f = track.frame(i);
    const dd = s * (track.HW[i] + 2.2 + 0.5 + 15.5);
    const y = track.surfaceY(i, s * track.HW[i]);
    const rot = Math.atan2(f.tx, f.tz);
    batch.at(f.cx + f.rx * dd, y, f.cz + f.rz * dd, 0.2, 2.6, 0.2, rot, 0x6a7078);
    batch.at(f.cx + f.rx * dd, y + 2.4, f.cz + f.rz * dd, 0.25, 1.4, 1.4, rot, 0xd8262b);
    batch.at(f.cx + f.rx * dd, y + 2.55, f.cz + f.rz * dd, 0.3, 1.1, 1.1, rot, 0xf4f4f4);
  }
  // Pit lane centre line
  for (let m = pit.from; m <= pit.to; m += 3) {
    const i = track.idx(Math.round(m / track.spacing));
    batch.onTrack(track, i, s * (sd.barrier[i] + 0.5 + 8), 0.25, 0.02, 1.5, 0xf4f4f4, -0.06, true);
  }
}

// ---------- scenery ----------
// Height of the land around a track that asks for terrain (theme.terrain):
// follows the nearby track height (inverse-distance weighted), easing down to
// the base ground far away, so hill circuits sit in hills, not on embankments.
export function terrainField(track) {
  if (track._terrain) return track._terrain;
  const pts = [];
  for (let i = 0; i < track.N; i += 8) pts.push([track.X[i], track.Z[i], track.Y[i]]);
  const base = track.groundY;
  const f = (x, z) => {
    let w = 0, s = 0, dmin = Infinity;
    for (const [px, pz, py] of pts) {
      const d2 = (px - x) ** 2 + (pz - z) ** 2;
      dmin = Math.min(dmin, d2);
      const k = 1 / (d2 * d2 + 1);
      w += k; s += k * py;
    }
    const near = s / w - 0.9;
    const t = Math.min(1, Math.max(0, (Math.sqrt(dmin) - 60) / 260));
    return near + (base + 2 + 10 * noise2(x * 0.7, z * 0.7) - near) * t * t * (3 - 2 * t);
  };
  track._terrain = f;
  return f;
}

function distanceField(track) {
  const pts = [];
  for (let i = 0; i < track.N; i += 6) pts.push([track.X[i], track.Z[i], Math.max(track.left.barrier[i], track.right.barrier[i])]);
  return (x, z) => {
    let best = Infinity;
    for (const [px, pz, b] of pts) { const d = Math.hypot(px - x, pz - z) - b; if (d < best) best = d; }
    return best;
  };
}

function treeGeometry() {
  const g = new VoxelGrid();
  g.box(0, 0, 0, 5, 0, 0, 0x6b4a2b);
  const leaf = [0x2f7a32, 0x3a8a3a, 0x276b2b];
  const layers = [[3, 6, 7], [2, 8, 9], [1, 10, 10]];
  for (const [r, y0, y1] of layers) for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) {
    if (Math.abs(x) + Math.abs(z) > r + 1) continue;
    for (let y = y0; y <= y1; y++) g.set(x, y, z, leaf[(x * 3 + z * 5 + y) & 1 ? 0 : (y & 1) + 1]);
  }
  return g.toGeometry(0.6, [0, 0, 0], 0.05);
}

function noise2(x, z) {
  const s = Math.sin, c = Math.cos;
  return (s(x * 0.011) * c(z * 0.013) + 0.6 * s(x * 0.027 + 1.3) * s(z * 0.021 + 0.7) + 0.3 * c(x * 0.05 - z * 0.043)) / 1.9;
}

function buildScenery(track, group, lite = false) {
  const theme = track.def.theme;
  const dist = distanceField(track);
  const R = track.radius;
  let cx = 0, cz = 0;
  for (let i = 0; i < track.N; i++) { cx += track.X[i]; cz += track.Z[i]; }
  cx /= track.N; cz /= track.N;
  const seaEdge = theme.sea ? -90 : -Infinity;
  const pitSide = track.def.pit;
  const pitPts = [];
  if (pitSide) for (let m = pitSide.from - 40; m <= pitSide.to + 40; m += 10) {
    const i = track.idx(Math.round(m / track.spacing));
    pitPts.push([track.X[i], track.Z[i]]);
  }
  const nearPit = (x, z) => pitPts.some(([px, pz]) => Math.hypot(px - x, pz - z) < 70);

  // Ground plane with a nearest-filtered tile texture (voxel tiles, 4 m each)
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const cx2 = cv.getContext('2d');
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const v = hash(x, y);
    cx2.fillStyle = '#' + new THREE.Color(theme.ground[(x + y) & 1]).multiplyScalar(0.94 + v * 0.1).getHexString();
    cx2.fillRect(x, y, 1, 1);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestMipmapLinearFilter;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(5000 / 256, 5000 / 256);
  tex.colorSpace = THREE.SRGBColorSpace;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(cx, track.groundY - 0.02, cz);
  ground.receiveShadow = true;
  group.add(ground);

  const rnd = (() => { let a = 1234567; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })();
  if (track.def.buildScenery) track.def.buildScenery(track, group, { dist, rnd, nearPit, BoxBatch, VoxelGrid, SURF, lite, buildMountains: theme.mountains !== false });
  else if (track.def.style === 'street') buildTown(track, group, dist, rnd, lite);
  else if (theme.forest) buildForest(track, group, dist, rnd, lite, nearPit);
  else {
  if (theme.sea) {
    const sand = new THREE.Mesh(new THREE.PlaneGeometry(150, 5000), new THREE.MeshStandardMaterial({ color: 0xe6d29a, roughness: 1 }));
    sand.rotation.x = -Math.PI / 2; sand.position.set(seaEdge - 75, track.groundY + 0.03, cz);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(3000, 5000), new THREE.MeshStandardMaterial({ color: 0x1f7fb0, roughness: 0.25, metalness: 0.1 }));
    sea.rotation.x = -Math.PI / 2; sea.position.set(seaEdge - 150 - 1500, track.groundY + 0.06, cz);
    const surf = new THREE.Mesh(new THREE.PlaneGeometry(6, 5000), new THREE.MeshBasicMaterial({ color: 0xeaf6ff }));
    surf.rotation.x = -Math.PI / 2; surf.position.set(seaEdge - 152, track.groundY + 0.08, cz);
    group.add(sand, sea, surf);
  }

  // Inside-the-loop test (keeps the infield clean of dunes)
  const poly = [];
  for (let i = 0; i < track.N; i += 10) poly.push([track.X[i], track.Z[i]]);
  const inside = (x, z) => {
    let c = false;
    for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
      const [xa, za] = poly[a], [xb, zb] = poly[b];
      if ((za > z) !== (zb > z) && x < (xb - xa) * (z - za) / (zb - za) + xa) c = !c;
    }
    return c;
  };

  // Dunes / hills: stacked voxel columns in a ring outside the circuit
  const hills = new BoxBatch();
  const cell = 9;
  for (let x = cx - R - 500; x < cx + R + 500; x += cell) for (let z = cz - R - 500; z < cz + R + 500; z += cell) {
    if (x < seaEdge - 60) continue;
    const r = Math.hypot(x - cx, z - cz);
    if (r < R * 0.2 || inside(x, z)) continue;
    const n = noise2(x, z);
    if (n < 0.15) continue;
    const dd = dist(x, z);
    if (dd < 45 || nearPit(x, z)) continue;
    const ramp = Math.min(1, (dd - 45) / 120);
    const h = Math.round(n * 30 * ramp / 3) * 3;
    if (h < 3) continue;
    const c = theme.hills[h > 15 ? 2 : h > 8 ? 1 : 0];
    hills.at(x, track.groundY, z, cell, h, cell, 0, c);
  }
  group.add(hills.mesh(new THREE.MeshStandardMaterial({ roughness: 1 })));

  // Trees
  const treeGeo = treeGeometry();
  const spots = [];
  let tries = 0;
  while (spots.length < (lite ? 300 : 650) && tries < 20000) {
    tries++;
    const x = cx + (rnd() * 2 - 1) * (R + 260), z = cz + (rnd() * 2 - 1) * (R + 260);
    if (x < seaEdge - 20) continue;
    const dd = dist(x, z);
    if (dd < 10 || nearPit(x, z)) continue;
    if (noise2(x, z) > 0.12 && dd > 45 && !inside(x, z)) continue; // not on top of dunes
    if (track.def.style === 'oval' && inside(x, z) && rnd() < 0.7) continue; // sparse infield
    spots.push([x, z]);
  }
  const trees = new THREE.InstancedMesh(treeGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), spots.length);
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  spots.forEach(([x, z], k) => {
    const sc = 0.8 + rnd() * 0.6;
    q.setFromAxisAngle(up, Math.floor(rnd() * 4) * Math.PI / 2);
    trees.setMatrixAt(k, new THREE.Matrix4().compose(new THREE.Vector3(x, track.groundY, z), q, new THREE.Vector3(sc, sc, sc)));
  });
  trees.castShadow = false;
  group.add(trees);
  }

  // Distant voxel mountains to close the horizon
  const mts = new BoxBatch();
  for (let a = 0; a < 90; a++) {
    const ang = a / 90 * Math.PI * 2;
    const x = cx + Math.cos(ang) * 2100, z = cz + Math.sin(ang) * 2100;
    if (x < seaEdge - 200) continue;
    const h = 90 + 140 * Math.abs(Math.sin(a * 0.7) * Math.cos(a * 0.23));
    const MC = theme.mountainColors || [0x7f95a8, 0x8aa0b2, 0xdfe8ef];
    mts.at(x, track.groundY, z, 160, h, 160, ang, a & 1 ? MC[0] : MC[1]);
    mts.at(x, track.groundY + h, z, 90, h * 0.35, 90, ang, MC[2]);
  }
  group.add(mts.mesh(new THREE.MeshBasicMaterial({ fog: true })));

  // Voxel clouds: flat stacked slabs high above the circuit
  const clouds = new BoxBatch();
  for (let k = 0; k < (lite ? 20 : 40); k++) {
    const a = rnd() * Math.PI * 2, r = 300 + rnd() * 1500;
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, y = 260 + rnd() * 160;
    const w = 60 + rnd() * 90, l = 40 + rnd() * 70;
    clouds.at(x, y, z, w, 14, l, 0, 0xffffff);
    clouds.at(x + w * 0.15, y + 14, z - l * 0.1, w * 0.6, 12, l * 0.6, 0, 0xffffff);
    clouds.at(x - w * 0.2, y - 6, z + l * 0.15, w * 0.7, 6, l * 0.5, 0, 0xe9eef3);
  }
  const cloudMesh = clouds.mesh(new THREE.MeshBasicMaterial({ fog: false, transparent: true, opacity: 0.92 }));
  cloudMesh.name = 'clouds';
  group.add(cloudMesh);
}

function buildSky(theme) {
  const g = new THREE.SphereGeometry(3000, 24, 12);
  const cTop = new THREE.Color(theme.sky[0]), cHor = new THREE.Color(theme.sky[1]);
  const cols = [];
  const p = g.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const t = Math.max(0, p.getY(k) / 3000);
    const c = cHor.clone().lerp(cTop, Math.pow(t, 0.6));
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  m.renderOrder = -1;
  return m;
}

// Marshal posts every ~300 m on the outside, each with a hidden yellow flag
function buildMarshals(track, group) {
  const posts = [];
  const batch = new BoxBatch();
  const flagMat = new THREE.MeshBasicMaterial({ color: 0xffd400, side: THREE.DoubleSide });
  for (let m = 150; m < track.length - 100; m += 300) {
    const i = track.idx(Math.round(m / track.spacing));
    // outside of the corner if there is one, else the side without the pit lane
    const pitSide = track.def.pit?.side ?? 0;
    let s = track.K[i] > 0 ? 1 : track.K[i] < 0 ? -1 : -pitSide || 1;
    let sd = s > 0 ? track.right : track.left;
    if (sd.type[i] === SURF.PIT) { s = -s; sd = s > 0 ? track.right : track.left; }
    const f = track.frame(i);
    const d = s * (sd.barrier[i] + 2.2);
    const y = track.surfaceY(i, s * track.HW[i]);
    const x = f.cx + f.rx * d, z = f.cz + f.rz * d;
    const rot = Math.atan2(f.tx, f.tz);
    batch.at(x, y, z, 1.6, 2.2, 1.6, rot, 0xff7a12);                 // post
    batch.at(x, y + 2.2, z, 1.9, 0.3, 1.9, rot, 0xf4f4f4);           // roof
    batch.at(x - f.rx * s * 1.4, y, z - f.rz * s * 1.4, 0.45, 1.7, 0.35, rot, 0xff7a12); // marshal
    batch.at(x - f.rx * s * 1.4, y + 1.7, z - f.rz * s * 1.4, 0.32, 0.3, 0.32, rot, 0xf4f4f4);
    const flag = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.6, 0.05), new THREE.MeshBasicMaterial({ color: 0xcccccc }));
    pole.position.y = 0.8;
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), flagMat);
    cloth.position.set(0.45, 1.3, 0);
    flag.add(pole, cloth);
    flag.position.set(x - f.rx * s * 1.4, y + 1.2, z - f.rz * s * 1.4);
    flag.rotation.y = rot;
    flag.visible = false;
    group.add(flag);
    posts.push({ i, m, flag, cloth, active: 0 });
  }
  group.add(batch.mesh(new THREE.MeshStandardMaterial({ roughness: 0.8 })));
  return posts;
}

export function buildTrack(track, opts = {}) {
  const lite = !!opts.lite;   // lighter scenery for slower devices (graphics governor)
  const group = new THREE.Group();
  group.add(buildRibbon(track));
  if (track.def.style === 'oval') group.add(buildFence(track));
  if (track.def.style === 'street') group.add(buildFence(track, [-1, 1], 1.1, 3.2));

  const batch = new BoxBatch();
  const glow = new THREE.Group();
  const lamps = buildStart(track, batch, glow);
  buildGarages(track, batch);
  group.add(batch.mesh(new THREE.MeshStandardMaterial({ roughness: 0.7 }), false));
  group.add(glow);

  const stands = buildStands(track);
  if (stands) group.add(stands.mesh);
  buildScenery(track, group, lite);
  // Bonus modules can add their own boundary visuals (physics barrier line is unchanged)
  if (track.def.buildBoundary) track.def.buildBoundary(track, group, { BoxBatch, VoxelGrid, SURF });

  const sky = buildSky(track.def.theme);
  const ribbon = group.getObjectByName('ribbon');
  const clouds = group.getObjectByName('clouds');
  const marshals = buildMarshals(track, group);
  return { group, sky, lamps, ribbon, clouds, stands: stands ? stands.sections : [], marshals };
}

// ---------- street circuit: harbour, town on the hill, tunnel, palms ----------
function palmGeometry() {
  const g = new VoxelGrid();
  for (let y = 0; y < 14; y++) g.set(y > 9 ? 1 : 0, y, 0, 0x8a6a45);
  const leaf = [0x2f8a3a, 0x3a9a40];
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    for (let k = 1; k <= 4; k++) g.set(1 + dx * k, 14 - Math.floor(k * k / 6), dz * k, leaf[k & 1]);
  }
  g.set(1, 14, 0, leaf[0]);
  return g.toGeometry(0.45, [0, 0, 0], 0.03);
}

function yachtGeometry(c) {
  const g = new VoxelGrid();
  for (let x = -9; x <= 9; x++) {
    const w = x > 5 ? 9 - x : 3;
    for (let z = -w; z <= w; z++) { g.set(x, 0, z, 0x1d2c4a); g.set(x, 1, z, 0xf4f4f4); g.set(x, 2, z, 0xf4f4f4); }
  }
  g.box(-6, 2, 3, 4, -2, 2, c);
  g.box(-5, 1, 5, 5, -2, 2, 0x26313f);
  for (let y = 3; y < 16; y++) g.set(-1, y, 0, 0xdedede);
  return g.toGeometry(0.5, [0, 0, 0], 0.02);
}

function buildTown(track, group, dist, rnd, lite = false) {
  const def = track.def, theme = def.theme;
  const edge = theme.harbour?.edge ?? -60;
  const gy = track.groundY;
  // nearest track height for a point (town climbs with the circuit)
  const pts = [];
  for (let i = 0; i < track.N; i += 6) pts.push([track.X[i], track.Z[i], track.Y[i]]);
  const hillY = (x, z) => {
    let w = 0, s = 0;
    for (const [px, pz, py] of pts) { const d2 = (px - x) ** 2 + (pz - z) ** 2 + 400; const k = 1 / (d2 * d2); w += k; s += k * py; }
    return s / w;
  };
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < track.N; i++) { minX = Math.min(minX, track.X[i]); maxX = Math.max(maxX, track.X[i]); minZ = Math.min(minZ, track.Z[i]); maxZ = Math.max(maxZ, track.Z[i]); }

  // Harbour water, quay wall, yachts
  const water = new THREE.Mesh(new THREE.PlaneGeometry(3000, 5000), new THREE.MeshStandardMaterial({ color: 0x1f6f9a, roughness: 0.2, metalness: 0.15 }));
  water.rotation.x = -Math.PI / 2; water.position.set(edge - 1500, gy - 1.2, (minZ + maxZ) / 2);
  group.add(water);
  const quay = new BoxBatch();
  quay.at(edge + 1, gy - 1.4, (minZ + maxZ) / 2, 2, 1.45, maxZ - minZ + 400, 0, 0xcbbd9f);
  for (let z = minZ - 200; z < maxZ + 200; z += 18) quay.at(edge + 1.2, gy, z, 0.6, 0.6, 0.6, 0, 0x2a2a2a);   // bollards
  // pontoons into the harbour
  for (let z = minZ - 120; z < maxZ + 160; z += 70) quay.at(edge - 40, gy - 0.9, z, 80, 0.4, 3, 0, 0xb59a72);
  group.add(quay.mesh(new THREE.MeshStandardMaterial({ roughness: 0.9 })));
  const hullCols = [0x1b3a8a, 0x26313f, 0x8a1b1b, 0x0e7c66, 0xc9a227];
  for (let v = 0; v < hullCols.length; v++) {
    const boats = [];
    for (let z = minZ - 110 + v * 14; z < maxZ + 150; z += 70) for (const side of [-1, 1]) if (rnd() < 0.8) boats.push([edge - 12 - rnd() * 60, z + side * 9]);
    const im = new THREE.InstancedMesh(yachtGeometry(hullCols[v]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), boats.length);
    boats.forEach(([x, z], k) => im.setMatrixAt(k, new THREE.Matrix4().compose(new THREE.Vector3(x, gy - 1.25, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2), new THREE.Vector3(1, 1, 1))));
    group.add(im);
  }

  // Keep-outs: grandstands and the pit buildings
  const keep = [];
  for (const st of def.stands || []) for (let m = st.at - st.len / 2 - 10; m <= st.at + st.len / 2 + 10; m += 8) {
    const i = track.idx(Math.round(m / track.spacing));
    keep.push(track.point(i, st.side * (track.HW[i] + 16)));
  }
  if (def.pit) for (let m = def.pit.from - 30; m <= def.pit.to + 30; m += 8) {
    const i = track.idx(Math.round(m / track.spacing));
    keep.push(track.point(i, def.pit.side * (track.HW[i] + 24)));
  }
  const blocked = (x, z, r) => keep.some(([kx, , kz]) => Math.hypot(kx - x, kz - z) < r);

  // Town: pastel apartment blocks stepping up the hill, roofs, balconies
  const pastel = [0xe8b89a, 0xf0d9a8, 0xd98f7a, 0xf4e8d8, 0xe6c79c, 0xf2c4b0, 0xd9c7a8, 0xc98a6a];
  const roofs = [0xb5553a, 0xa84a32, 0x8f8a84];
  const town = new BoxBatch();
  const cell = 15;
  for (let x = edge + 8; x < maxX + 260; x += cell) for (let z = minZ - 260; z < maxZ + 220; z += cell) {
    const jx = x + (rnd() - 0.5) * 4, jz = z + (rnd() - 0.5) * 4;
    const dd = dist(jx, jz);
    if (dd < 7 || blocked(jx, jz, 22)) continue;
    const far = Math.min(1, dd / 140);
    if (rnd() < 0.1) continue;
    const base = gy, hill = Math.max(0, hillY(jx, jz) - gy) + far * 30 + Math.max(0, (jx - maxX) * 0.25);
    const floors = 3 + Math.floor(rnd() * (dd > 40 ? 6 : 3));
    const fh = 3.1, h = hill + floors * fh;
    const w = cell - 2 - rnd() * 3, l = cell - 2 - rnd() * 3;
    const c = pastel[Math.floor(rnd() * pastel.length)];
    town.at(jx, base, jz, w, h, l, 0, c);
    // balcony bands on the upper floors
    for (let f = 1; f < floors; f += lite ? 2 : 1) town.at(jx, base + hill + f * fh, jz, w + 0.6, 0.25, l + 0.6, 0, 0xf6f2ea);
    // dark window band (one per two floors)
    if (!lite) for (let f = 0; f < floors; f += 2) town.at(jx, base + hill + f * fh + 1.0, jz, w + 0.12, 1.1, l + 0.12, 0, 0x3b4350);
    town.at(jx, base + h, jz, w - 1, 1.2, l - 1, 0, roofs[Math.floor(rnd() * roofs.length)]);
  }
  // The rock behind the square
  for (let k = 0; k < 40; k++) {
    const x = maxX + 40 + rnd() * 120, z = minZ - 40 + rnd() * 160;
    if (dist(x, z) < 20) continue;
    const h = 30 + rnd() * 40;
    town.at(x, gy, z, 14 + rnd() * 10, h, 14 + rnd() * 10, rnd() * 1.5, rnd() < 0.5 ? 0xb8a684 : 0xa8966f);
    if (rnd() < 0.5) town.at(x, gy + h, z, 10, 3, 10, 0, 0x4f7a3a);
  }
  const townMesh = town.mesh(new THREE.MeshStandardMaterial({ roughness: 0.85 }), false);
  group.add(townMesh);

  // Palms on the harbour front and the pool section; street lamps along the walls
  const spots = [];
  for (let i = 0; i < track.N; i += 22) for (const s of [-1, 1]) {
    const sd = s > 0 ? track.right : track.left;
    if (sd.type[i] === SURF.PIT) continue;
    const [x, , z] = track.point(i, s * (sd.barrier[i] + 3.5));
    if (x < edge + 3 || blocked(x, z, 14) || rnd() < 0.35) continue;
    spots.push([x, track.surfaceY(i, s * track.HW[i]) - 0.1, z]);
  }
  const palms = new THREE.InstancedMesh(palmGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), spots.length);
  spots.forEach(([x, y, z], k) => palms.setMatrixAt(k, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28), new THREE.Vector3(1, 1, 1))));
  group.add(palms);
  const lamps = new BoxBatch();
  for (let i = 0; i < track.N; i += 30) for (const s of [-1, 1]) {
    const sd = s > 0 ? track.right : track.left;
    if (sd.type[i] === SURF.PIT) continue;
    lamps.onTrack(track, i, s * (sd.barrier[i] + 0.9), 0.18, 6.5, 0.18, 0x2b2d31, -0.1, true);
    lamps.onTrack(track, i, s * (sd.barrier[i] + 0.2), 1.4, 0.18, 0.3, 0x2b2d31, 6.3, true);
  }
  group.add(lamps.mesh(new THREE.MeshStandardMaterial({ roughness: 0.6 })));

  // Tunnel: walls up to a roof with a hotel block on top, warm lights inside
  if (def.tunnel) {
    const tb = new BoxBatch(), lights = new BoxBatch();
    for (let m = def.tunnel.from; m <= def.tunnel.to; m += 2) {
      const i = track.idx(Math.round(m / track.spacing));
      const bl = track.left.barrier[i], br = track.right.barrier[i];
      const half = Math.max(bl, br) + 1.2;
      tb.onTrack(track, i, 0, half * 2 + 2, 0.8, 2.2, 0x8f8a84, 6.6, true);
      tb.onTrack(track, i, -(bl + 0.8), 1.2, 6.8, 2.2, 0xa9a39a, -0.2, true);
      tb.onTrack(track, i, br + 0.8, 1.2, 6.8, 2.2, 0xa9a39a, -0.2, true);
      if ((m - def.tunnel.from) % 40 < 30) tb.onTrack(track, i, 0, half * 2 + 10, 9, 2.2, 0xf0d9a8, 7.4, true);   // hotel above
      if (m % 8 === 0) for (const d of [-1, 1]) lights.onTrack(track, i, d * (track.HW[i] - 0.5), 0.4, 0.12, 1.4, 0xffc070, 6.35, true);
    }
    const tm = tb.mesh(new THREE.MeshStandardMaterial({ roughness: 0.9 }), true);
    tm.castShadow = true;
    group.add(tm);
    group.add(lights.mesh(new THREE.MeshBasicMaterial({ color: 0xffd9a0, toneMapped: false })));
  }
}

// ---------- hill circuit: terraced land following the track, pine forest, dunes ----------
// Pine as a few solid tiers (thousands of instances: keep it to ~7 boxes)
function pineGeometry() {
  const parts = [
    [0.55, 3.2, 0.55, 0, 0x5a4030],
    [5.4, 1.4, 5.4, 1.9, 0x24502c], [4.4, 1.4, 4.4, 3.3, 0x2c5c33], [3.4, 1.4, 3.4, 4.7, 0x24502c],
    [2.4, 1.3, 2.4, 6.1, 0x2c5c33], [1.4, 1.2, 1.4, 7.4, 0x1f4627], [0.6, 0.8, 0.6, 8.6, 0x2c5c33],
  ];
  const pos = [], nor = [], col = [], idx = [];
  const c = new THREE.Color();
  for (const [w, h, d, y, hex] of parts) {
    const g = new THREE.BoxGeometry(w, h, d); g.translate(0, y + h / 2, 0);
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

function buildForest(track, group, dist, rnd, lite, nearPit) {
  const theme = track.def.theme;
  const H = terrainField(track);
  const gy = track.groundY;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < track.N; i++) { minX = Math.min(minX, track.X[i]); maxX = Math.max(maxX, track.X[i]); minZ = Math.min(minZ, track.Z[i]); maxZ = Math.max(maxZ, track.Z[i]); }
  // Stand keep-outs
  const keep = [];
  for (const st of track.def.stands || []) for (let m = st.at - st.len / 2 - 8; m <= st.at + st.len / 2 + 8; m += 8) {
    const i = track.idx(Math.round(m / track.spacing));
    const sd = st.side > 0 ? track.right : track.left;
    keep.push(track.point(i, st.side * (sd.barrier[i] + 10)));
  }
  const blocked = (x, z, r) => keep.some(([kx, , kz]) => (kx - x) ** 2 + (kz - z) ** 2 < r * r);
  const dune = (x, z, d) => d > 50 && noise2(x * 1.3 + 40, z * 1.3) > 0.2;

  // Terraced land: 12 m columns, heights in 1 m steps
  const land = new BoxBatch();
  const cell = lite ? 16 : 12;
  for (let x = minX - 420; x < maxX + 420; x += cell) for (let z = minZ - 420; z < maxZ + 420; z += cell) {
    const d = dist(x, z);
    if (d < 6) continue;
    let h = H(x, z);
    const isDune = dune(x, z, d);
    if (isDune) h += 2 + 5 * Math.max(0, noise2(x * 2.1, z * 2.1) + 0.3);
    h = d < 28 ? Math.floor(h - 0.4) : Math.round(h);   // stay under the embankment near the track
    if (h < gy + 0.6) continue;
    const v = hash(Math.floor(x / cell), Math.floor(z / cell));
    const c = isDune ? (v < 0.5 ? theme.hills[0] : theme.hills[1]) : (v < 0.33 ? 0x5f8c3e : v < 0.66 ? 0x648f42 : 0x5a873b);
    land.at(x, gy - 1, z, cell, h - (gy - 1), cell, 0, c);
  }
  const lm = land.mesh(new THREE.MeshStandardMaterial({ roughness: 1 }), false);
  lm.receiveShadow = true;
  group.add(lm);

  // Pine forest on the land (not on dunes, not in front of the stands or the pits)
  const spots = [];
  let tries = 0;
  const want = lite ? 550 : 1400;
  while (spots.length < want && tries < 40000) {
    tries++;
    const x = minX - 380 + rnd() * (maxX - minX + 760), z = minZ - 380 + rnd() * (maxZ - minZ + 760);
    const d = dist(x, z);
    if (d < 6 || nearPit(x, z) || blocked(x, z, 18)) continue;
    if (dune(x, z, d)) continue;
    if (noise2(x * 0.5 + 9, z * 0.5) < -0.25 && d > 30) continue;   // clearings
    spots.push([x, z, d < 15 ? H(x, z) : Math.round(H(x, z))]);
  }
  const pines = new THREE.InstancedMesh(pineGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), spots.length);
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  spots.forEach(([x, z, y], k) => {
    const sc = 0.75 + rnd() * 0.6;
    q.setFromAxisAngle(up, Math.floor(rnd() * 4) * Math.PI / 2);
    pines.setMatrixAt(k, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sc, sc * (0.9 + rnd() * 0.4), sc)));
  });
  group.add(pines);

  // Spectators on the slopes: small groups standing on the land near the track
  const fans = new BoxBatch();
  const shirts = [0xd8262b, 0x1e9fe6, 0xf2c014, 0xf4f4f4, 0x1fd15a, 0xff7a12, 0x3a1fb8];
  for (let i = 0; i < track.N; i += 40) {
    if (rnd() < (lite ? 0.75 : 0.5)) continue;
    const s = rnd() < 0.5 ? -1 : 1;
    const sd = s > 0 ? track.right : track.left;
    if (sd.type[i] === SURF.PIT) continue;
    for (let k = 0; k < 8; k++) {
      const [x, , z] = track.point(track.idx(i + k * 2), s * (sd.barrier[i] + 21 + rnd() * 4));
      if (blocked(x, z, 6)) continue;
      const y = Math.round(H(x, z));
      fans.at(x, y, z, 0.45, 0.9, 0.3, 0, 0x2a2e38);
      fans.at(x, y + 0.9, z, 0.5, 0.7, 0.32, 0, shirts[Math.floor(rnd() * shirts.length)]);
      fans.at(x, y + 1.6, z, 0.3, 0.3, 0.3, 0, 0xd9a57a);
    }
  }
  group.add(fans.mesh(new THREE.MeshStandardMaterial({ roughness: 0.9 })));
}
