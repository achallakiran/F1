// Part-based voxel F1 car. 1 voxel = 0.1 m, so the car is ~5.6 m long and
// ~2 m wide, matching real proportions. Built in "car space":
//   x: 0 (rear) .. 56 (front tip), y: 0 = ground, z: centreline 0, mirrored.
// Parts are separate meshes (body, front wing, rear wing, 4 wheels) so later
// phases can detach a wing, puncture a tyre or swap compounds at pit stops.
import * as THREE from 'three';
import { VoxelGrid, voxelMaterial } from '../voxel/VoxelGrid.js';
import { PALETTE, COMPOUNDS } from './teams.js';

const S = 0.1;               // metres per voxel
const ORIGIN = [28, 0, 0.5]; // car centre on the ground, z voxels centred
const FRONT_AXLE = 44, REAR_AXLE = 12, AXLE_Y = 4;

const DIGITS = {
  0: ['111','101','101','101','111'], 1: ['010','110','010','010','111'],
  2: ['111','001','111','100','111'], 3: ['111','001','111','001','111'],
  4: ['101','101','111','001','001'], 5: ['111','100','111','001','111'],
  6: ['111','100','111','101','111'], 7: ['111','001','001','001','001'],
  8: ['111','101','111','101','111'], 9: ['111','101','111','001','111'],
};

const lum = (hex) => {
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};
const hash = (x, y, z) => {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
};
const round = Math.round;

function makePainter(team) {
  const P = team.primary, Sd = team.secondary, A = team.accent;
  switch (team.pattern) {
    case 'split':   // light top, dark lower body with accent pinstripe
      return (x, y, z) => (y <= 3 ? Sd : (y === 4 && Math.abs(z) >= 5 ? A : P));
    case 'band':    // diagonal sweep across sidepods and engine cover
      return (x, y) => {
        const t = x - y;
        if (t >= 22 && t <= 25) return Sd;
        if (t === 26) return A;
        return P;
      };
    case 'chevron': // forward-pointing chevrons
      return (x, y, z) => {
        const t = (((x - 1.5 * Math.abs(z)) % 16) + 16) % 16;
        return t < 3 && x > 8 && x < 50 ? Sd : P;
      };
    case 'stripe':  // centre racing stripe, dark undertray edge
      return (x, y, z) => (Math.abs(z) <= 1 ? Sd : y <= 2 ? Sd : P);
    case 'fade':    // dithered front-to-rear colour fade
    default:
      return (x, y, z) => {
        const f = Math.min(1, Math.max(0, (x - 8) / 30));
        return hash(x, y, z) < f ? P : Sd;
      };
  }
}

