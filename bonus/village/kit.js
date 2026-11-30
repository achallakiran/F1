// Village voxel kit: every building, tree, prop and animal is made of plain
// coloured blocks (the same instanced-box approach the other tracks use), so
// the bonus stage keeps the game's look. Each builder takes a BoxBatch `b`,
// a ground position, a rotation and a random source.
const PI = Math.PI;

// Place a box in a local frame (lx along the house's x, lz along its z)
function put(b, x, y, z, rot, lx, lz, w, h, l, c, extraRot = 0) {
  const cs = Math.cos(rot), sn = Math.sin(rot);
  b.at(x + lx * cs + lz * sn, y, z - lx * sn + lz * cs, w, h, l, rot + extraRot, c);
}
const pick = (rnd, a) => a[Math.floor(rnd() * a.length)];

export const C = {
  terracotta: [0xb5542f, 0xc0623a, 0xa94b2a],
  ochre: [0xd9a05b, 0xe0ad6a, 0xcf9550],
  mud: [0xb98a5e, 0xc49668, 0xa97c52],
  limewash: [0xf2e9d8, 0xeee2cc, 0xf5eee2],
  pastel: [0x9fd3c7, 0xf3d9a4, 0xe8b7a8, 0xbfe0b0, 0xf0e0c0, 0xa9c8e8, 0xf6c8a0],
  door: [0x1f6fb2, 0x1e8a7a, 0x2a9d8f, 0x6b3e1f, 0x3a6ea5, 0x157a5b],
  thatch: [0xc9a54a, 0xd4b058, 0xbf9a40, 0xb58f3a],
  tile: [0xa8452c, 0xb5502f, 0x9a3f28],
  tin: [0x9aa5ad, 0xa9b3ba, 0x8e99a1],
  rust: 0x9a5a35,
  white: 0xf7f2e8,
  wood: [0x7a5130, 0x6b4426, 0x8a5e38],
  leaf: [0x3f7a35, 0x477f3a, 0x356b2e, 0x4c8a3f],
  darkLeaf: [0x2e5f2a, 0x346830, 0x2a5626],
  palmLeaf: [0x4f8f3a, 0x5a9a42],
  banana: [0x6aa83f, 0x5f9c38],
  saffron: 0xf08a1c,
  marigold: [0xf6a313, 0xf7c21a, 0xe8780f],
};

// ---------------- houses ----------------
export function mudHut(b, x, y, z, rot, rnd) {
  const w = 5.5 + rnd() * 2, l = 4.5 + rnd() * 1.5, h = 2.6 + rnd() * 0.4;
  const wall = pick(rnd, rnd() < 0.5 ? C.ochre : C.mud);
  put(b, x, y, z, rot, 0, 0, w + 0.6, 0.35, l + 0.6, 0x9a7048);            // plinth
  put(b, x, y + 0.35, z, rot, 0, 0, w, h, l, wall);
  put(b, x, y + 1.0, z, rot, 0, 0, w + 0.06, 0.18, l + 0.06, C.white);      // painted band
  put(b, x, y + 0.35, z, rot, -w * 0.15, l / 2 + 0.02, 1.0, 1.9, 0.1, pick(rnd, C.door));
  put(b, x, y + 1.3, z, rot, w * 0.25, l / 2 + 0.02, 0.8, 0.7, 0.1, 0x3a2a1c);
  // thatch: stacked, shrinking slabs with an overhang
  for (let k = 0; k < 4; k++) {
    put(b, x, y + 0.35 + h + k * 0.5, z, rot, 0, 0, w + 1.4 - k * 1.4, 0.55, l + 1.4 - k * 1.25, pick(rnd, C.thatch));
  }
}

