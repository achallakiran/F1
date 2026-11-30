// Arcade-sim car model on the track surface.
// The car moves in the horizontal plane; height and tilt come from the track
// lookup table, so banking, crests and dips match the visuals exactly.
//  - Cornering limit = grip × (g·cos(bank) + downforce) + g·sin(bank)
//  - Weight transfer: braking loads the front (more turn-in), throttle unloads it
//  - Oversteer: throttle + lock at low/mid speed overloads the rear; catchable
//  - Automatic 8-speed gearbox with short shift cuts
//  - Steering assist levels for touch buttons
import { SURF, GRIP, DRAG } from '../tracks/Track.js';

const G = 9.81;
const WHEELBASE = 3.2;
const HALF_WIDTH = 1.0;
const GEAR_TOP = [0, 24, 35, 46, 56, 66, 75, 84, 93]; // m/s at the top of each gear

export const ASSIST = {
  low:    { id: 'low',    name: 'LOW',    rate: 2.4, sens: 24, stab: 0.0 },
  medium: { id: 'medium', name: 'MEDIUM', rate: 3.3, sens: 28, stab: 0.45 },
  high:   { id: 'high',   name: 'HIGH',   rate: 4.6, sens: 34, stab: 0.85 },
};

export class CarPhysics {
  constructor(track) {
    this.track = track;
    this.tune = { vmax: 93, accel: 13.5, brake: 38, downforce: 0.0032, steerMax: 0.32 };
    this.fadeResist = 0;
    this.assist = ASSIST.medium;
    this.perf = { power: 1, grip: 1 };   // team / difficulty / upgrade multipliers
    this.tow = 0;                        // slipstream 0..1 (set by the race each frame)
    this.dirty = 0;                      // dirty air 0..1
    this.reset();
  }

  reset(slot = 0) {
    const t = this.track;
    const p = t.startPose(slot);
    this.i = this.j = p.i;
    this.x = t.X[p.i] + -t.TZ[p.i] * p.d;
    this.z = t.Z[p.i] + t.TX[p.i] * p.d;
    this.heading = Math.atan2(-t.TX[p.i], -t.TZ[p.i]);
    this.vx = 0; this.vz = 0; this.vR = 0;
    this.steer = 0; this.speed = 0; this.distance = 0; this.d = p.d;
    this.surface = SURF.ROAD;
    this.gear = 1; this.rpm = 4000; this.shiftT = 0;
    this.lateralG = 0; this.slip = 0; this.drift = 0; this.lockup = 0;
    this.scrape = 0;
    this.hitWall = 0; this.wallSide = 0; this.kerbHit = 0; this.bottoming = 0; this.light = 0;
    this.brakeHeat = 0; this.input = { throttle: 0, brake: 0, steer: 0 };
    this.tow = 0; this.dirty = 0;
    this.impact = null; this.lastYaw = 0; this.gearStuck = false;
    this.mods = { grip: 1, frontGrip: 1, power: 1, downforce: 1, steer: 1, brake: 1, pull: 0 };
    this.y = t.surfaceY(p.i, p.d);
  }

  recover() {
    const t = this.track, i = this.i;
    this.x = t.X[i]; this.z = t.Z[i];
    this.heading = Math.atan2(-t.TX[i], -t.TZ[i]);
    this.vx = this.vz = 0; this.speed = 0; this.drift = 0;
  }

  updateGear(vF, dt) {
    this.shiftT = Math.max(0, this.shiftT - dt);
    const g = this.gear;
    if (this.gearStuck) { /* gearbox fault: hold the current gear */ }
    else if (g < 8 && vF > GEAR_TOP[g] * 0.97) { this.gear++; this.shiftT = 0.07; }
    else if (g > 1 && vF < GEAR_TOP[g - 1] * 0.82) { this.gear--; this.shiftT = 0.04; }
    const lo = GEAR_TOP[this.gear - 1] * 0.82, hi = GEAR_TOP[this.gear];
    const r = Math.max(0, Math.min(1, (vF - lo) / (hi - lo)));
    this.rpm = vF < 1 ? 4000 : 5200 + r * 7300;
  }

