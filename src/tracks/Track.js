// Track lookup table. The control points become a closed centripetal
// Catmull-Rom spline sampled every ~1 m. Every system (physics, AI, minimap,
// crowd, the voxel builder) reads these arrays, so visuals and handling agree.
import * as THREE from 'three';

const SUB = 48;            // dense samples per control segment before resampling
const DEG = Math.PI / 180;

const crScalar = (a, b, c, d, t) =>
  0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);

function smooth(arr, win, wrap = true) {
  const n = arr.length, out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let k = -win; k <= win; k++) {
      let j = i + k;
      if (wrap) j = (j + n) % n; else if (j < 0 || j >= n) continue;
      s += arr[j]; c++;
    }
    out[i] = s / c;
  }
  return out;
}

export const SURF = { ROAD: 0, KERB: 1, GRASS: 2, GRAVEL: 3, TARMAC: 4, PIT: 5 };
// Run-off is forgiving: grass keeps ~75% of road grip, gravel slows but does not trap.
export const GRIP = [1.6, 1.4, 1.2, 0.85, 1.4, 1.4];
export const DRAG = [0, 0.03, 0.22, 0.85, 0.03, 0.02]; // extra speed loss per second (fraction)

export class Track {
  constructor(def) {
    this.def = def;
    const sc = def.scale || 1;
    const pts = def.points.map((p) => ({
      x: p[0] * sc, z: p[1] * sc, e: p[2] || 0,
      hw: p[3] ?? def.halfWidth, bank: (p[4] || 0) * DEG,
    }));
    const n = pts.length;
    // Bank direction comes from the turn at each control point (outside up).
    for (let i = 0; i < n; i++) {
      const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n];
      const cr = (b.z - a.z) * (c.x - b.x) - (b.x - a.x) * (c.z - b.z); // + = left turn
      b.sbank = b.bank * (cr >= 0 ? 1 : -1);
    }
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, p.e, p.z)), true, 'centripetal');

    // Dense pass (index-uniform parameter, matching CatmullRomCurve3)
    const dense = [];
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) for (let k = 0; k < SUB; k++) {
      const t = (i + k / SUB) / n;
      curve.getPoint(t, v);
      const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n], d = pts[(i + 2) % n];
      const w = k / SUB;
      dense.push({ x: v.x, y: v.y, z: v.z,
        hw: crScalar(a.hw, b.hw, c.hw, d.hw, w), bank: crScalar(a.sbank, b.sbank, c.sbank, d.sbank, w) });
    }
    const cum = [0];
    for (let i = 1; i <= dense.length; i++) {
      const p = dense[i - 1], q = dense[i % dense.length];
      cum.push(cum[i - 1] + Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z));
    }
    const L = cum[dense.length];
    const N = Math.round(L);
    this.length = L; this.N = N; this.spacing = L / N;

    // Resample by arc length
    const X = new Float32Array(N), Y = new Float32Array(N), Z = new Float32Array(N);
    const HW = new Float32Array(N), BM = new Float32Array(N);
    let j = 0;
    for (let i = 0; i < N; i++) {
      const s = i * this.spacing;
      while (cum[j + 1] < s) j++;
      const f = (s - cum[j]) / (cum[j + 1] - cum[j] || 1);
      const p = dense[j], q = dense[(j + 1) % dense.length];
      X[i] = p.x + (q.x - p.x) * f; Y[i] = p.y + (q.y - p.y) * f; Z[i] = p.z + (q.z - p.z) * f;
      HW[i] = p.hw + (q.hw - p.hw) * f; BM[i] = p.bank + (q.bank - p.bank) * f;
    }

    // Flat tangent, right vector, signed curvature (+ = left turn)
    const TX = new Float32Array(N), TZ = new Float32Array(N), TY = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = (i - 1 + N) % N, b = (i + 1) % N;
      const dx = X[b] - X[a], dz = Z[b] - Z[a], dy = Y[b] - Y[a];
      const l = Math.hypot(dx, dz) || 1;
      TX[i] = dx / l; TZ[i] = dz / l; TY[i] = dy / Math.hypot(dx, dy, dz);
    }
    const K = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = (i - 3 + N) % N, b = (i + 3) % N;
      K[i] = (TZ[a] * TX[b] - TX[a] * TZ[b]) / (6 * this.spacing);
    }
    const Ks = smooth(K, 12);
    // Bank direction follows the corner; then smooth so it rolls in gently
    const BANK = smooth(BM, 14);

    // Centre height: lift banked sections so the inside edge stays at the
    // base elevation (the banking rises outward, like a real bowl).
    const YC = new Float32Array(N);
    for (let i = 0; i < N; i++) YC[i] = Y[i] + HW[i] * Math.tan(Math.abs(BANK[i]));

    Object.assign(this, { X, Y: YC, Z, TX, TZ, TY, HW, K: Ks, BANK });
    this.buildSides();

    let minY = Infinity;
    for (let i = 0; i < N; i++) minY = Math.min(minY, YC[i] - HW[i] * Math.tan(Math.abs(BANK[i])));
    this.groundY = minY - 0.6;

    let r = 0;
    for (let i = 0; i < N; i++) r = Math.max(r, Math.hypot(X[i], Z[i]));
    this.radius = r;
  }

  // Per-sample, per-side layout: kerb width, run-off type, barrier distance.
  buildSides() {
    const { N, K, HW, def } = this;
    const oval = def.style === 'oval', street = def.style === 'street';
    const kerbRaw = new Float32Array(N);
    for (let i = 0; i < N; i++) kerbRaw[i] = !oval && Math.abs(K[i]) > (street ? 1 / 90 : 1 / 280) ? 1 : 0;
    // Dilate kerbs a little either side of the corner
    const kerb = new Uint8Array(N);
    for (let i = 0; i < N; i++) for (let k = -18; k <= 18; k++) if (kerbRaw[(i + k + N) % N]) { kerb[i] = 1; break; }

    const side = (s) => {
      const type = new Uint8Array(N), run = new Float32Array(N), kw = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const outer = K[i] * s < 0; // left turn (+K) -> right side (+1) is outer
        const k = Math.abs(K[i]);
        kw[i] = kerb[i] ? (street ? 1.2 : outer ? 2.4 : 1.8) : 0; // wider, flatter kerbs on the outside
        if (street) {
          // Walls close to the road; a little tarmac escape on the outside of tight corners
          type[i] = SURF.TARMAC; run[i] = outer && k > 1 / 60 ? 4.5 : 1.2;
        } else if (oval) {
          // Counter-clockwise bowl: outer wall on the right, inside apron on the left
          type[i] = SURF.TARMAC; run[i] = s === 1 ? 1.4 : 12;
        } else if (outer && k > 1 / 110) { type[i] = SURF.GRAVEL; run[i] = 17; }
        else if (outer && k > 1 / 320) { type[i] = SURF.TARMAC; run[i] = 13; }
        else { type[i] = SURF.GRASS; run[i] = outer ? 10 : 8; }
      }
      // Pit lane: wall between track and lane alongside the garages, and open
      // asphalt where the entry and exit roads cross over to the lane.
      const open = new Uint8Array(N);
      if (def.pit && def.pit.side === s) {
        const P = def.pit;
        for (let m = P.entry; m <= P.exit; m++) {
          const i = this.idx(Math.round(m / this.spacing));
          type[i] = SURF.PIT; kw[i] = 0;
          if (m >= P.from && m <= P.to) run[i] = 2.2;
          else { run[i] = 20; open[i] = 1; }
        }
      }
      // Smooth the barrier line so walls do not jump
      if (def.runMax) for (let i = 0; i < N; i++) if (type[i] !== SURF.PIT) run[i] = Math.min(run[i], def.runMax);
      const runS = smooth(run, 10);
      const barrier = new Float32Array(N);
      for (let i = 0; i < N; i++) barrier[i] = HW[i] + kw[i] + (type[i] === SURF.PIT && !open[i] ? 2.2 : runS[i]);
      return { type, kw, barrier, open };
    };
    this.right = side(1);
    this.left = side(-1);
  }

  idx(i) { return ((i % this.N) + this.N) % this.N; }

  // Height of the track surface at sample i, signed horizontal offset d (+ right).
  surfaceY(i, d) {
    const hw = this.HW[i], t = Math.tan(this.BANK[i]);
    const dd = Math.max(-hw, Math.min(hw, d));
    return this.Y[i] + dd * t;
  }

  surfaceType(i, d) {
    const sd = d >= 0 ? this.right : this.left;
    const a = Math.abs(d), hw = this.HW[i];
    if (a <= hw) return SURF.ROAD;
    if (a <= hw + sd.kw[i]) return SURF.KERB;
    return sd.type[i];
  }

  // Nearest sample to (x, z), searching near a hint index for speed.
  nearest(x, z, hint = -1, window = 40) {
    const { N, X, Z } = this;
    let best = -1, bd = Infinity;
    if (hint < 0) { for (let i = 0; i < N; i++) { const d = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (d < bd) { bd = d; best = i; } } return best; }
    for (let k = -window; k <= window; k++) {
      const i = (hint + k + N) % N;
      const d = (X[i] - x) ** 2 + (Z[i] - z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  // Frame at a sample: centre, flat tangent, flat right, banked up-normal.
  frame(i, out = {}) {
    const tx = this.TX[i], tz = this.TZ[i], b = this.BANK[i];
    out.cx = this.X[i]; out.cy = this.Y[i]; out.cz = this.Z[i];
    out.tx = tx; out.tz = tz; out.ty = this.TY[i];
    out.rx = -tz; out.rz = tx;              // flat right
    // banked up normal = cross(R, T) with R = R0 cos b + Y sin b
    const c = Math.cos(b), s = Math.sin(b);
    const Rx = out.rx * c, Ry = s, Rz = out.rz * c;
    out.nx = Ry * tz - Rz * 0; out.ny = Rz * tx - Rx * tz; out.nz = Rx * 0 - Ry * tx;
    const l = Math.hypot(out.nx, out.ny, out.nz);
    out.nx /= l; out.ny /= l; out.nz /= l;
    out.bank = b;
    return out;
  }

  // World point at sample i, lateral d, with height from the surface rules.
  point(i, d, lift = 0) {
    return [this.X[i] + -this.TZ[i] * d, this.surfaceY(i, d) + lift, this.Z[i] + this.TX[i] * d];
  }

  startPose(slot = 0) {
    // Grid slots behind the start line, staggered left/right
    const back = 10 + slot * 8;
    const i = this.idx(-Math.round(back / this.spacing));
    const d = slot % 2 === 0 ? -3 : 3;
    return { i, d };
  }
}