export function roundHut(b, x, y, z, rot, rnd) {
  const r = 2.4 + rnd() * 0.9, h = 2.5;
  const wall = pick(rnd, C.terracotta);
  for (const a of [0, PI / 4]) {
    put(b, x, y, z, rot, 0, 0, r * 2 + 1.0, 0.4, r * 2 + 1.0, 0xc58a5a, a);   // plinth
    put(b, x, y + 0.4, z, rot, 0, 0, r * 2, h, r * 2, wall, a);
    put(b, x, y + 0.85, z, rot, 0, 0, r * 2 + 0.06, 0.12, r * 2 + 0.06, C.white, a);  // motif band
    put(b, x, y + 2.35, z, rot, 0, 0, r * 2 + 0.06, 0.1, r * 2 + 0.06, C.white, a);
  }
  // white mandana dots / flowers around the wall
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * 2 * PI + PI / 8;
    const dx = Math.cos(a) * (r + 0.04), dz = Math.sin(a) * (r + 0.04);
    put(b, x, y + 1.45, z, rot, dx, dz, 0.35, 0.35, 0.35, C.white, a);
    put(b, x, y + 1.9, z, rot, dx * 1.0, dz * 1.0, 0.18, 0.18, 0.18, C.white, a);
  }
  put(b, x, y + 0.4, z, rot, 0, r + 0.02, 0.9, 1.8, 0.12, pick(rnd, C.wood));
  // conical thatch: rings of two rotated slabs
  for (let k = 0; k < 5; k++) {
    const s = (r + 0.9) * 2 * (1 - k * 0.19);
    for (const a of [0, PI / 4]) put(b, x, y + 0.4 + h + k * 0.45, z, rot, 0, 0, s, 0.5, s, pick(rnd, C.thatch), a);
  }
  put(b, x, y + 0.4 + h + 2.25, z, rot, 0, 0, 0.3, 0.5, 0.3, 0x8a6a2a);
}

export function tileCottage(b, x, y, z, rot, rnd) {
  const w = 7.5 + rnd() * 3, l = 5.5 + rnd() * 1.5, h = 3.0;
  const wall = pick(rnd, rnd() < 0.5 ? C.limewash : C.pastel);
  put(b, x, y, z, rot, 0, 0, w + 0.5, 0.4, l + 2.4, 0xb8a48a);
  put(b, x, y + 0.4, z, rot, 0, -0.5, w, h, l, wall);
  put(b, x, y + 0.4, z, rot, 0, -0.5, w + 0.04, 0.5, l + 0.04, 0x8c6a50);   // dado
  put(b, x, y + 0.4, z, rot, 0, l / 2 - 0.48, 1.1, 2.1, 0.1, pick(rnd, C.door));
  for (const s of [-1, 1]) put(b, x, y + 1.5, z, rot, s * w * 0.3, l / 2 - 0.48, 0.9, 0.9, 0.1, 0x2c3a44);
  // gable roof of clay tiles: steps narrowing across the depth
  for (let k = 0; k < 4; k++) {
    put(b, x, y + 0.4 + h + k * 0.42, z, rot, 0, -0.5, w + 1.0, 0.45, l + 1.6 - k * 1.75, k & 1 ? C.tile[0] : C.tile[1]);
  }
  put(b, x, y + 0.4 + h + 1.68, z, rot, 0, -0.5, w + 1.0, 0.25, 0.5, C.tile[2]);
  // veranda: posts and a lean-to tile roof
  for (const s of [-1, 0, 1]) put(b, x, y + 0.4, z, rot, s * (w / 2 - 0.4), l / 2 + 0.9, 0.22, 2.4, 0.22, pick(rnd, C.wood));
  put(b, x, y + 2.8, z, rot, 0, l / 2 + 0.7, w + 0.6, 0.2, 1.8, C.tile[0]);
  if (rnd() < 0.6) charpai(b, x, y + 0.4, z, rot, rnd, w * 0.2, l / 2 + 0.8);
  if (rnd() < 0.5) pots(b, x, y + 0.4, z, rot, rnd, -w * 0.35, l / 2 + 0.9);
}

