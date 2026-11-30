// Race tape: every car sampled 10 times a second (position, heading, speed,
// steering, track index, visibility, race position). Kept in memory only;
// a 7-lap race with 10 cars is about 1.5 MB.
const F = 9;            // floats per car per sample
const RATE = 0.1;       // seconds between samples
const MAX_T = 1200;     // stop recording after 20 minutes

export class RaceTape {
  constructor(race) {
    this.race = race;
    this.cars = race.cars.slice();
    this.n = this.cars.length;
    this.cap = 2048;
    this.t = new Float32Array(this.cap);
    this.d = new Float32Array(this.cap * this.n * F);
    this.len = 0;
    this.next = 0;
    this.laps = [0];         // race time when the leader started lap k + 1
    this.maxLap = 1;
    this.N = race.track.N;
  }

  get duration() { return this.len ? this.t[this.len - 1] : 0; }

  record() {
    const R = this.race;
    if (!R.started || R.raceTime < this.next || R.raceTime > MAX_T) return;
    this.next = R.raceTime + RATE;
    if (this.len >= this.cap) this.grow();
    const k = this.len++;
    this.t[k] = R.raceTime;
    let o = k * this.n * F;
    let lead = 1;
    for (const c of this.cars) {
      const p = c.physics;
      this.d[o] = p.x; this.d[o + 1] = p.y; this.d[o + 2] = p.z;
      this.d[o + 3] = p.heading; this.d[o + 4] = p.speed; this.d[o + 5] = p.steer;
      this.d[o + 6] = p.j ?? p.i; this.d[o + 7] = c.model.root.visible ? 1 : 0; this.d[o + 8] = c.pos;
      o += F;
      if (!c.finished) lead = Math.max(lead, c.lap);
    }
    if (lead > this.maxLap && lead <= R.laps) { this.maxLap = lead; this.laps.push(R.raceTime); }
  }

  grow() {
    this.cap *= 2;
    const t = new Float32Array(this.cap); t.set(this.t); this.t = t;
    const d = new Float32Array(this.cap * this.n * F); d.set(this.d); this.d = d;
  }

  // Index of the last sample at or before time
  find(time) {
    let a = 0, b = this.len - 1;
    if (b < 0) return -1;
    if (time >= this.t[b]) return b;
    while (b - a > 1) { const m = (a + b) >> 1; if (this.t[m] <= time) a = m; else b = m; }
    return a;
  }

  // Put every car where it was at `time` (writes into the physics state the
  // camera and the car poser already read)
  apply(time) {
    const k = this.find(time);
    if (k < 0) return;
    const k2 = Math.min(this.len - 1, k + 1);
    const span = this.t[k2] - this.t[k];
    const f = span > 0 ? Math.max(0, Math.min(1, (time - this.t[k]) / span)) : 0;
    const N = this.N;
    this.cars.forEach((c, ci) => {
      const a = (k * this.n + ci) * F, b = (k2 * this.n + ci) * F, D = this.d, p = c.physics;
      const lerp = (j) => D[a + j] + (D[b + j] - D[a + j]) * f;
      let dh = D[b + 3] - D[a + 3];
      while (dh > Math.PI) dh -= 2 * Math.PI;
      while (dh < -Math.PI) dh += 2 * Math.PI;
      let di = D[b + 6] - D[a + 6];
      if (di > N / 2) di -= N; else if (di < -N / 2) di += N;
      const jump = Math.hypot(D[b] - D[a], D[b + 2] - D[a + 2]) > 30;   // pit teleport etc.
      const g = jump ? 0 : f;
      p.x = D[a] + (D[b] - D[a]) * g; p.y = D[a + 1] + (D[b + 1] - D[a + 1]) * g; p.z = D[a + 2] + (D[b + 2] - D[a + 2]) * g;
      p.heading = D[a + 3] + dh * g;
      p.speed = lerp(4); p.steer = lerp(5);
      p.i = p.j = ((Math.round(D[a + 6] + di * g) % N) + N) % N;
      p.vx = -Math.sin(p.heading) * p.speed; p.vz = -Math.cos(p.heading) * p.speed;
      p.kerbHit = 0; p.hitWall = 0; p.bottoming = 0; p.brakeHeat = 0; p.drift = 0; p.slip = 0; p.lockup = false;
      c.replayPos = D[a + 8];
      c.model.root.visible = D[(f < 0.5 ? a : b) + 7] > 0.5;
    });
  }

  // Lap (1-based, of the leader) at time
  lapAt(time) {
    let l = 1;
    for (let k = 1; k < this.laps.length; k++) if (time >= this.laps[k]) l = k + 1;
    return l;
  }
}