  update(dt, input) {
    const t = this.track, tune = this.tune, A = this.assist;
    this.input = input;
    const fx = -Math.sin(this.heading), fz = -Math.cos(this.heading);
    const rx = Math.cos(this.heading), rz = -Math.sin(this.heading);
    let vF = this.vx * fx + this.vz * fz;
    let vR = this.vx * rx + this.vz * rz;

    // Locate on track
    this.i = t.nearest(this.x, this.z, this.i, 30);
    const i = this.i;
    const dx = this.x - t.X[i], dz = this.z - t.Z[i];
    this.d = dx * -t.TZ[i] + dz * t.TX[i];
    this.surface = t.surfaceType(i, this.d);
    const M = this.mods;
    const grip = GRIP[this.surface] * this.perf.grip * M.grip * (1 - 0.07 * this.dirty);
    const onRoad = this.surface === SURF.ROAD || this.surface === SURF.KERB;
    const effBank = onRoad ? t.BANK[i] : 0;

    // Steering: rate-limited, speed-sensitive lock (assist level), quicker self-centring
    const lock = tune.steerMax / (1 + Math.max(0, vF) / A.sens);
    const target = input.steer * lock;
    const ds = target - this.steer;
    const rate = (input.steer === 0 ? A.rate * 1.4 : A.rate) * tune.steerMax * M.steer;
    this.steer += Math.sign(ds) * Math.min(Math.abs(ds), rate * dt);
    const steerUse = Math.min(1, Math.abs(this.steer) / (lock || 1));

    // Longitudinal: power curve, gearbox cut, brakes, drag, slope
    this.updateGear(Math.max(0, vF), dt);
    let a = 0;
    if (input.throttle > 0) {
      const curve = 0.9 + 0.1 * Math.sin((this.rpm - 5200) / 7300 * Math.PI);
      const vmax = tune.vmax * (0.94 + 0.06 * this.perf.power) * (1 + 0.055 * this.tow);
      a += input.throttle * tune.accel * this.perf.power * M.power * curve * Math.max(0, 1 - (vF / vmax) ** 2) * (vF < 0 ? 2 : 1);
      if (this.shiftT > 0) a *= 0.35;
      if (this.gearStuck && vF > GEAR_TOP[this.gear] * 0.99) a = Math.min(a, 0);
    }
    if (input.brake > 0) {
      const fade = this.brakeHeat > 0.85 ? 0.78 + (this.fadeResist || 0) : 1;
      if (vF > 0.5) a -= input.brake * tune.brake * fade * M.brake * Math.min(1, grip / 1.3);
      else a -= input.brake * 6;
    }
    a -= 0.00012 * (1 - 0.35 * this.tow) * vF * Math.abs(vF);
    a -= Math.sign(vF) * 0.4;
    const along = t.TX[i] * fx + t.TZ[i] * fz;
    a -= G * t.TY[i] * Math.sign(along);
    vF += a * dt;
    vF -= vF * DRAG[this.surface] * dt;
    if (input.throttle === 0 && input.brake === 0 && Math.abs(vF) < 0.4) vF = 0;

    // Lateral grip budget with weight transfer
    let yawRate = -(vF * Math.tan(this.steer)) / WHEELBASE;
    const turnDir = Math.sign(yawRate);
    const bankHelp = G * Math.sin(Math.abs(effBank)) * (turnDir === Math.sign(effBank) ? 1 : -1);
    let aMax = grip * Math.min(1.12, M.frontGrip) * (G * Math.cos(effBank) + tune.downforce * M.downforce * vF * vF) + (turnDir ? bankHelp : 0);
    if (vF > 15) aMax *= 1 + 0.18 * input.brake - 0.05 * input.throttle;
    aMax = Math.max(2, aMax);
    const aReq = Math.abs(vF * yawRate);
    this.slip = 0;
    if (aReq > aMax) {
      yawRate *= aMax / aReq;                                   // understeer
      this.slip = Math.min(1, (aReq - aMax) / aMax);
      vF -= this.slip * 6 * dt * Math.sign(vF);
    }

    // Oversteer: throttle + lock at low/mid speed overloads the rear tyres
    const rearLoad = input.throttle * Math.max(0, 1 - vF / 62) * steerUse * (1.6 / grip);
    const threshold = 0.32 + A.stab * 0.3;
    const over = vF > 8 ? Math.max(0, rearLoad - threshold) : 0;
    this.drift += (Math.min(1, over * 2.2) - this.drift) * Math.min(1, dt * 4);
    if (this.drift > 0.02) yawRate += turnDir * this.drift * 0.9;

    // Kerbs at speed unsettle the car
    this.kerbHit = Math.max(0, this.kerbHit - dt * 3);
    if (this.surface === SURF.KERB && vF > 55) {
      this.kerbHit = Math.min(1, this.kerbHit + dt * 6);
      yawRate += (Math.random() - 0.5) * 0.04 * (1 - A.stab * 0.5);
    }

    // Puncture / uneven wing damage pulls the car to one side
    if (M.pull) yawRate += M.pull * 0.07 * Math.min(1, Math.max(0, vF) / 30);
    this.lastYaw = yawRate;
    this.lateralG = Math.min(aReq, aMax) / G;
    this.heading += yawRate * dt;

    // Velocity realigns to the heading at a rate set by grip; slides when the rear is loose
    const nfx = -Math.sin(this.heading), nfz = -Math.cos(this.heading);
    const nrx = Math.cos(this.heading), nrz = -Math.sin(this.heading);
    const align = grip * 7 * (1 - Math.min(0.85, this.drift * 0.9)) * (1 + A.stab * 0.3);
    vR *= Math.max(0, 1 - align * dt);
    this.vx = nfx * vF + nrx * vR;
    this.vz = nfz * vF + nrz * vR;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.distance += vF * dt;
    this.vR = vR;

    // Lock-ups and brake heat
    this.lockup = input.brake > 0 && vF > 22 && (steerUse > 0.6 || grip < 1) ? 1 : 0;
    this.brakeHeat = Math.min(1, Math.max(0, this.brakeHeat + (input.brake * Math.max(0, vF) * 0.012 - this.brakeHeat * 0.7) * dt));

    // Crest / compression: vertical acceleration from the track profile
    const curvV = (t.TY[t.idx(i + 2)] - t.TY[t.idx(i - 2)]) / (4 * t.spacing);
    const aV = curvV * vF * vF;
    this.bottoming = aV > 6 ? Math.min(1, (aV - 6) / 8) : 0;
    this.light = aV < -4 ? Math.min(1, (-aV - 4) / 6) : 0;

    // Barriers
    const j = t.nearest(this.x, this.z, i, 6);
    const ex = this.x - t.X[j], ez = this.z - t.Z[j];
    const rX = -t.TZ[j], rZ = t.TX[j];
    const d = ex * rX + ez * rZ;
    const limR = t.right.barrier[j] - HALF_WIDTH, limL = -(t.left.barrier[j] - HALF_WIDTH);
    this.hitWall = Math.max(0, this.hitWall - dt * 2);
    this.scrape = Math.max(0, this.scrape - dt * 1.5);
    let scraping = false;
    if (d > limR || d < limL) {
      const lim = d > limR ? limR : limL;
      this.x -= rX * (d - lim); this.z -= rZ * (d - lim);
      const vn = this.vx * rX + this.vz * rZ;
      if (Math.sign(vn) === Math.sign(d)) {
        // Slide along the wall: cancel the inward speed (tiny rebound) and lose
        // speed by how square the hit was, so a glancing touch costs little.
        this.vx -= rX * vn * 1.08; this.vz -= rZ * vn * 1.08;
        const loss = Math.min(0.55, Math.abs(vn) / 20);
        this.vx *= 1 - loss; this.vz *= 1 - loss;
        this.hitWall = Math.max(this.hitWall, Math.min(1, Math.abs(vn) / 10 + 0.2));
        this.wallSide = Math.sign(d);
        scraping = true;
        // Staying on the wall gets expensive: scrape drag grows with contact time
        // (a touch costs a little, riding the wall for a second costs about half the speed)
        this.scrape = Math.min(1.5, this.scrape + dt * 2.5);
        const soft = this.assist === ASSIST.high ? 0.6 : 1;
        const drag = dt * (0.25 + 0.55 * Math.min(1, this.scrape)) * soft;
        this.vx *= 1 - drag; this.vz *= 1 - drag;
        if (!this.impact || this.impact.speed < Math.abs(vn)) this.impact = { speed: Math.abs(vn), kind: 'wall', side: Math.sign(d) };
        this.drift = 0;
      }
    }
    this.scraping = scraping;
    this.speed = this.vx * nfx + this.vz * nfz;
    this.y = t.surfaceY(j, d) + (this.surface === SURF.KERB ? 0.05 * Math.sin(this.distance * 7) : 0);
    this.j = j;
    this.d = d;
  }
}