function buildBody(team, paint) {
  const g = new VoxelGrid();
  const C = PALETTE.carbon, C2 = PALETTE.carbon2;

  // Floor / plank and T-tray
  g.box(6, 38, 1, 1, -6, 6, C);
  g.mbox(17, 36, 1, 1, 7, 7, C2);
  g.box(39, 42, 1, 1, -3, 3, C2);

  // Survival cell (tub)
  g.box(22, 35, 2, 5, -4, 4, paint);
  g.box(36, 40, 2, 5, -3, 3, paint);

  // Nose: tapers in width and height down to the front wing
  for (let x = 41; x <= 53; x++) {
    const top = round(5 - (x - 41) * 3 / 12);
    const half = round(3 - (x - 41) * 2 / 12);
    g.box(x, x, 2, top, -half, half, paint);
  }

  // Cockpit opening, seat and surround
  g.box(25, 31, 3, 5, -2, 2, null);
  g.box(25, 31, 2, 2, -2, 2, C2);
  g.box(24, 24, 6, 6, -3, 3, paint);
  g.mbox(25, 31, 6, 6, 3, 3, paint);
  g.box(32, 32, 6, 6, -2, 2, paint);
  g.box(30, 30, 4, 5, -1, 1, C);           // steering wheel
  g.box(30, 30, 5, 5, 0, 0, 0x39ff7a);     // dash display

  // Driver: shoulders, helmet, visor, helmet stripe
  g.box(25, 27, 3, 5, -2, 2, 0x202226);
  g.box(26, 28, 6, 8, -1, 1, team.helmet);
  g.box(28, 28, 7, 7, -1, 1, PALETTE.visor);
  g.box(26, 28, 8, 8, 0, 0, team.accent === team.helmet ? 0xffffff : team.accent);

  // Halo: closed ring at y=9, rear legs, front centre pillar
  const H = PALETTE.halo;
  g.box(24, 24, 9, 9, -3, 3, H);
  g.mbox(25, 29, 9, 9, 3, 3, H);
  g.mbox(30, 30, 9, 9, 2, 2, H);
  g.mbox(31, 31, 9, 9, 1, 1, H);
  g.box(32, 32, 7, 9, 0, 0, H);
  g.mbox(24, 24, 7, 8, 3, 3, H);

  // Airbox / roll hoop with T-cam
  g.box(20, 23, 6, 10, -1, 1, paint);
  g.box(23, 23, 9, 9, 0, 0, 0x08090b);     // intake mouth
  g.box(21, 22, 11, 11, -1, 1, team.accent);

  // Engine cover sweeping down to the gearbox
  for (let x = 6; x <= 21; x++) {
    const half = round(1 + (x - 6) * 3 / 15);
    const top = round(4 + (x - 6) * 3 / 15);
    g.box(x, x, 2, top, -half, half, paint);
  }

  // Shark fin with accent edge
  for (let x = 8; x <= 18; x++) {
    const coverTop = round(4 + (x - 6) * 3 / 15);
    const finTop = round(7 + (x - 8) / 10);
    for (let y = coverTop + 1; y <= finTop; y++)
      g.set(x, y, 0, y === finTop ? team.accent : paint(x, y, 0));
  }

  // Sidepods: coke-bottle taper at rear, undercut, inlet, louvres
  for (let x = 17; x <= 35; x++) {
    const half = x >= 27 ? 7 : round(4 + (x - 17) * 3 / 10);
    for (let z = 4; z <= half; z++) {
      const bottom = z >= 6 ? 3 : 2;
      const top = x < 22 ? round(3 + (x - 17) * 2 / 5) - (z >= 6 ? 1 : 0)
                         : (z >= 6 ? 4 : 5);
      for (let y = bottom; y <= top; y++) {
        g.set(x, y, z, paint(x, y, z));
        g.set(x, y, -z, paint(x, y, -z));
      }
    }
  }
  g.mbox(35, 35, 3, 4, 5, 7, 0x08090b);    // inlets
  for (let x = 23; x <= 29; x += 2) g.mbox(x, x, 5, 5, 4, 5, C2); // louvres

  // Bargeboard vanes
  for (const x of [36, 38]) g.mbox(x, x, 2, 3, 6, 6, C);

  // Mirrors on stalks
  g.mbox(31, 32, 6, 7, 5, 6, paint);
  g.mbox(31, 31, 6, 7, 5, 6, 0x9cc4dc);

  // Gearbox, crash structure, beam wing, diffuser with fences
  g.box(4, 7, 2, 4, -2, 2, C);
  g.box(1, 3, 4, 4, -1, 1, C);
  g.box(2, 4, 6, 6, -5, 5, C);
  g.box(0, 6, 3, 3, -6, 6, C);
  for (const z of [-6, -3, 0, 3, 6]) g.box(0, 5, 1, 2, z, z, C2);

  // Suspension: double wishbones + pushrods, front and rear
  for (const s of [1, -1]) {
    for (const x of [43, 45]) { g.box(x, x, 4, 4, 3 * s, 6 * s, C); }
    for (const x of [42, 46]) { g.box(x, x, 3, 3, 3 * s, 6 * s, C); }
    for (const x of [11, 13]) { g.box(x, x, 4, 4, 3 * s, 6 * s, C); g.box(x, x, 3, 3, 3 * s, 6 * s, C); }
    g.set(44, 5, 3 * s, C); g.set(44, 5, 4 * s, C);
  }
  return g;
}

function buildFrontWing(team) {
  const g = new VoxelGrid();
  const P = team.primary, Sd = team.secondary, A = team.accent;
  // Main plane with neutral centre section and contrasting tips
  g.box(51, 55, 1, 1, -9, 9, (x, y, z) => (Math.abs(z) <= 2 ? Sd : Math.abs(z) >= 8 ? A : P));
  // Stacked flaps rising toward the endplates
  g.mbox(50, 52, 2, 2, 3, 9, Sd);
  g.mbox(49, 50, 3, 3, 5, 9, P);
  g.mbox(49, 49, 4, 4, 7, 9, A);
  // Endplates
  g.mbox(49, 55, 1, 3, 10, 10, P);
  g.mbox(50, 55, 4, 4, 10, 10, A);
  return g;
}

