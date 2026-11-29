// Arcade-sim car model on the track surface.
// The car moves in the horizontal plane; height and tilt come from the track
// lookup table, so banking, crests and dips match the visuals exactly.
// Banking matters: the usable cornering force includes the bank component of
// gravity, so a banked corner can be taken faster than a flat one.
import { SURF, GRIP, DRAG } from '../tracks/Track.js';

const G = 9.81;
const WHEELBASE = 3.2;
const HALF_WIDTH = 1.0;

export class CarPhysics {
  constructor(track) {
    this.track = track;
    this.tune = {
      vmax: 92,        // m/s (~330 km/h)
      accel: 13,       // m/s² at low speed
      brake: 38,       // m/s² (~4 g)
      downforce: 0.0032,
      steerMax: 0.32,
      steerRate: 3.2,  // how fast the wheel turns (per second)
    };
    this.reset();
  }

  reset(slot = 0) {
    const t = this.track;
    const p = t.startPose(slot);
    this.i = p.i;
    this.x = t.X[p.i] + -t.TZ[p.i] * p.d;
    this.z = t.Z[p.i] + t.TX[p.i] * p.d;
    this.heading = Math.atan2(-t.TX[p.i], -t.TZ[p.i]);
    this.vx = 0; this.vz = 0;
    this.steer = 0;
    this.speed = 0;
    this.distance = 0;
    this.d = p.d;
    this.surface = SURF.ROAD;
    this.lateralG = 0;
    this.slip = 0;
    this.hitWall = 0;
    this.update(0, { throttle: 0, brake: 0, steer: 0 });
  }

  // Put the car back on the racing surface near where it is.
  recover() {
    const t = this.track;
    const i = this.i;
    this.x = t.X[i]; this.z = t.Z[i];
    this.heading = Math.atan2(-t.TX[i], -t.TZ[i]);
    this.vx = this.vz = 0; this.speed = 0;
  }

  update(dt, input) {
    const t = this.track, tune = this.tune;
    // Forward and right in the ground plane (car faces -Z at heading 0)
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
    const grip = GRIP[this.surface];
    const bank = t.BANK[i];
    const onRoad = this.surface === SURF.ROAD || this.surface === SURF.KERB;
    const effBank = onRoad ? bank : 0;

    // Steering: rate-limited, less lock at speed
    const target = input.steer * tune.steerMax / (1 + Math.max(0, vF) / 28);
    const ds = target - this.steer;
    this.steer += Math.sign(ds) * Math.min(Math.abs(ds), tune.steerRate * dt * tune.steerMax);

    // Longitudinal
    let a = 0;
    if (input.throttle > 0) a += input.throttle * tune.accel * Math.max(0, 1 - (vF / tune.vmax) ** 2) * (vF < 0 ? 2 : 1);
    if (input.brake > 0) {
      if (vF > 0.5) a -= input.brake * tune.brake * Math.min(1, grip / 1.3);
      else a -= input.brake * 6;                          // creep backwards when stopped
    }
    a -= 0.00012 * vF * Math.abs(vF);                     // air drag
    a -= Math.sign(vF) * 0.4;                             // rolling
    // Gravity along the slope (crests and dips)
    const along = t.TX[i] * fx + t.TZ[i] * fz;
    a -= G * t.TY[i] * Math.sign(along);
    vF += a * dt;
    vF -= vF * DRAG[this.surface] * dt;
    if (input.throttle === 0 && input.brake === 0 && Math.abs(vF) < 0.4) vF = 0;

    // Lateral: yaw rate from steering, limited by available grip.
    // Banking adds G·sin(bank) when the corner turns into the bank.
    // steer > 0 is right; heading grows when turning left
    let yawRate = -(vF * Math.tan(this.steer)) / WHEELBASE;
    const turnDir = Math.sign(yawRate);
    const bankHelp = G * Math.sin(Math.abs(effBank)) * (turnDir === Math.sign(effBank) ? 1 : -1);
    const aMax = Math.max(2, grip * (G * Math.cos(effBank) + tune.downforce * vF * vF) + (turnDir ? bankHelp : 0));
    const aReq = Math.abs(vF * yawRate);
    this.slip = 0;
    if (aReq > aMax) {
      yawRate *= aMax / aReq;                             // understeer
      this.slip = Math.min(1, (aReq - aMax) / aMax);
      vF -= this.slip * 6 * dt * Math.sign(vF);           // scrub speed
    }
    this.lateralG = Math.min(aReq, aMax) / G;
    this.heading += yawRate * dt;

    // Velocity follows the new heading at a rate set by grip (slides on grass)
    const nfx = -Math.sin(this.heading), nfz = -Math.cos(this.heading);
    const nrx = Math.cos(this.heading), nrz = -Math.sin(this.heading);
    vR *= Math.max(0, 1 - grip * 7 * dt);
    this.vx = nfx * vF + nrx * vR;
    this.vz = nfz * vF + nrz * vR;

    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.distance += vF * dt;

    // Barriers: push back inside and kill the velocity into the wall
    const j = t.nearest(this.x, this.z, i, 6);
    const ex = this.x - t.X[j], ez = this.z - t.Z[j];
    const rX = -t.TZ[j], rZ = t.TX[j];
    const d = ex * rX + ez * rZ;
    const limR = t.right.barrier[j] - HALF_WIDTH, limL = -(t.left.barrier[j] - HALF_WIDTH);
    this.hitWall = Math.max(0, this.hitWall - dt);
    if (d > limR || d < limL) {
      const lim = d > limR ? limR : limL;
      this.x -= rX * (d - lim); this.z -= rZ * (d - lim);
      const vn = this.vx * rX + this.vz * rZ;
      if (Math.sign(vn) === Math.sign(d)) {
        this.vx -= rX * vn * 1.3; this.vz -= rZ * vn * 1.3;
        const loss = Math.min(0.6, Math.abs(vn) / 30);
        this.vx *= 1 - loss; this.vz *= 1 - loss;
        this.hitWall = Math.min(1, Math.abs(vn) / 10);
      }
    }
    this.speed = this.vx * nfx + this.vz * nfz;
    this.y = t.surfaceY(j, d) + (this.surface === SURF.KERB ? 0.06 * Math.sin(this.distance * 6) : 0);
    this.j = j;
  }
}
