// Podium after the race: the top three cars parked behind a voxel podium,
// their drivers on the steps waving, a trophy for the winner, confetti and
// sparkling flashes, under stadium lights. The camera drifts slowly.
import * as THREE from 'three';
import { buildCar } from '../cars/carModel.js';
import { VoxelGrid, voxelMaterial } from '../voxel/VoxelGrid.js';

const STEP = [{ x: 0, h: 1.2 }, { x: -2.3, h: 0.8 }, { x: 2.3, h: 0.5 }]; // P1, P2, P3
const V = 0.1;

function driverModel(team) {
  // Standing driver in overalls (team colours) and helmet; arms separate
  const body = new VoxelGrid();
  for (let y = 0; y < 8; y++) for (const x of [-2, -1, 1, 2]) for (let z = -1; z <= 1; z++) body.set(x, y, z, team.secondary);    // legs
  for (let y = 8; y < 15; y++) for (let x = -3; x <= 3; x++) for (let z = -1; z <= 1; z++) body.set(x, y, z, y === 11 ? team.accent : team.primary);
  for (let y = 15; y < 20; y++) for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) body.set(x, y, z, team.helmet ?? team.primary);
  for (let x = -2; x <= 2; x++) body.set(x, 17, 2, 0x111418); body.set(-2, 18, 2, 0x111418); body.set(2, 18, 2, 0x111418);  // visor
  const mat = voxelMaterial();
  const root = new THREE.Group();
  root.add(body.toMesh(mat, V, [0, 0, 0]));
  const arms = [-1, 1].map((s) => {
    const a = new VoxelGrid();
    for (let y = -6; y <= 0; y++) for (const x of [0]) a.set(x, y, 0, y < -5 ? 0x222 : team.primary);
    const m = a.toMesh(mat, V * 1.2, [0, 0, 0]);
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.38, 1.4, 0);
    pivot.add(m);
    root.add(pivot);
    return pivot;
  });
  return { root, arms };
}

function trophy() {
  const g = new VoxelGrid();
  const gold = 0xf2c014, dark = 0xc79a0a;
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) g.set(x, 0, z, 0x2a2a30);
  for (let y = 1; y < 4; y++) g.set(0, y, 0, dark);
  for (let y = 4; y < 9; y++) { const r = y < 6 ? 1 : 2; for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) g.set(x, y, z, gold); }
  for (const s of [-3, 3]) { g.set(s, 7, 0, gold); g.set(s, 6, 0, gold); }
  return g.toMesh(voxelMaterial(), 0.09, [0, 0, 0]);
}