function buildRearWing(team) {
  const g = new VoxelGrid();
  const P = team.primary, Sd = team.secondary, A = team.accent, C = PALETTE.carbon;
  g.box(2, 7, 9, 9, -7, 7, P);              // main plane
  g.box(0, 1, 11, 11, -7, 7, Sd);           // DRS flap
  g.box(2, 2, 10, 10, -7, 7, Sd);
  g.box(4, 4, 5, 8, 0, 0, C);               // swan-neck pillar
  g.mbox(0, 7, 4, 11, 8, 8, P);             // endplates
  g.mbox(0, 7, 12, 12, 8, 8, A);
  g.mbox(5, 7, 4, 5, 8, 8, null);           // endplate cut-out
  // Race number on top of the main plane, readable from the chase camera
  const ink = lum(P) > 0.6 ? 0x111111 : 0xffffff;
  const digits = String(team.number).split('');
  const width = digits.length * 4 - 1;
  let z0 = -Math.floor(width / 2);
  for (const d of digits) {
    DIGITS[d].forEach((row, r) => {
      [...row].forEach((bit, c) => { if (bit === '1') g.set(7 - r, 9, z0 + c, ink); });
    });
    z0 += 4;
  }
  return g;
}

// Wheels use half-size voxels (5 cm) so the tyre reads round while the
// body keeps the chunky 10 cm look of the reference renders.
const WS = 0.05;
function buildWheel(width, compound) {
  const g = new VoxelGrid();
  const R = 7.8;
  for (let x = -8; x <= 7; x++) for (let y = -8; y <= 7; y++) {
    const cx = x + 0.5, cy = y + 0.5, d = Math.hypot(cx, cy);
    if (d > R) continue;
    const ang = Math.atan2(cy, cx);
    for (let z = 0; z < width; z++) {
      const outer = z === width - 1, inner = z === 0;
      let c = PALETTE.tyre;
      if (outer || inner) {
        if (d > 6.3) c = PALETTE.tyreWall;
        else if (d > 5.3) c = outer ? compound : PALETTE.tyreWall;
        else if (d > 4.6) c = outer ? PALETTE.rim : PALETTE.hub;
        else if (d > 1.6) c = outer ? (Math.sin(ang * 5) > 0.5 ? 0x5a5f67 : PALETTE.hub) : PALETTE.carbon2;
        else c = outer ? 0xc9ced4 : PALETTE.hub;
      }
      // Tread shoulder: slightly lighter rubber on the outer edge
      if (!outer && !inner && d > 7.2 && (z === 1 || z === width - 2)) c = PALETTE.tyreWall;
      g.set(x, y, z, c);
    }
  }
  return g;
}