export function flatHouse(b, x, y, z, rot, rnd) {
  const w = 7 + rnd() * 2, l = 7 + rnd() * 2, h = 3.4;
  const wall = pick(rnd, C.pastel);
  put(b, x, y, z, rot, 0, 0, w + 0.6, 0.4, l + 0.6, 0xb7aa96);
  put(b, x, y + 0.4, z, rot, 0, 0, w, h, l, wall);
  // tiled skirt below the roof, parapet on top
  put(b, x, y + 0.4 + h - 0.7, z, rot, 0, 0, w + 1.2, 0.45, l + 1.2, C.tile[1]);
  put(b, x, y + 0.4 + h, z, rot, 0, 0, w, 0.2, l, 0xd8d2c6);
  for (const [a, bb, ww, ll] of [[0, l / 2 - 0.1, w, 0.2], [0, -l / 2 + 0.1, w, 0.2], [w / 2 - 0.1, 0, 0.2, l], [-w / 2 + 0.1, 0, 0.2, l]]) {
    put(b, x, y + 0.6 + h, z, rot, a, bb, ww, 0.7, ll, 0xe6e0d4);
  }
  put(b, x, y + 0.4, z, rot, 0, l / 2 + 0.02, 1.1, 2.1, 0.1, 0x7a4a26);
  put(b, x, y + 1.6, z, rot, w * 0.28, l / 2 + 0.02, 1.0, 1.0, 0.1, 0x2c3a44);
  put(b, x, y + 0.42, z, rot, 0, l / 2 + 1.4, 1.6, 0.03, 1.4, C.white);   // rangoli/kolam patch
  if (rnd() < 0.7) charpai(b, x, y + 0.6 + h, z, rot, rnd, 0.5, 0);    // cot on the roof
  if (rnd() < 0.5) scooter(b, x, y + 0.4, z, rot, rnd, -w * 0.32, l / 2 + 1.4);
  else bicycle(b, x, y + 0.4, z, rot, -w * 0.3, l / 2 + 1.2);
  return { roofY: y + 0.6 + h, w, l };
}

// ---------------- yards ----------------
// Low compound wall around a house yard with a gate in the front wall (+z),
// gate pillars and a pair of wooden gate leaves (one swung open).
export const YARD = { w: 12, back: -5.8, front: 7.6, gate: 2.6 };
export function compoundWall(b, x, y, z, rot, rnd) {
  const { w, back, front, gate } = YARD;
  const lime = rnd() < 0.5;
  const wall = lime ? pick(rnd, C.limewash) : pick(rnd, C.mud);
  const cap = lime ? 0xd8cdb8 : 0xa97c52;
  const band = lime ? pick(rnd, [0xc0623a, 0x1f6fb2, 0x1e8a7a]) : C.white;
  const h = 1.05, t = 0.34;
  const seg = (lx, lz, ww, ll) => {
    put(b, x, y, z, rot, lx, lz, ww, h, ll, wall);
    put(b, x, y + h, z, rot, lx, lz, ww + 0.1, 0.12, ll + 0.1, cap);                // coping
    put(b, x, y + 0.08, z, rot, lx, lz, ww + 0.04, 0.16, ll + 0.04, band);         // painted foot band
  };
  const D = front - back, mid = (front + back) / 2;
  seg(-w / 2, mid, t, D);                       // sides
  seg(w / 2, mid, t, D);
  seg(0, back, w, t);                           // back
  const half = (w - gate) / 2;
  seg(-(gate / 2 + half / 2), front, half, t);  // front, both sides of the gate
  seg(gate / 2 + half / 2, front, half, t);
  // pillars with a little cap, and the wooden gate leaves
  for (const s of [-1, 1]) {
    put(b, x, y, z, rot, s * (gate / 2 + 0.25), front, 0.6, 1.6, 0.6, wall);
    put(b, x, y + 1.6, z, rot, s * (gate / 2 + 0.25), front, 0.74, 0.16, 0.74, cap);
  }
  const wood = pick(rnd, C.wood), leaf = gate / 2 - 0.05;
  // left leaf closed
  for (let k = 0; k < 4; k++) put(b, x, y + 0.15, z, rot, -gate / 2 + 0.05 + leaf * (k + 0.5) / 4, front, leaf / 4 - 0.06, 1.15, 0.08, wood);
  put(b, x, y + 0.85, z, rot, -gate / 4, front, leaf, 0.12, 0.1, C.wood[1]);
  // right leaf swung open into the yard
  const ox = gate / 2 - 0.05, oz = front;
  for (let k = 0; k < 4; k++) put(b, x, y + 0.15, z, rot, ox, oz - leaf * (k + 0.5) / 4, 0.08, 1.15, leaf / 4 - 0.06, wood);
  put(b, x, y + 0.85, z, rot, ox, oz - leaf / 2, 0.1, 0.12, leaf, C.wood[1]);
}

