// AI driver: follows the racing line and speed plan, races other cars.
// Character comes from team stats + difficulty: pace, consistency (mistakes),
// aggression (how early it pulls out to pass) and start reaction.

export const DIFFICULTY = {
  // power: engine strength (separates the levels on flat-out tracks like the oval)
  // develop: how much rivals improve their cars as the player upgrades (at all 15 levels)
  easy:   { id: 'easy',   name: 'EASY',   pace: 0.86,  power: 0.96, develop: 0,     mistake: 0.10, react: [0.35, 0.9], aggression: 0.5 },
  medium: { id: 'medium', name: 'MEDIUM', pace: 0.925, power: 0.98, develop: 0.012, mistake: 0.05, react: [0.2, 0.55], aggression: 0.75 },
  hard:   { id: 'hard',   name: 'HARD',   pace: 0.975, power: 1.0,  develop: 0.025, mistake: 0.02, react: [0.12, 0.32], aggression: 1 },
};

import { profile } from './personality.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class AIDriver {
  constructor(entry, race, diff, rnd) {
    this.e = entry;
    this.race = race;
    this.diff = diff;
    const st = entry.team.stats;
    const skill = (st.power + st.aero + st.grip) / 30;          // 0.6 .. 0.83
    // Personality (driver style) shapes behaviour inside the difficulty level
    const style = entry.isPlayer ? null : profile(entry.team).styleInfo;
    const S = style || { pace: 1, mistake: 1, aggression: 1, react: 1, defend: 0 };
    this.style = style;
    this.pace = diff.pace * S.pace * (0.975 + 0.04 * (skill - 0.7)) + (rnd() - 0.5) * 0.008;
    this.consistency = 1 - diff.mistake * S.mistake * (1.3 - st.reliability / 10);
    this.aggression = diff.aggression * S.aggression * (0.8 + rnd() * 0.4);
    this.startDelay = (diff.react[0] + rnd() * (diff.react[1] - diff.react[0])) * S.react;
    this.defend = S.defend;
    this.defendT = 0;
    this.defendArmed = true;
    this.lane = 0;
    this.mistakeT = 0;
    this.cornerArmed = true;
    this.rnd = rnd;
  }

  input(dt) {
    const e = this.e, p = e.physics, R = this.race, t = R.track;
    const N = t.N, L = t.length;
    const v = Math.max(0, p.speed);
    if (R.raceTime < this.startDelay) return { throttle: 0, brake: 1, steer: 0 };

    const i = p.i;
    const look = Math.round(10 + v * 0.42);
    const li = t.idx(i + look);
    const hw = t.HW[li];
    const lineOff = R.line[li];

    // ---- traffic ----
    let laneTarget = 0;
    let vCap = Infinity;
    const myS = i * t.spacing;
    // A pass in progress stays committed until it is done (or no longer possible)
    if (this.passWho && (this.passWho.retired || R.raceTime > this.passUntil)) this.passWho = null;
    for (const o of R.cars) {
      if (o === e || o.retired || (o.pit && !o.pit.visible)) continue;
      let ds = o.physics.i * t.spacing - myS;
      if (ds > L / 2) ds -= L; else if (ds < -L / 2) ds += L;
      const od = o.physics.d;
      const closing = v - Math.max(0, o.physics.speed);
      const range = Math.max(42, 18 + Math.max(0, closing) * 1.8);
      if (ds > 0 && ds < range) {
        const myPath = lineOff + this.lane;
        // Never drive into the back of a car while still moving out to pass it
        if (Math.abs(od - p.d) < 2.1 && ds < (R.raceTime < 22 ? 24 : 12)) vCap = Math.min(vCap, Math.max(0, o.physics.speed) + Math.max(0, ds - 7) * 0.5);
        const width = o.pit ? 4.5 : 2.5;             // merging cars may still move across
        const left = od - (-hw + 1.2), right = (hw - 1.2) - od;
        if (this.passWho === o) {
          // keep the chosen side while there is room on it
          const room = this.passSide > 0 ? right : left;
          if (room > 2.6) laneTarget = od + this.passSide * 3.1 - lineOff;
          else { this.passWho = null; vCap = Math.min(vCap, Math.max(0, o.physics.speed) + Math.max(0, ds - 13) * 0.45); }
        } else if (Math.abs(od - myPath) < width) {
          const side = right > left ? 1 : -1;
          const room = Math.max(left, right);
          if ((closing > 1.5 * (1.2 - this.aggression) || ds < 14) && room > 3.2) {
            laneTarget = od + side * 3.1 - lineOff;
            if (!this.passWho && !o.pit) { this.passWho = o; this.passSide = side; this.passUntil = R.raceTime + 6; }
          } else {
            vCap = Math.min(vCap, Math.max(0, o.physics.speed) + Math.max(0, ds - 13) * 0.45);
          }
        }
      } else if (this.passWho === o && ds < -4) {
        this.passWho = null;                          // pass complete
      } else if (ds > -7 && ds <= 0 && Math.abs(od - p.d) < 2.8) {
        // alongside: keep space
        const room = R.raceTime < 22 ? 3.4 : 2.8;      // opening lap: give more space
        laneTarget += Math.sign(p.d - od || 1) * Math.max(0, room - Math.abs(od - p.d));
      }
    }
    // Defending: once per straight, move across to cover the inside of the next
    // corner when a car is right on the gearbox. Never while passing someone.
    const vFar0 = R.plan[t.idx(i + 70)];
    if (vFar0 < v * 0.75) this.defendArmed = true;
    if (this.defendT > 0) {
      this.defendT -= dt;
      if (!this.passWho && Math.abs(laneTarget) < 0.5) laneTarget = this.defendLane;
    } else if (this.defend > 0 && this.defendArmed && !this.passWho && !e.finished && !e.pit && R.raceTime > 22
      && vFar0 >= v * 0.97 && v > 25) {
      for (const o of R.cars) {
        if (o === e || o.retired || o.pit || o.finished) continue;
        let ds = o.physics.i * t.spacing - myS;
        if (ds > L / 2) ds -= L; else if (ds < -L / 2) ds += L;
        if (ds < -6 && ds > -26 && Math.abs(o.physics.d - p.d) < 2.6 && o.physics.speed > v + 0.5) {
          this.defendArmed = false;
          if (this.rnd() > this.defend) break;
          // inside of the next real corner (K > 0 = left turn, d > 0 = right)
          let kMax = 0;
          for (let a = 40; a <= 180; a += 10) { const k = t.K[t.idx(i + a)]; if (Math.abs(k) > Math.abs(kMax)) kMax = k; }
          if (Math.abs(kMax) < 1 / 150) break;
          const inside = kMax > 0 ? -1 : 1;
          this.defendLane = inside * (hw - 2.2) - lineOff;
          this.defendT = 2.6;
          R.rivalEvent?.('defend', e, o);
          break;
        }
      }
    }
    // Just rejoined from the pits: hold the track edge for a few seconds
    if (this.holdT > 0) { this.holdT -= dt; laneTarget = this.lane; }
    // Cool-down lap: move off the racing line so cars still racing can pass
    if (e.finished) laneTarget = Math.sign(lineOff || 1) * -1 * (hw - 1.6) - lineOff;
    this.lane += (laneTarget - this.lane) * Math.min(1, dt * (this.passWho ? 3.2 : 1.6));   // decisive when passing
    const targetD = clamp(lineOff + this.lane, -hw + 1.1, hw - 1.1);

    // ---- steering toward a point ahead on the chosen line ----
    const [tx, , tz] = t.point(li, targetD);
    const want = Math.atan2(-(tx - p.x), -(tz - p.z));
    let diff = want - p.heading;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    const steer = clamp(-diff * 3.2, -1, 1);

    // ---- speed ----
    let pace = this.pace;
    if (e.finished) pace *= 0.72;                     // cool-down lap
    if (this.diff.id === 'easy' && R.player && !R.player.finished) {
      // very light rubber band on Easy only
      const gap = e.prog - R.player.prog;
      if (gap > 250) pace *= 0.95; else if (gap < -400) pace *= 1.03;
    }
    // Mistakes: occasionally brake late for a corner
    const vNow = R.plan[t.idx(i + Math.round(v * 0.12))];
    const vFar = R.plan[t.idx(i + 70)];
    if (vFar < v * 0.75) {
      if (this.cornerArmed) {
        this.cornerArmed = false;
        if (this.rnd() > this.consistency) this.mistakeT = 1.6;
      }
    } else if (vFar > v * 0.95) this.cornerArmed = true;
    if (this.mistakeT > 0) { this.mistakeT -= dt; pace *= 1.1; }
    // Opening lap: brake a little earlier into the first corners (no divebombs)
    if (R.raceTime < 22) { pace *= 0.96; this.mistakeT = 0; }

    let vt = Math.min(vNow * pace, vCap);
    // Do not chase the plan while sliding or off the road
    if (p.surface === 2 || p.surface === 3) vt = Math.min(vt, 30);
    const throttle = v < vt - 0.6 ? 1 : v < vt + 0.4 ? 0.35 : 0;
    const brake = v > vt + 1.2 ? clamp((v - vt) / 5, 0.2, 1) : 0;
    return { throttle, brake, steer };
  }
}