export function buildCar(team, opts = {}) {
  const compound = COMPOUNDS[opts.compound || 'medium'];
  const mat = voxelMaterial();
  const paint = makePainter(team);

  const root = new THREE.Group();          // world: forward = -Z, origin on ground
  root.name = `car-${team.id}`;
  const chassis = new THREE.Group();       // car space: forward = +X
  chassis.rotation.y = Math.PI / 2;
  root.add(chassis);

  const body = buildBody(team, paint).toMesh(mat, S, ORIGIN);
  // Front wing in two halves so either side can break off independently
  const fwGrid = buildFrontWing(team);
  const halves = [new VoxelGrid(), new VoxelGrid()];          // [left, right]
  for (const [k, c] of fwGrid.map) { const [x, y, z] = k.split(',').map(Number); halves[z > 0 ? 1 : 0].set(x, y, z, c); }
  // chassis +z is the car's right side (car faces -Z after the chassis turn)
  const frontWing = new THREE.Group();
  const wingHalves = halves.map((g) => g.toMesh(mat, S, ORIGIN));
  frontWing.add(...wingHalves);
  const rearWing = buildRearWing(team).toMesh(mat, S, ORIGIN);
  const rearPivot = new THREE.Group();
  rearPivot.position.set((4 - ORIGIN[0]) * S, 9 * S, 0);
  rearWing.position.set(-(4 - ORIGIN[0]) * S, -9 * S, 0);
  rearPivot.add(rearWing);
  chassis.add(body, frontWing, rearPivot);

  const wheels = [], steer = [], wheelMeshes = [], pivots = [];
  // Brake glow: a disc on the outer face behind the hub, faded in with heat
  const glows = [];
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const place = (axle, side, width) => {
    const pivot = new THREE.Group();
    pivot.position.set((axle - ORIGIN[0]) * S, AXLE_Y * S, side * 0.7);
    const wheel = buildWheel(width, compound).toMesh(mat, WS, [0, 0, 0]);
    if (side < 0) wheel.rotation.y = Math.PI;   // outer face points outward
    const spin = new THREE.Group();
    spin.add(wheel);
    pivot.add(spin);
    wheelMeshes.push({ mesh: wheel, width });
    pivots.push(pivot);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.012), glowMat);
    glow.position.z = side * (width * WS + 0.008);
    glow.visible = false;
    glows.push(glow);
    pivot.add(glow);
    chassis.add(pivot);
    wheels.push(spin);
    return pivot;
  };
  steer.push(place(FRONT_AXLE, 1, 6), place(FRONT_AXLE, -1, 6));
  place(REAR_AXLE, 1, 8); place(REAR_AXLE, -1, 8);

  // Blinking rain light on the rear crash structure
  const rainLight = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.08, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff2020, emissiveIntensity: 0 })
  );
  rainLight.position.set((0 - ORIGIN[0]) * S - 0.02, 4.5 * S, 0);
  chassis.add(rainLight);

  let voxels = 0;
  chassis.traverse((o) => { if (o.isMesh && o.geometry.index) voxels += o.geometry.index.count / 6; });

  // Model wheel order is FR, FL, RR, RL; the condition model uses FL, FR, RL, RR
  const MAP = [1, 0, 3, 2];
  const baseY = AXLE_Y * S;
  const geoCache = new Map();
  const wheelGeo = (width, comp) => {
    const key = width + ':' + comp;
    if (!geoCache.has(key)) geoCache.set(key, buildWheel(width, comp).toGeometry(WS, [0, 0, 0]));
    return geoCache.get(key);
  };

  return {
    root, chassis, body, frontWing, rearWing, wheels, steer, rainLight, team,
    faces: voxels,
    // side: 0 = left, 1 = right. Returns the world position of the lost part.
    breakWing(side) {
      const m = wingHalves[side];
      if (!m.visible) return null;
      m.visible = false;
      const p = new THREE.Vector3((52 - ORIGIN[0]) * S, 0.2, (side === 0 ? -0.6 : 0.6)).applyMatrix4(chassis.matrixWorld);
      return p;
    },
    damageRearWing(v) { rearPivot.rotation.z = -Math.min(1, v) * 0.45; rearPivot.position.y = 9 * S - Math.min(1, v) * 0.08; },
    repair() { wingHalves.forEach((m) => { m.visible = true; }); rearPivot.rotation.z = 0; rearPivot.position.y = 9 * S; },
    setCompound(id) {
      const comp = COMPOUNDS[id] ?? COMPOUNDS.medium;
      wheelMeshes.forEach((w) => { w.mesh.geometry = wheelGeo(w.width, comp); });
    },
    setWheelsVisible(on) { wheelMeshes.forEach((w) => { w.mesh.visible = on; }); },
    setPuncture(w) { pivots.forEach((p, k) => { p.position.y = MAP.indexOf(k) === w ? baseY - 0.07 : baseY; }); },
    lift(h) { chassis.position.y = h; },
    // Spin wheels by distance travelled (metres) and steer front wheels (radians).
    setBrakeGlow(v) {
      glowMat.opacity = Math.max(0, Math.min(0.85, v));
      const on = glowMat.opacity > 0.01;
      if (glows[0].visible !== on) for (const g of glows) g.visible = on;
    },
    update(distance, steerAngle = 0, rainOn = false, t = 0) {
      const a = -distance / 0.4;
      wheels.forEach((w) => { w.rotation.z = a; });
      steer.forEach((p) => { p.rotation.y = steerAngle; });
      rainLight.material.emissiveIntensity = rainOn ? (Math.sin(t * 12) > 0 ? 3 : 0) : 0;
    },
  };
}