// Clay chulha (stove) with a blackened pot; returns the local smoke point
export function chulha(b, x, y, z, rot, lx, lz) {
  put(b, x, y, z, rot, lx, lz, 0.95, 0.32, 0.75, 0x9a6a44);
  put(b, x, y + 0.32, z, rot, lx - 0.33, lz, 0.22, 0.26, 0.75, 0xa8764c);
  put(b, x, y + 0.32, z, rot, lx + 0.33, lz, 0.22, 0.26, 0.75, 0xa8764c);
  put(b, x, y + 0.32, z, rot, lx, lz - 0.28, 0.5, 0.26, 0.2, 0xa8764c);
  put(b, x, y + 0.36, z, rot, lx, lz + 0.3, 0.3, 0.12, 0.12, 0xff7a1c);           // embers in the mouth
  put(b, x, y + 0.58, z, rot, lx, lz, 0.55, 0.38, 0.55, 0x2a2622);                 // pot
  put(b, x, y + 0.02, z, rot, lx + 0.9, lz + 0.2, 0.9, 0.18, 0.35, 0x7a5130);      // stacked firewood
  const cs = Math.cos(rot), sn = Math.sin(rot);
  return [x + lx * cs + lz * sn, y + 1.0, z - lx * sn + lz * cs];
}

export function tinShed(b, x, y, z, rot, rnd) {
  const w = 4 + rnd() * 2, l = 3.5, h = 2.4;
  put(b, x, y, z, rot, 0, 0, w, h, l, pick(rnd, C.tin));
  put(b, x, y + 0.6, z, rot, 0, 0, w + 0.04, 0.4, l + 0.04, C.rust);
  for (let k = 0; k < 3; k++) put(b, x, y + h + k * 0.12, z, rot, 0, -0.3 + k * 0.3, w + 0.6, 0.12, l + 0.8 - k * 0.8, pick(rnd, C.tin));
}

export function temple(b, x, y, z, rot) {
  put(b, x, y, z, rot, 0, 0, 12, 1.2, 12, 0xd9cdb5);         // platform
  put(b, x, y + 1.2, z, rot, 0, 3.5, 6, 0.4, 3, 0xd9cdb5);   // steps
  put(b, x, y + 1.2, z, rot, 0, 0, 7, 4, 7, 0xf1e6d0);       // sanctum
  put(b, x, y + 1.2, z, rot, 0, 3.52, 1.6, 2.6, 0.1, 0x3a2414);
  put(b, x, y + 5.2, z, rot, 0, 0, 7.6, 0.5, 7.6, 0xe0a24a);
  // shikhara: tapering tiers
  for (let k = 0; k < 8; k++) {
    const s = 6.2 - k * 0.68;
    put(b, x, y + 5.7 + k * 0.9, z, rot, 0, 0, s, 0.9, s, k & 1 ? 0xf2e2c2 : 0xe7cf9e);
  }
  put(b, x, y + 12.9, z, rot, 0, 0, 0.9, 0.7, 0.9, 0xe2b13a);   // kalash
  put(b, x, y + 13.6, z, rot, 0, 0, 0.12, 2.6, 0.12, 0x5a3a20);
  put(b, x, y + 15.2, z, rot, 0.6, 0, 1.2, 0.8, 0.06, C.saffron);
  put(b, x, y + 1.2, z, rot, 3.2, 4.2, 0.12, 3, 0.12, 0x5a3a20);
  put(b, x, y + 3.6, z, rot, 3.6, 4.2, 0.8, 0.5, 0.06, C.saffron);
}

