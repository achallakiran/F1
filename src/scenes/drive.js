// Phase 2 test drive: one car on a generated track with a chase camera that
// rolls with the banking, a start-light sequence and lap timing.
import * as THREE from 'three';
import { Track } from '../tracks/Track.js';
import { buildTrack } from '../tracks/buildTrack.js';
import { buildCar } from '../cars/carModel.js';
import { CarPhysics } from '../physics/CarPhysics.js';

const tmpM = new THREE.Matrix4();
const v3 = () => new THREE.Vector3();

export class DriveScene {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 3600);
    this.baseFov = 62;
    this.scene.add(new THREE.HemisphereLight(0xdfeaff, 0x5a6a40, 1.1));
    this.sun = new THREE.DirectionalLight(0xfff4e0, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -18; sc.right = 18; sc.top = 18; sc.bottom = -18; sc.near = 10; sc.far = 200;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);
    this.time = 0;
    this.camPos = v3(); this.camLook = v3(); this.camUp = new THREE.Vector3(0, 1, 0);
    this.carQ = new THREE.Quaternion();
    this.paused = false;
    this.autopilot = false;
    this.listeners = {};
  }

  on(evt, fn) { this.listeners[evt] = fn; }
  emit(evt, ...a) { this.listeners[evt]?.(...a); }

  load(def, team) {
    if (this.built) {
      this.scene.remove(this.built.group, this.built.sky);
      this.built.group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); } });
    }
    if (this.car) this.scene.remove(this.car.root);
    this.def = def;
    this.track = new Track(def);
    this.built = buildTrack(this.track);
    this.scene.add(this.built.group, this.built.sky);
    this.scene.fog = new THREE.Fog(def.theme.fog, 260, 2300);
    this.scene.background = new THREE.Color(def.theme.fog);
    this.car = buildCar(team);
    this.scene.add(this.car.root);
    this.physics = new CarPhysics(this.track);
    this.restart();
  }

  restart() {
    this.physics.reset(0);
    this.time = 0;
    this.lap = { n: 0, started: false, start: 0, last: null, best: null, marks: [false, false, false], prevI: this.physics.i };
    this.lights = { t: 0, phase: 'on', lit: 0 };
    this.snapCamera = true;
    this.carQ.identity();
    this.place(0);
    for (const pod of this.built.lamps) for (const l of pod) l.material.emissiveIntensity = 0;
  }

  setOrientation(o, w, h) {
    this.camera.aspect = w / h;
    this.baseFov = o === 'portrait' ? 78 : 62;
    this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  // ---- start lights: one pod per second, then all out ----
  updateLights(dt) {
    const L = this.lights;
    if (L.phase === 'go') return true;
    L.t += dt;
    const lit = Math.min(5, Math.floor(L.t / 0.8));
    if (lit !== L.lit) {
      L.lit = lit;
      this.built.lamps.forEach((pod, k) => pod.forEach((l) => { l.material.emissiveIntensity = k < lit ? 4 : 0; }));
      this.emit('lights', lit);
    }
    if (L.t > 0.8 * 5 + 0.9) {
      this.built.lamps.forEach((pod) => pod.forEach((l) => { l.material.emissiveIntensity = 0; }));
      L.phase = 'go';
      this.emit('lights', 'go');
      return true;
    }
    return false;
  }

  autoInput() {
    // Simple lookahead driver used for automated lap tests.
    const p = this.physics, t = this.track;
    const ahead = Math.round(14 + Math.max(0, p.speed) * 0.55);
    const k = t.idx(p.i + ahead);
    const tx = t.X[k], tz = t.Z[k];
    const want = Math.atan2(-(tx - p.x), -(tz - p.z));
    let diff = want - p.heading;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    let kmax = 0;
    const look = Math.round(30 + p.speed * 2.2);
    for (let s = 0; s < look; s += 3) kmax = Math.max(kmax, Math.abs(t.K[t.idx(p.i + s)]));
    const bankBonus = 1 + Math.abs(t.BANK[t.idx(p.i + 30)]) * 1.5;
    const vAllow = Math.sqrt((26 * bankBonus) / Math.max(kmax, 1e-4));
    const tooFast = p.speed > vAllow;
    return { throttle: tooFast ? 0 : 1, brake: p.speed > vAllow + 4 ? 1 : 0, steer: Math.max(-1, Math.min(1, -diff * 3)) };
  }

  step(dt, input) {
    const go = this.updateLights(dt);
    this.time += dt;
    if (!go) return;                       // car held on the grid until lights out
    if (this.autopilot) input = this.autoInput();
    // Two physics substeps per frame for stability at speed
    const h = dt / 2;
    this.physics.update(h, input);
    this.physics.update(h, input);
    this.updateLap();
  }

  updateLap() {
    const p = this.physics, N = this.track.N, L = this.lap;
    const i = p.i;
    for (let q = 0; q < 3; q++) if (Math.abs(i - Math.round((q + 1) * N / 4)) < 40) L.marks[q] = true;
    const crossed = L.prevI > N - 80 && i < 80;
    if (crossed) {
      if (!L.started) { L.started = true; L.start = this.time; L.n = 1; this.emit('lap', L); }
      else if (L.marks.every(Boolean)) {
        const lt = this.time - L.start;
        L.last = lt; L.best = L.best === null ? lt : Math.min(L.best, lt);
        L.start = this.time; L.n++; L.marks = [false, false, false];
        this.emit('lap', L);
      }
    }
    L.prevI = i;
  }

  place(dt) {
    const p = this.physics, t = this.track, j = p.j ?? p.i;
    const f = t.frame(j);
    const fx = -Math.sin(p.heading), fz = -Math.cos(p.heading);
    const along = f.tx * fx + f.tz * fz;
    const F = new THREE.Vector3(fx, f.ty * along, fz).normalize();
    let U = new THREE.Vector3(f.nx, f.ny, f.nz);
    const R = new THREE.Vector3().crossVectors(F, U).normalize();
    U = new THREE.Vector3().crossVectors(R, F).normalize();
    tmpM.makeBasis(R, U, F.clone().negate());
    const q = new THREE.Quaternion().setFromRotationMatrix(tmpM);
    if (this.snapCamera) this.carQ.copy(q); else this.carQ.slerp(q, 1 - Math.exp(-dt * 14));
    this.car.root.quaternion.copy(this.carQ);
    this.car.root.position.set(p.x, p.y, p.z);
    this.car.update(p.distance, -p.steer, false, this.time);

    // Chase camera rolls partly with the banking
    const cu = new THREE.Vector3(0, 1, 0).applyQuaternion(this.carQ);
    const cf = new THREE.Vector3(0, 0, -1).applyQuaternion(this.carQ);
    const pos = this.car.root.position;
    const want = pos.clone().addScaledVector(cf, -7.8).addScaledVector(cu, 2.5);
    const look = pos.clone().addScaledVector(cf, 6).addScaledVector(cu, 0.9);
    const k = this.snapCamera ? 1 : 1 - Math.exp(-dt * 9);
    this.camPos.lerp(want, k); this.camLook.lerp(look, k);
    this.camUp.lerp(new THREE.Vector3(0, 1, 0).lerp(cu, 0.55), k).normalize();
    this.snapCamera = false;
    // Keep the camera above the surface on crests
    const ci = t.nearest(this.camPos.x, this.camPos.z, j, 20);
    const minY = t.Y[ci] + 1.2;
    if (this.camPos.y < minY) this.camPos.y = minY;
    this.camera.position.copy(this.camPos);
    this.camera.up.copy(this.camUp);
    this.camera.lookAt(this.camLook);
    const fov = this.baseFov + Math.min(10, Math.max(0, p.speed) / 9);
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }

    this.built.sky.position.copy(this.camera.position);
    this.sun.position.set(pos.x + 40, pos.y + 90, pos.z + 30);
    this.sun.target.position.copy(pos);
  }

  update(dt, input) {
    if (this.paused) return;
    this.step(dt, input);
    this.place(dt);
  }

  // Run physics without rendering (used by automated lap tests).
  simulate(seconds, fixed = 1 / 60) {
    for (let s = 0; s < seconds; s += fixed) this.step(fixed, { throttle: 0, brake: 0, steer: 0 });
    this.place(1);
  }

  render() { this.renderer.render(this.scene, this.camera); }
}
