// Player car upgrades, bought with points earned in races. Saved in
// localStorage, applied to the player's car whichever team is chosen.
export const PARTS = [
  { id: 'engine',  name: 'ENGINE',  icon: 'i-go',    desc: '+2.5% power per level' },
  { id: 'aero',    name: 'AERO',    icon: 'i-wing',  desc: '+6% downforce per level' },
  { id: 'brakes',  name: 'BRAKES',  icon: 'i-brake', desc: '+5% braking, less fade' },
  { id: 'tyres',   name: 'TYRES',   icon: 'i-wheel', desc: '+1.2% grip, -10% wear' },
  { id: 'cooling', name: 'COOLING', icon: 'i-temp',  desc: 'Engine runs cooler' },
];
export const COSTS = [15, 30, 55];          // price of level 1, 2, 3 (full car: 500 points)
export const MAX_LEVEL = 3;

const KEY = 'vgp.upg';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };

export function levels() {
  const l = read();
  const out = {};
  for (const p of PARTS) out[p.id] = Math.max(0, Math.min(MAX_LEVEL, l[p.id] | 0));
  return out;
}
export function points() { try { return +localStorage.getItem('vgp.points') || 0; } catch { return 0; } }
export function nextCost(id) { const l = levels()[id]; return l >= MAX_LEVEL ? null : COSTS[l]; }

export function buy(id) {
  const cost = nextCost(id), pts = points();
  if (cost === null || pts < cost) return false;
  const l = levels(); l[id]++;
  try { localStorage.setItem(KEY, JSON.stringify(l)); localStorage.setItem('vgp.points', String(pts - cost)); } catch { return false; }
  return true;
}

// Points for a race: championship points + 5 for finishing, scaled by rival level
export function racePoints(champPoints, finished, difficultyId) {
  const mult = { easy: 1, medium: 1.5, hard: 2 }[difficultyId] || 1;
  return Math.round(((champPoints || 0) + (finished ? 5 : 0)) * mult);
}

// Apply to the player's physics + condition at the start of a race
export function applyUpgrades(car) {
  const l = levels(), p = car.physics, c = car.cond;
  p.baseTune ||= { ...p.tune };
  p.tune = { ...p.baseTune };     // restarts must not stack upgrades
  p.perf.power *= 1 + 0.025 * l.engine;
  p.perf.grip *= 1 + 0.012 * l.tyres;
  p.tune.downforce *= 1 + 0.06 * l.aero;
  p.tune.brake *= 1 + 0.05 * l.brakes;
  p.fadeResist = 0.15 * l.brakes;
  c.wearMul = 1 - 0.1 * l.tyres;
  c.coolMul = 1 + 0.25 * l.cooling;
  return l;
}