// ---------------- props ----------------
export function charpai(b, x, y, z, rot, rnd, lx = 0, lz = 0) {
  for (const [a, c] of [[-0.9, -0.45], [0.9, -0.45], [-0.9, 0.45], [0.9, 0.45]]) put(b, x, y, z, rot, lx + a, lz + c, 0.1, 0.45, 0.1, 0x5a3a20);
  put(b, x, y + 0.42, z, rot, lx, lz, 2.0, 0.1, 1.0, 0x6b4426);
  put(b, x, y + 0.5, z, rot, lx, lz, 1.8, 0.04, 0.85, rnd() < 0.5 ? 0xe9d8b0 : 0xc94a3a);
}
export function pots(b, x, y, z, rot, rnd, lx = 0, lz = 0) {
  const n = 2 + Math.floor(rnd() * 3);
  for (let k = 0; k < n; k++) {
    const ox = lx + k * 0.65, c = pick(rnd, C.terracotta);
    put(b, x, y, z, rot, ox, lz, 0.5, 0.45, 0.5, c);
    put(b, x, y + 0.45, z, rot, ox, lz, 0.3, 0.12, 0.3, c);
  }
}
export function scooter(b, x, y, z, rot, rnd, lx, lz) {
  const c = pick(rnd, [0x9fb7a8, 0xc94a3a, 0x3a6ea5, 0xd9d2c0]);
  put(b, x, y + 0.15, z, rot, lx, lz, 0.25, 0.3, 0.3, 0x1a1a1a); put(b, x, y + 0.15, z, rot, lx + 1.2, lz, 0.25, 0.3, 0.3, 0x1a1a1a);
  put(b, x, y + 0.35, z, rot, lx + 0.4, lz, 1.0, 0.4, 0.45, c);
  put(b, x, y + 0.75, z, rot, lx + 0.3, lz, 0.6, 0.12, 0.35, 0x222222);
  put(b, x, y + 0.35, z, rot, lx + 1.15, lz, 0.15, 0.85, 0.4, c);
}
export function bicycle(b, x, y, z, rot, lx, lz) {
  put(b, x, y, z, rot, lx, lz, 0.06, 0.6, 0.6, 0x222222); put(b, x, y, z, rot, lx + 1.0, lz, 0.06, 0.6, 0.6, 0x222222);
  put(b, x, y + 0.5, z, rot, lx + 0.5, lz, 1.0, 0.06, 0.06, 0x2a4a6a);
  put(b, x, y + 0.7, z, rot, lx + 0.3, lz, 0.25, 0.06, 0.12, 0x111111);
}
export function well(b, x, y, z) {
  for (const a of [0, PI / 4]) b.at(x, y, z, 2.6, 0.9, 2.6, a, 0xb9ad98);
  b.at(x, y + 0.9, z, 2.0, 0.02, 2.0, 0, 0x234a5a);
  for (const s of [-1, 1]) b.at(x + s * 1.1, y, z, 0.15, 2.2, 0.15, 0, 0x5a3a20);
  b.at(x, y + 2.1, z, 2.4, 0.12, 0.12, 0, 0x5a3a20);
}
export function handPump(b, x, y, z, rot) {
  b.at(x, y, z, 2.0, 0.2, 2.0, rot, 0xa8a49c);
  b.at(x, y + 0.2, z, 0.18, 1.1, 0.18, rot, 0x2f6b4f);
  put(b, x, y + 1.15, z, rot, 0.35, 0, 0.8, 0.1, 0.1, 0x2f6b4f);
  put(b, x, y + 0.8, z, rot, -0.2, 0, 0.3, 0.1, 0.1, 0x2f6b4f);
}
export function haystack(b, x, y, z, rnd) {
  const s = 3 + rnd() * 1.5;
  for (let k = 0; k < 4; k++) b.at(x, y + k * 0.8, z, s * (1 - k * 0.2), 0.85, s * (1 - k * 0.2), k * 0.3, pick(rnd, C.thatch));
}
export function cart(b, x, y, z, rot) {
  put(b, x, y + 0.9, z, rot, 0, 0, 1.8, 0.2, 3.0, 0x8a5e38);
  for (const s of [-1, 1]) { put(b, x, y + 0.05, z, rot, s * 1.05, 0.2, 0.15, 1.5, 1.5, 0x5a3a20); put(b, x, y + 0.7, z, rot, s * 1.12, 0.2, 0.05, 0.35, 0.35, 0xc9a24a); }
  put(b, x, y + 1.1, z, rot, 0, 0, 1.8, 0.4, 0.12, 0xd9472f);
  put(b, x, y + 0.9, z, rot, 0, 2.6, 0.15, 0.15, 2.4, 0x6b4426);
  cow(b, x, y, z, rot, () => 0.95, -0.55, 3.8, 0xf2efe6);
  cow(b, x, y, z, rot, () => 0.15, 0.55, 3.8, 0xe8e2d6);
}
export function bunting(b, track, i0, i1, side, height, rnd) {
  const cols = [0xf08a1c, 0xf7f2e8, 0x1f8a4c, 0xd9262b, 0xf7c21a, 0x2a6fd6];
  for (let i = i0; i < i1; i += 2) {
    const sd = side > 0 ? track.right : track.left;
    const f = track.frame(i);
    const d = side * (sd.barrier[i] + 0.5);
    const x = f.cx + f.rx * d, z = f.cz + f.rz * d;
    const sag = Math.sin(((i - i0) % 24) / 24 * PI) * 0.6;
    b.at(x, track.surfaceY(i, side * track.HW[i]) + height - sag, z, 0.5, 0.55, 0.05, Math.atan2(f.tx, f.tz) + PI / 2, cols[((i - i0) >> 1) % cols.length]);
  }
}
export function flagPole(b, x, y, z, h = 6) {
  b.at(x, y, z, 0.14, h, 0.14, 0, 0x5a3a20);
  b.at(x + 0.6, y + h - 1.0, z, 1.2, 0.8, 0.06, 0, C.saffron);
}
export function stall(b, x, y, z, rot, rnd) {
  for (const [a, c] of [[-1.4, -1], [1.4, -1], [-1.4, 1], [1.4, 1]]) put(b, x, y, z, rot, a, c, 0.12, 2.4, 0.12, 0x5a3a20);
  put(b, x, y + 2.4, z, rot, 0, 0, 3.4, 0.12, 2.6, pick(rnd, [0xd9472f, 0x2a6fd6, 0xf2a516, 0x1f8a4c]));
  put(b, x, y + 0.8, z, rot, 0, 0.5, 2.8, 0.15, 1.0, 0x8a5e38);
  for (let k = 0; k < 5; k++) put(b, x, y + 0.95, z, rot, -1.1 + k * 0.55, 0.5, 0.4, 0.3, 0.4, pick(rnd, [0xf6a313, 0xd94a2a, 0x6aa83f, 0xf7e04a, 0x8a3a8e]));
}

