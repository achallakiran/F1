// Car condition: tyres (wear + temperature per corner), fuel, engine heat,
// brake fade, wing damage, punctures and reliability faults.
// It turns all of that into multipliers the physics reads every step.
import { SURF } from '../tracks/Track.js';

// Tyre life is given in "clean laps"; sliding, lock-ups, kerbs and banking shorten it
// (racing laps come out at roughly 3.2 / 4.8 / 7.2 laps for S / M / H).
export const COMPOUND = {
  soft:   { id: 'soft',   letter: 'S', grip: 1.06, life: 4.0, warm: 1.6 },
  medium: { id: 'medium', letter: 'M', grip: 1.0,   life: 6.0, warm: 1.0 },
  hard:   { id: 'hard',   letter: 'H', grip: 0.945, life: 9.0, warm: 0.7 },
  inter:  { id: 'inter',  letter: 'I', grip: 1.0,   life: 6.0, warm: 1.2, rain: true },
  wet:    { id: 'wet',    letter: 'W', grip: 1.0,   life: 7.0, warm: 1.4, rain: true },
};

// Grip multiplier for a compound at track wetness w (0 dry .. 1 soaked)
export function wetFactor(c, w) {
  if (c.id === 'inter') return w < 0.15 ? 0.86 + w * 0.4 : 0.95 - 0.12 * Math.max(0, w - 0.6) / 0.4;
  if (c.id === 'wet') return w < 0.3 ? 0.8 + w * 0.2 : Math.min(0.93, 0.86 + (w - 0.3) * 0.25);
  return 1 - 0.42 * Math.pow(w, 0.8);
}
export const FUEL_PER_KM = 1.6; // kg

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Wheel order matches the car model: FL, FR, RL, RR
const LEFT = [true, false, true, false];
const FRONT = [true, true, false, false];

export class CarCondition {
  constructor(compound, laps, trackLength, reliability, rnd = Math.random) {
    this.rnd = rnd;
    this.fit(compound);
    this.fuelPerLap = FUEL_PER_KM * trackLength / 1000;
    this.fuel = this.fuelPerLap * (laps + 0.5);
    this.engineT = 90;
    this.fw = [0, 0];          // front wing damage left/right 0..1
    this.rw = 0;               // rear wing damage 0..1
    this.puncture = -1;        // wheel index or -1
    this.fault = null;         // { type, t }
    this.stops = 0;
    this.used = [compound];
    this.overheatT = 0;
    // Reliability fault, maybe, at a random moment in the race
    const chance = (10 - reliability) * 0.035;
    this.faultAt = rnd() < chance ? 30 + rnd() * laps * 45 : Infinity;
    this.events = [];
    this.wet = 0;              // track wetness, set by the race each step
    this.mods = { grip: 1, frontGrip: 1, power: 1, downforce: 1, steer: 1, brake: 1, pull: 0 };
  }

  fit(compound) {
    this.compound = COMPOUND[compound] || COMPOUND.medium;
    this.wear = [0, 0, 0, 0];
    this.temp = [80, 80, 80, 80];   // tyre blankets: warm from the start
    this.puncture = -1;
  }

  get maxWear() { return Math.max(...this.wear); }
  get frontWingDamage() { return Math.max(this.fw[0], this.fw[1]); }
  emit(type, data) { this.events.push({ type, ...data }); }

