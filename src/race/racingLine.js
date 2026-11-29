// Racing line and speed plan, computed once per track.
// Line: an "elastic band" pulled tight around the circuit inside the track
// edges, which naturally finds wide entries, inside apexes and wide exits.
// Speed plan: the cornering limit from the line's curvature (with banking and
// downforce), then braking points worked backwards from every corner.

const G = 9.81;

export function computeRacingLine(track, { margin = 1.3, iterations = 260 } = {}) {
  const { N, X, Z, TX, TZ, HW } = track;
  const off = new Float32Array(N);
  const px = new Float32Array(N), pz = new Float32Array(N);
  const rx = (i) => -TZ[i], rz = (i) => TX[i];

  const scales = [40, 24, 14, 8, 4];
  for (const k of scales) {
    for (let it = 0; it < iterations / scales.length; it++) {
      for (let i = 0; i < N; i++) { px[i] = X[i] + rx(i) * off[i]; pz[i] = Z[i] + rz(i) * off[i]; }
      for (let i = 0; i < N; i++) {
        const a = (i - k + N) % N, b = (i + k) % N;
        const mx = (px[a] + px[b]) / 2, mz = (pz[a] + pz[b]) / 2;
        // project the midpoint onto this sample's lateral axis
        const want = (mx - X[i]) * rx(i) + (mz - Z[i]) * rz(i);
        const lim = HW[i] - margin;
        off[i] += (Math.max(-lim, Math.min(lim, want)) - off[i]) * 0.5;
      }
    }
  }
  // Light smoothing so the AI does not twitch between samples
  const sm = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let s = 0;
    for (let k = -4; k <= 4; k++) s += off[(i + k + N) % N];
    sm[i] = s / 9;
  }
  return sm;
}

export function computeSpeedPlan(track, line, { mu = 1.45, downforce = 0.0032, brake = 30, vmax = 93 } = {}) {
  const { N, X, Z, TX, TZ, BANK, spacing } = track;
  const lx = new Float32Array(N), lz = new Float32Array(N);
  for (let i = 0; i < N; i++) { lx[i] = X[i] - TZ[i] * line[i]; lz[i] = Z[i] + TX[i] * line[i]; }
  const v = new Float32Array(N);
  const curv = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i - 6 + N) % N, b = (i + 6) % N;
    // circumradius through three points
    const ax = lx[a], az = lz[a], bx = lx[i], bz = lz[i], cx = lx[b], cz = lz[b];
    const ab = Math.hypot(bx - ax, bz - az), bc = Math.hypot(cx - bx, cz - bz), ca = Math.hypot(ax - cx, az - cz);
    const cross = Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax));
    curv[i] = cross < 1e-6 ? 0 : (2 * cross) / (ab * bc * ca);
  }
  for (let i = 0; i < N; i++) {
    const k = Math.max(curv[i], 1e-5), b = Math.abs(BANK[i]);
    const num = mu * G * Math.cos(b) + G * Math.sin(b);
    const den = k - mu * downforce;
    v[i] = den <= 0 ? vmax : Math.min(vmax, Math.sqrt(num / den));
  }
  // Braking: two backward passes around the loop
  for (let pass = 0; pass < 2; pass++) {
    for (let i = N - 1; i >= 0; i--) {
      const n = (i + 1) % N;
      v[i] = Math.min(v[i], Math.sqrt(v[n] * v[n] + 2 * brake * spacing));
    }
  }
  return { v, curv };
}