// ---------------- trees ----------------
export function banyan(b, x, y, z, rnd, s = 1) {
  b.at(x, y, z, 6 * s, 1.0, 6 * s, 0.3, 0xb8a48a);              // chabutra (platform)
  b.at(x, y, z, 3.2 * s, 9 * s, 3.2 * s, 0.2, 0x6b5a44);
  for (const a of [0, 1.3, 2.6, 3.9, 5.2]) b.at(x + Math.cos(a) * 4 * s, y + 7 * s, z + Math.sin(a) * 4 * s, 7 * s, 1.0, 1.2 * s, -a, 0x6b5a44);
  for (let k = 0; k < 14; k++) {
    const a = rnd() * 2 * PI, r = (5 + rnd() * 10) * s;
    b.at(x + Math.cos(a) * r, y + (9 + rnd() * 4) * s, z + Math.sin(a) * r, (8 + rnd() * 6) * s, (3 + rnd() * 2) * s, (8 + rnd() * 6) * s, rnd(), pick(rnd, C.darkLeaf));
  }
  b.at(x, y + 13 * s, z, 16 * s, 4 * s, 16 * s, 0.4, C.darkLeaf[0]);
  // aerial roots
  for (let k = 0; k < 22; k++) {
    const a = rnd() * 2 * PI, r = (4 + rnd() * 10) * s, h = (6 + rnd() * 4) * s;
    b.at(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0.25, h, 0.25, 0, 0x7a6a52);
  }
}
export function neem(b, x, y, z, rnd) {
  const h = 3 + rnd() * 2;
  b.at(x, y, z, 0.6, h, 0.6, 0, 0x6b5238);
  const c = pick(rnd, C.leaf);
  b.at(x, y + h, z, 5 + rnd() * 2, 2.2, 5 + rnd() * 2, rnd(), c);
  b.at(x, y + h + 2, z, 3.5, 1.6, 3.5, rnd(), pick(rnd, C.leaf));
}
export function mango(b, x, y, z, rnd) {
  b.at(x, y, z, 0.7, 2.4, 0.7, 0, 0x5a4430);
  b.at(x, y + 2.2, z, 5.5, 3.4, 5.5, rnd(), pick(rnd, C.darkLeaf));
  b.at(x, y + 4.6, z, 3.6, 1.4, 3.6, rnd(), pick(rnd, C.darkLeaf));
}
export function palm(b, x, y, z, rnd) {
  const h = 8 + rnd() * 4, lean = (rnd() - 0.5) * 0.08;
  for (let k = 0; k < 6; k++) b.at(x + lean * k * h / 6 * 8, y + k * h / 6, z, 0.45, h / 6 + 0.05, 0.45, 0, k & 1 ? 0x8a6a45 : 0x7d603e);
  const tx = x + lean * h * 8, ty = y + h;
  for (let k = 0; k < 7; k++) {
    const a = k / 7 * 2 * PI;
    b.at(tx + Math.cos(a) * 1.6, ty - 0.2, z + Math.sin(a) * 1.6, 3.4, 0.2, 0.7, -a, pick(rnd, C.palmLeaf));
  }
  b.at(tx, ty - 0.3, z, 0.8, 0.6, 0.8, 0, 0x6b5a2a);
}
export function bananaPlant(b, x, y, z, rnd) {
  b.at(x, y, z, 0.4, 2.4, 0.4, 0, 0x7a8f3a);
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * 2 * PI + rnd();
    // leaves rise from the top and droop outward in two steps
    b.at(x + Math.cos(a) * 0.7, y + 2.3, z + Math.sin(a) * 0.7, 1.4, 0.5, 0.7, -a, pick(rnd, C.banana));
    b.at(x + Math.cos(a) * 1.6, y + 2.0, z + Math.sin(a) * 1.6, 1.2, 0.35, 0.6, -a, pick(rnd, C.banana));
  }
}