  // Called from the race after physics; p = CarPhysics; trackLen for wear scale
  update(dt, p, raceTime, trackLength) {
    const v = Math.max(0, p.speed);
    const ds = v * dt;
    const C = this.compound;

    // ---- tyres ----
    const bank = Math.abs(p.track.BANK[p.i]);
    const turnLeft = p.lastYaw > 0;
    const base = ds / (C.life * trackLength);
    for (let w = 0; w < 4; w++) {
      if (w === this.puncture) { this.wear[w] = 1; continue; }
      let f = 1;
      f += FRONT[w] ? p.slip * 3 + p.lockup * 4 : p.drift * 5 + p.input.throttle * Math.max(0, 1 - v / 50) * 0.6;
      if (p.surface === SURF.KERB) f += 0.8;
      // Outer tyres work harder in banked corners
      const outer = turnLeft ? !LEFT[w] : LEFT[w];
      if (bank > 0.08 && outer) f += bank * 1.6;
      // Overheated tyres wear faster; rain tyres on a dry track cook quickly
      if (this.temp[w] > 115) f += (this.temp[w] - 115) / 20;
      if (C.rain && this.wet < 0.25) f += (0.25 - this.wet) * 8;
      this.wear[w] = clamp(this.wear[w] + base * f * (this.wearMul || 1), 0, 1);
      let target = 55 + v * 0.55 + (FRONT[w] ? p.slip * 60 + p.lockup * 50 : p.drift * 80) + p.lateralG * 8;
      target -= this.wet * 30;                      // water cools the tyres
      if (C.rain && this.wet < 0.25) target += 35;  // rain tyres overheat in the dry
      this.temp[w] += (target - this.temp[w]) * Math.min(1, dt * 0.18 * C.warm);
    }

    // ---- fuel ----
    this.fuel = Math.max(0, this.fuel - (ds / 1000) * FUEL_PER_KM * (0.6 + 0.4 * p.input.throttle) * (1 + 0.08 * p.tow));

    // ---- engine temperature ----
    const target = 92 + (24 * p.tow + 18 * p.dirty + (p.rpm > 11800 ? 8 : 0)) / (this.coolMul || 1) - Math.min(10, v * 0.08) * (this.coolMul || 1);
    this.engineT += (target - this.engineT) * Math.min(1, dt * 0.12);
    if (this.engineT > 122) {
      this.overheatT += dt;
      if (this.overheatT > 6 && !this.fault && this.rnd() < dt * 0.05) this.startFault('misfire');
    } else this.overheatT = Math.max(0, this.overheatT - dt);

    // ---- impacts -> damage (one hit per contact: 0.8 s cooldown) ----
    this.impactCD = Math.max(0, (this.impactCD || 0) - dt);
    if (p.impact && this.impactCD > 0) p.impact = null;
    if (p.impact) {
      const { speed, kind, side } = p.impact;
      p.impact = null;
      this.impactCD = 0.8;
      if (kind === 'wall' && speed > 8.5) {
        const s = side > 0 ? 1 : 0;
        const before = this.fw[s];
        this.fw[s] = clamp(this.fw[s] + (speed - 8.5) / 12, 0, 1);
        if (before < 0.5 && this.fw[s] >= 0.5) this.emit('wing', { side: s });
        if (speed > 17 && this.puncture < 0 && this.rnd() < 0.3) this.setPuncture(side > 0 ? (this.rnd() < 0.5 ? 1 : 3) : (this.rnd() < 0.5 ? 0 : 2));
      } else if (kind === 'nose' && speed > 8) {
        for (const s of [0, 1]) {
          const before = this.fw[s];
          this.fw[s] = clamp(this.fw[s] + (speed - 8) / 16, 0, 1);
          if (before < 0.5 && this.fw[s] >= 0.5) this.emit('wing', { side: s });
        }
      } else if (kind === 'tail' && speed > 11) {
        this.rw = clamp(this.rw + (speed - 11) / 18, 0, 1);
        if (this.rw > 0.4) this.emit('rearwing', {});
      } else if (kind === 'side' && speed > 7 && this.puncture < 0 && this.rnd() < 0.04) {
        this.setPuncture(side > 0 ? 1 : 0);
      }
    }
    // Heavy kerb strikes on a worn tyre can puncture it
    if (p.kerbHit > 0.7 && v > 50 && this.puncture < 0) {
      const w = this.wear.indexOf(this.maxWear);
      if (this.wear[w] > 0.8 && this.rnd() < dt * 0.25) this.setPuncture(w);
    }

    // ---- faults ----
    if (raceTime > this.faultAt && !this.fault) { this.faultAt = Infinity; this.startFault(['misfire', 'gearbox', 'hydraulics'][Math.floor(this.rnd() * 3)]); }
    if (this.fault) { this.fault.t -= dt; if (this.fault.t <= 0) { this.emit('faultEnd', { fault: this.fault.type }); this.fault = null; } }

    this.computeMods(raceTime);
  }

  setPuncture(w) { this.puncture = w; this.wear[w] = 1; this.emit('puncture', { wheel: w }); }
  startFault(type) { this.fault = { type, t: type === 'hydraulics' ? 14 : type === 'gearbox' ? 5 : 8 }; this.emit('fault', { fault: type }); }

  tyreGrip(w) {
    const x = this.wear[w];
    let g = x < 0.75 ? 1 - 0.1 * x : 0.925 - (x - 0.75) * 1.1;
    const T = this.temp[w];
    if (T < 85) g *= 0.9 + 0.1 * clamp((T - 45) / 40, 0, 1);
    else if (T > 120) g *= 1 - Math.min(0.12, (T - 120) / 150);
    return g;
  }

  computeMods(raceTime) {
    const C = this.compound;
    const g = [0, 1, 2, 3].map((w) => (w === this.puncture ? 0.45 : this.tyreGrip(w)));
    const front = (g[0] + g[1]) / 2, rear = (g[2] + g[3]) / 2;
    const m = this.mods;
    m.grip = C.grip * (front + rear) / 2 * wetFactor(C, this.wet);
    m.frontGrip = (front / Math.max(0.3, rear)) * (1 - 0.22 * this.frontWingDamage);
    m.downforce = 1 - 0.3 * this.rw - 0.1 * this.frontWingDamage;
    const weight = 1 - this.fuel * 0.0011;            // heavier = slower
    m.power = (this.fuel <= 0 ? 0.25 : 1) * weight * (this.engineT > 122 ? 0.92 : 1);
    m.steer = 1; m.pull = 0; m.brake = 1;
    if (this.puncture >= 0) { m.pull = LEFT[this.puncture] ? 1 : -1; m.power *= 0.85; }
    if (this.fw[0] !== this.fw[1]) m.pull += (this.fw[0] - this.fw[1]) * 0.4;
    if (this.fault) {
      if (this.fault.type === 'misfire') m.power *= 0.7 + 0.3 * (Math.sin(raceTime * 23) > 0 ? 1 : 0);
      if (this.fault.type === 'hydraulics') m.steer = 0.55;
    }
  }

  // Strategist: the softest compound that lasts the remaining laps (with margin)
  static suggest(lapsLeft, wet = 0) {
    if (wet > 0.6) return 'wet';
    if (wet > 0.25) return 'inter';
    if (lapsLeft <= COMPOUND.soft.life * 0.7) return 'soft';
    if (lapsLeft <= COMPOUND.medium.life * 0.7) return 'medium';
    return 'hard';
  }
}