export class PodiumScene {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c0e14);
    this.scene.fog = new THREE.Fog(0x0c0e14, 18, 40);
    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 100);
    this.scene.add(new THREE.HemisphereLight(0xcfd8ff, 0x201a18, 1.1));
    const spot = new THREE.SpotLight(0xfff0d8, 260, 40, 0.6, 0.5, 1.6);
    spot.position.set(0, 12, 6); spot.target.position.set(0, 0.5, 0);
    this.scene.add(spot, spot.target);
    const fill = new THREE.DirectionalLight(0x8fb0ff, 0.7); fill.position.set(-6, 5, 8); this.scene.add(fill);

    // Floor, podium blocks, back wall with sponsor stripes
    const env = new VoxelGrid();
    for (let x = -60; x < 60; x++) for (let z = -40; z < 30; z++) env.set(x, -1, z, ((x >> 2) + (z >> 2)) & 1 ? 0x1c1f26 : 0x20232b);
    const box = (x0, x1, y0, y1, z0, z1, c) => { for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) env.set(x, y, z, typeof c === 'function' ? c(x, y, z) : c); };
    STEP.forEach((s, i) => {
      const xc = Math.round(s.x / V), hh = Math.round(s.h / V);
      box(xc - 10, xc + 10, 0, hh, -6, 8, (x, y, z) => (y === hh - 1 ? 0xf4f1ea : z === 7 && y > 1 ? [0xf2c014, 0xc0c4cc, 0xc47a3a][i] : 0x2d3036));
    });
    // Riser behind the podium so the cars sit up where they can be seen
    box(-48, 48, 0, 10, -62, -14, (x, y, z) => (y === 9 ? ((x + z) & 1 ? 0x2a2d34 : 0x30333b) : z === -15 && y === 8 ? 0xf2c014 : 0x22252c));
    for (let x = -60; x < 60; x++) for (let y = 0; y < 50; y++) env.set(x, y, -64, y > 18 && y < 30 ? ((x + 120) % 20 < 10 ? 0xd0202e : 0x1d3f7a) : y === 18 || y === 30 ? 0xf2c014 : 0x16181e);
    this.scene.add(env.toMesh(voxelMaterial(), V * 1, [0, 0, 0]));
    // Number plates on the steps
    STEP.forEach((s, i) => {
      const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
      const x = cv.getContext('2d'); x.fillStyle = '#111'; x.font = '900 52px Arial Black, Impact, sans-serif'; x.textAlign = 'center'; x.fillText(String(i + 1), 32, 52);
      const tex = new THREE.CanvasTexture(cv); tex.magFilter = THREE.NearestFilter;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
      m.position.set(s.x, s.h * 0.5, 0.81); this.scene.add(m);
    });
    this.trophy = trophy();
    this.scene.add(this.trophy);

    // Confetti
    this.confettiN = 420;
    this.confetti = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.01, 0.04), new THREE.MeshBasicMaterial({ toneMapped: false }), this.confettiN);
    this.confetti.frustumCulled = false;
    const cols = [0xf2c014, 0xd0202e, 0xffffff, 0x2a7de1, 0x1fd15a];
    this.bits = [];
    const col = new THREE.Color();
    for (let i = 0; i < this.confettiN; i++) {
      this.confetti.setColorAt(i, col.setHex(cols[i % cols.length]));
      this.bits.push(this.spawnBit({}, true));
    }
    this.scene.add(this.confetti);
    this.dummy = new THREE.Object3D();
    this.cars = []; this.drivers = [];
    this.time = 0; this.portrait = false;
  }

  spawnBit(b, initial) {
    b.x = (Math.random() - 0.5) * 9; b.z = (Math.random() - 0.5) * 5 - 0.5;
    b.y = initial ? Math.random() * 7 : 6.5 + Math.random();
    b.vy = -0.6 - Math.random() * 0.6; b.sx = Math.random() * 6; b.sy = Math.random() * 6; b.ph = Math.random() * 6.28;
    return b;
  }

  setup(top3) {
    for (const c of this.cars) this.scene.remove(c.root);
    for (const d of this.drivers) this.scene.remove(d.root);
    this.cars = []; this.drivers = [];
    top3.forEach((team, i) => {
      if (!team) return;
      const s = STEP[i];
      const car = buildCar(team);
      car.root.position.set(s.x * 1.35, 1.0, -3.8 - (i ? 0.4 : 0));
      car.root.rotation.y = Math.PI + (i === 1 ? 0.35 : i === 2 ? -0.35 : 0);   // noses toward the camera
      this.scene.add(car.root); this.cars.push(car);
      const d = driverModel(team);
      d.root.position.set(s.x, s.h, 0.1);
      d.root.scale.setScalar(0.62);
      d.phase = i * 1.3; d.rank = i;
      this.scene.add(d.root); this.drivers.push(d);
    });
    this.trophy.position.set(STEP[0].x + 0.55, STEP[0].h, 0.35);
    this.time = 0;
  }

  setOrientation(o, w, h) {
    this.portrait = o === 'portrait';
    this.camera.aspect = w / h;
    this.camera.fov = this.portrait ? 58 : 36;
    if (this.portrait) this.camera.setViewOffset(w, h, 0, h * 0.24, w, h);
    else this.camera.setViewOffset(w, h, w * 0.27, 0, w, h);
    this.camera.updateProjectionMatrix();
  }

  update(dt) {
    this.time += dt;
    const t = this.time;
    for (const d of this.drivers) {
      // Winner pumps both arms; others wave
      const up = d.rank === 0;
      d.arms.forEach((a, k) => {
        const s = k ? 1 : -1;
        const wave = Math.sin(t * (up ? 7 : 5) + d.phase + k * (up ? 0 : 1.6));
        a.rotation.z = s * (up ? 2.6 + 0.25 * wave : 2.2 + 0.5 * wave);
      });
      d.root.position.y = STEP[d.rank].h + Math.max(0, Math.sin(t * 5 + d.phase)) * (d.rank === 0 ? 0.18 : 0.06);
    }
    this.trophy.rotation.y = t * 0.8;
    for (let i = 0; i < this.confettiN; i++) {
      const b = this.bits[i];
      b.y += b.vy * dt; b.x += Math.sin(t * 1.3 + b.ph) * 0.3 * dt;
      if (b.y < 0) this.spawnBit(b, false);
      this.dummy.position.set(b.x, b.y, b.z);
      this.dummy.rotation.set(t * b.sx, t * b.sy, 0);
      this.dummy.updateMatrix();
      this.confetti.setMatrixAt(i, this.dummy.matrix);
    }
    this.confetti.instanceMatrix.needsUpdate = true;
    const a = Math.sin(t * 0.25) * 0.28;
    const d = this.portrait ? 11.5 : 15;
    this.camera.position.set(Math.sin(a) * d, 2.6, Math.cos(a) * d);
    this.camera.lookAt(0, this.portrait ? 1.3 : 1.1, -0.8);
  }

  render() { this.renderer.render(this.scene, this.camera); }
}