// ---------------- animals (decoration, stand still behind the fences) ----------------
export function cow(b, x, y, z, rot, rnd, lx = 0, lz = 0, colour) {
  const c = colour ?? pick(rnd, [0xf2efe6, 0xe8e2d6, 0xb8a58a, 0x7a5a3e]);
  for (const [a, cc] of [[-0.55, -0.25], [0.55, -0.25], [-0.55, 0.25], [0.55, 0.25]]) put(b, x, y, z, rot, lx + cc, lz + a, 0.16, 0.8, 0.16, c);
  put(b, x, y + 0.8, z, rot, lx, lz, 0.75, 0.75, 1.6, c);
  put(b, x, y + 1.45, z, rot, lx, lz - 0.35, 0.4, 0.3, 0.4, c);            // hump
  put(b, x, y + 1.15, z, rot, lx, lz - 0.95, 0.45, 0.45, 0.5, c);
  put(b, x, y + 1.6, z, rot, lx - 0.18, lz - 1.0, 0.08, 0.3, 0.08, 0x3a2a1c);
  put(b, x, y + 1.6, z, rot, lx + 0.18, lz - 1.0, 0.08, 0.3, 0.08, 0x3a2a1c);
}
export function buffalo(b, x, y, z, rot, rnd) {
  const c = 0x2c2a2a;
  for (const [a, cc] of [[-0.6, -0.3], [0.6, -0.3], [-0.6, 0.3], [0.6, 0.3]]) put(b, x, y, z, rot, cc, a, 0.2, 0.75, 0.2, c);
  put(b, x, y + 0.75, z, rot, 0, 0, 0.95, 0.85, 1.8, c);
  put(b, x, y + 0.95, z, rot, 0, -1.1, 0.5, 0.5, 0.6, c);
  put(b, x, y + 1.35, z, rot, 0, -1.05, 1.1, 0.12, 0.18, 0x4a4440);
}
export function goat(b, x, y, z, rot, rnd) {
  const c = pick(rnd, [0xf2efe6, 0x3a2e26, 0x8a6a4a]);
  for (const [a, cc] of [[-0.3, -0.12], [0.3, -0.12], [-0.3, 0.12], [0.3, 0.12]]) put(b, x, y, z, rot, cc, a, 0.08, 0.45, 0.08, c);
  put(b, x, y + 0.45, z, rot, 0, 0, 0.35, 0.35, 0.8, c);
  put(b, x, y + 0.7, z, rot, 0, -0.5, 0.22, 0.25, 0.3, c);
}

// ---------------- villagers (static, wave from walls and roofs) ----------------
export const SAREE = [0xe0313b, 0xf2a516, 0x1f8a4c, 0xd4357a, 0x2a6fd6, 0xff7a12, 0x7b2d8e, 0xf7e04a, 0x14a39a];
export const KURTA = [0xf4efe4, 0xe9e2cf, 0x9fc3e0, 0xf0d9a8, 0xffffff];
export function villager(b, x, y, z, rot, rnd) {
  const woman = rnd() < 0.5;
  const skin = pick(rnd, [0xc68e5e, 0xb07a4c, 0x9a6640, 0x8a5a38]);
  const top = woman ? pick(rnd, SAREE) : pick(rnd, KURTA);
  put(b, x, y, z, rot, 0, 0, 0.42, woman ? 0.9 : 0.85, 0.28, woman ? top : 0xf4efe4);
  put(b, x, y + 0.85, z, rot, 0, 0, 0.46, 0.65, 0.3, top);
  put(b, x, y + 1.5, z, rot, 0, 0, 0.28, 0.3, 0.28, skin);
  if (!woman && rnd() < 0.4) put(b, x, y + 1.78, z, rot, 0, 0, 0.36, 0.16, 0.36, pick(rnd, [0xf08a1c, 0xd9262b, 0xf7f2e8]));   // pagdi
  if (woman) put(b, x, y + 1.62, z, rot, 0, 0.05, 0.32, 0.22, 0.3, top);    // pallu over the head
  const wave = rnd() < 0.5;
  for (const s of [-1, 1]) put(b, x, y + (wave && s > 0 ? 1.45 : 0.95), z, rot, s * 0.3, 0, 0.12, 0.55, 0.12, s > 0 && wave ? skin : top);
}
