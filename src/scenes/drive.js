// Test drive: one car on a generated track. Five camera views, start lights,
// lap timing, and voxel effects (smoke, skids, spray, sparks, brake glow).
import * as THREE from 'three';
import { Track, SURF } from '../tracks/Track.js';
import { buildTrack } from '../tracks/buildTrack.js';
import { buildCar } from '../cars/carModel.js';
import { CarPhysics, ASSIST } from '../physics/CarPhysics.js';
import { VoxelParticles, SkidMarks } from '../fx/effects.js';

const tmpM = new THREE.Matrix4();
const V = () => new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export const CAMERAS = [
  { id: 'chase', name: 'CHASE' },
  { id: 'high', name: 'HIGH CHASE' },
  { id: 'cockpit', name: 'COCKPIT' },
  { id: 'tv', name: 'TV CAMERA' },
  { id: 'top', name: 'TOP DOWN' },
];

// Wheel contact points in car space (car faces -Z)
const WHEELS = [
  { id: 'fl', p: new THREE.Vector3(-0.85, 0.02, -1.6), rear: false },
  { id: 'fr', p: new THREE.Vector3(0.85, 0.02, -1.6), rear: false },
  { id: 'rl', p: new THREE.Vector3(-0.9, 0.02, 1.6), rear: true },
  { id: 'rr', p: new THREE.Vector3(0.9, 0.02, 1.6), rear: true },
];

const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } },
};

export class DriveScene {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 3600);
    this.orientation = 'landscape';
    this.scene.add(new THREE.HemisphereLight(0xdfeaff, 0x5a6a40, 1.1));
    this.sun = new THREE.DirectionalLight(0xfff4e0, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -18; sc.right = 18; sc.top = 18; sc.bottom = -18; sc.near = 10; sc.far = 200;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);

    // Effects (one draw call each)
    this.smoke = new VoxelParticles(260, new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.55, depthWrite: false }), { grow: true, spin: 0.8 });
    this.debris = new VoxelParticles(260, new THREE.MeshLambertMaterial(), { spin: 6 });
    this.sparks = new VoxelParticles(160, new THREE.MeshBasicMaterial({ toneMapped: false }), { spin: 10 });
    this.skids = new SkidMarks(900);
    this.scene.add(this.smoke.mesh, this.debris.mesh, this.sparks.mesh, this.skids.mesh);

    this.time = 0;
    this.camPos = V(); this.camLook = V(); this.camUp = UP.clone();
    this.carQ = new THREE.Quaternion();
    this.paused = false;
    this.autopilot = false;
    this.listeners = {};
    this.camIndex = Math.max(0, CAMERAS.findIndex((c) => c.id === store.get('vgp.cam', 'chase')));
    this.assistId = store.get('vgp.assist', 'medium');
    if (!ASSIST[this.assistId]) this.assistId = 'medium';
    this.blendT = 0;
    this.tvSide = 1;
    this.emitAcc = 0;
  }

  on(evt, fn) { this.listeners[evt] = fn; }
  emit(evt, ...a) { this.listeners[evt]?.(...a); }

  get cameraMode() { return CAMERAS[this.camIndex]; }
  cycleCamera() {
    this.camIndex = (this.camIndex + 1) % CAMERAS.length;
    store.set('vgp.cam', this.cameraMode.id);
    this.blendT = this.cameraMode.id === 'tv' ? 0 : 0.6;
    this.tvAnchor = null;
    return this.cameraMode;
  }
  cycleAssist() {
    const ids = Object.keys(ASSIST);
    this.assistId = ids[(ids.indexOf(this.assistId) + 1) % ids.length];
    store.set('vgp.assist', this.assistId);
    if (this.physics) this.physics.assist = ASSIST[this.assistId];
    return ASSIST[this.assistId];
  }

  load(def, team) {
    if (this.built) {
      this.scene.remove(this.built.group, this.built.sky);
      this.built.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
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
    this.physics.assist = ASSIST[this.assistId];
    this.restart();
  }

  restart() {
    this.physics.reset(0);
    this.time = 0;
    this.lap = { n: 0, started: false, start: 0, last: null, best: null, marks: [false, false, false], prevI: this.physics.i };
    this.lights = { t: 0, phase: 'on', lit: 0 };
    this.snapCamera = true;
    this.carQ.identity();
    this.smoke.clear(); this.debris.clear(); this.sparks.clear(); this.skids.clear();
    for (const pod of this.built.lamps) for (const l of pod) l.material.emissiveIntensity = 0;
    this.place(0);
  }

  setOrientation(o, w, h) {
    this.orientation = o;
    this.camera.aspect = w / h;
    this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  // ---- start lights: one pod at a time, then all out ----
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
    const p = this.physics, t = this.track;
    const ahead = Math.round(14 + Math.max(0, p.speed) * 0.55);
    const k = t.idx(p.i + ahead);
    const want = Math.atan2(-(t.X[k] - p.x), -(t.Z[k] - p.z));
    let diff = want - p.heading;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    let kmax = 0;
    const look = Math.round(30 + p.speed * 2.2);
    for (let s = 0; s < look; s += 3) kmax = Math.max(kmax, Math.abs(t.K[t.idx(p.i + s)]));
    const bankBonus = 1 + Math.abs(t.BANK[t.idx(p.i + 30)]) * 1.5;
    const vAllow = Math.sqrt((26 * bankBonus) / Math.max(kmax, 1e-4));
    return { throttle: p.speed > vAllow ? 0 : 1, brake: p.speed > vAllow + 4 ? 1 : 0, steer: Math.max(-1, Math.min(1, -diff * 3)) };
  }

  step(dt, input) {
    const go = this.updateLights(dt);
    this.time += dt;
    if (!go) return;
    if (this.autopilot) input = this.autoInput();
    const h = dt / 2;
    this.physics.update(h, input);
    this.physics.update(h, input);
    this.updateLap();
  }

  updateLap() {
    const p = this.physics, N = this.track.N, L = this.lap;
    const i = p.i;
    for (let q = 0; q < 3; q++) if (Math.abs(i - Math.round((q + 1) * N / 4)) < 40) L.marks[q] = true;
    if (L.prevI > N - 80 && i < 80) {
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

  // ---------------- effects ----------------
  updateEffects(dt) {
    const p = this.physics, root = this.car.root;
    const sp = Math.max(0, p.speed);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.carQ);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.carQ);
    const vel = new THREE.Vector3(p.vx, 0, p.vz);
    const wpos = WHEELS.map((w) => w.p.clone().applyMatrix4(root.matrixWorld));

    this.emitAcc += dt;
    const tick = this.emitAcc > 1 / 40;
    if (tick) this.emitAcc = 0;

    // Tyre smoke + skid marks
    const onRoad = p.surface === SURF.ROAD || p.surface === SURF.KERB;
    WHEELS.forEach((w, k) => {
      const rearSlide = w.rear && (p.drift > 0.12 || (p.slip > 0.5 && sp > 20));
      const frontSlide = !w.rear && (p.lockup || p.slip > 0.45);
      const sliding = onRoad && sp > 6 && (rearSlide || frontSlide);
      if (sliding) {
        this.skids.add(w.id, wpos[k], up, w.rear ? 0.38 : 0.3);
        if (tick) {
          const s = 0.35 + Math.random() * 0.25;
          this.smoke.spawn(wpos[k].x, wpos[k].y + 0.2, wpos[k].z,
            vel.x * 0.25 + (Math.random() - 0.5) * 2, 1 + Math.random(), vel.z * 0.25 + (Math.random() - 0.5) * 2,
            1.1 + Math.random() * 0.6, s, Math.random() < 0.5 ? 0xc9ccd0 : 0xd8dadd);
        }
      } else this.skids.lift(w.id);
    });

    // Gravel and grass spray
    if (tick && sp > 4 && (p.surface === SURF.GRAVEL || p.surface === SURF.GRASS)) {
      const cols = p.surface === SURF.GRAVEL ? [0xd8c38c, 0xbfa874, 0x9a8862] : [0x4f9a3a, 0x6b4a2b, 0x3e7e2e];
      for (let k = 0; k < Math.min(6, 1 + sp / 10); k++) {
        const w = wpos[2 + (k & 1)];
        const back = fwd.clone().multiplyScalar(-(2 + Math.random() * sp * 0.25));
        this.debris.spawn(w.x, w.y + 0.15, w.z, back.x + (Math.random() - 0.5) * 3, 2 + Math.random() * 4, back.z + (Math.random() - 0.5) * 3,
          0.7 + Math.random() * 0.4, 0.09 + Math.random() * 0.1, cols[k % 3], 14);
      }
      if (p.surface === SURF.GRAVEL) {
        const w = wpos[2 + (Math.random() < 0.5 ? 0 : 1)];
        this.smoke.spawn(w.x, w.y + 0.3, w.z, (Math.random() - 0.5), 0.8, (Math.random() - 0.5), 1.3, 0.5, 0xd9c99d);
      }
    }

    // Sparks: wall hits, plank bottoming on compressions, kerb strikes
    const sparkAt = (pt, n, spread) => {
      for (let k = 0; k < n; k++) {
        this.sparks.spawn(pt.x, pt.y + 0.1, pt.z,
          vel.x * 0.6 + (Math.random() - 0.5) * spread, 1 + Math.random() * 3, vel.z * 0.6 + (Math.random() - 0.5) * spread,
          0.25 + Math.random() * 0.3, 0.05 + Math.random() * 0.04, Math.random() < 0.6 ? 0xffb02e : 0xfff1a8, 9);
      }
    };
    if (p.hitWall > 0.4 && sp > 8) {
      const side = new THREE.Vector3(p.wallSide, 0, 0).applyQuaternion(this.carQ);
      sparkAt(root.position.clone().addScaledVector(side, 1.0), 4, 6);
    }
    if (tick && p.bottoming > 0.1 && sp > 40) sparkAt(root.position.clone().addScaledVector(fwd, 0.4), Math.ceil(p.bottoming * 5), 3);
    if (tick && p.kerbHit > 0.6 && sp > 55 && Math.random() < 0.4) sparkAt(root.position, 2, 3);

    this.car.setBrakeGlow(p.brakeHeat * 1.4 - 0.15);
    this.smoke.update(dt); this.debris.update(dt); this.sparks.update(dt);
  }

  // ---------------- car + camera ----------------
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
    this.car.root.updateMatrixWorld();
    this.car.update(p.distance, -p.steer, false, this.time);

    const mode = this.cameraMode.id;
    const cu = new THREE.Vector3(0, 1, 0).applyQuaternion(this.carQ);
    const cf = new THREE.Vector3(0, 0, -1).applyQuaternion(this.carQ);
    const cr = new THREE.Vector3(1, 0, 0).applyQuaternion(this.carQ);
    const pos = this.car.root.position;
    const portrait = this.orientation === 'portrait';
    let want, look, up, rate = 9, fovAdd = 0, near = 0.3;

    if (mode === 'chase') {
      const back = portrait ? 9.5 : 7.8, hgt = portrait ? 3.1 : 2.5;
      want = pos.clone().addScaledVector(cf, -back).addScaledVector(cu, hgt);
      look = pos.clone().addScaledVector(cf, 6).addScaledVector(cu, 0.9);
      up = UP.clone().lerp(cu, 0.55);
    } else if (mode === 'high') {
      want = pos.clone().addScaledVector(cf, portrait ? -15 : -12.5).addScaledVector(cu, portrait ? 7 : 5.4);
      look = pos.clone().addScaledVector(cf, 10).addScaledVector(cu, 0.4);
      up = UP.clone().lerp(cu, 0.4);
      fovAdd = -4;
    } else if (mode === 'cockpit') {
      // Onboard view from just above and behind the helmet (T-cam height)
      want = pos.clone().addScaledVector(cu, 1.22).addScaledVector(cf, 0.2);
      look = want.clone().addScaledVector(cf, 30).addScaledVector(cu, -1.0);
      up = cu.clone();
      rate = 60; fovAdd = 6; near = 0.05;
    } else if (mode === 'tv') {
      // Trackside TV camera on a tower: holds a spot ahead, pans as the car
      // passes, then cuts to the next tower further down the track.
      const a = this.tvAnchor;
      const ahead = a ? (a.x - pos.x) * cf.x + (a.z - pos.z) * cf.z : 0;
      if (!a || ahead < -45 || pos.distanceTo(a) > 280) {
        const ti = t.idx(j + Math.round(150 / t.spacing));
        const side = (this.tvSide *= -1);
        const sd = side > 0 ? t.right : t.left;
        const d = side * (sd.barrier[ti] + 14);
        const [x, y, z] = t.point(ti, d);
        this.tvAnchor = new THREE.Vector3(x, Math.max(y, t.Y[ti]) + 11, z);
        this.snapCamera = true;
      }
      want = this.tvAnchor.clone();
      look = pos.clone().addScaledVector(cf, 3);
      up = UP.clone();
      rate = 60; fovAdd = -24;
    } else {
      want = pos.clone().addScaledVector(cf, portrait ? 10 : 6); want.y = pos.y + (portrait ? 62 : 46);
      look = pos.clone().addScaledVector(cf, portrait ? 10 : 6);
      up = cf.clone().setY(0).normalize();
      rate = 6; fovAdd = -14;
    }

    let k;
    if (this.snapCamera) k = 1;
    else if (mode === 'tv') k = 1;
    else if (this.blendT > 0) { this.blendT -= dt; k = 1 - Math.exp(-dt * 6); }
    else k = mode === 'cockpit' ? 1 : 1 - Math.exp(-dt * rate);
    this.camPos.lerp(want, k); this.camLook.lerp(look, k);
    this.camUp.lerp(up, k).normalize();
    this.snapCamera = false;

    if (mode !== 'cockpit' && mode !== 'top') {
      const ci = t.nearest(this.camPos.x, this.camPos.z, j, 40);
      const minY = t.Y[ci] + 1.2;
      if (this.camPos.y < minY) this.camPos.y = minY;
    }

    // Camera shake: kerbs, compressions, wall hits, high-speed rumble
    const sp = Math.max(0, p.speed);
    const shake = p.kerbHit * 0.05 + p.hitWall * 0.22 + p.bottoming * 0.08 + (sp > 60 ? (sp - 60) / 30 * 0.012 : 0);
    const sh = mode === 'top' || mode === 'tv' ? shake * 0.3 : shake;
    this.camera.position.copy(this.camPos).add(new THREE.Vector3((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh));
    this.camera.up.copy(this.camUp);
    this.camera.lookAt(this.camLook);
    const base = portrait ? 74 : 60;
    const fov = base + fovAdd + (mode === 'top' || mode === 'tv' ? 0 : Math.min(12, sp / 8));
    if (Math.abs(this.camera.fov - fov) > 0.05 || this.camera.near !== near) {
      this.camera.fov = fov; this.camera.near = near; this.camera.updateProjectionMatrix();
    }

    this.built.sky.position.copy(this.camera.position);
    this.sun.position.set(pos.x + 40, pos.y + 90, pos.z + 30);
    this.sun.target.position.copy(pos);
  }

  update(dt, input) {
    if (this.paused) return;
    this.step(dt, input);
    this.place(dt);
    this.updateEffects(dt);
  }

  simulate(seconds, fixed = 1 / 60) {
    for (let s = 0; s < seconds; s += fixed) this.step(fixed, { throttle: 0, brake: 0, steer: 0 });
    this.place(1);
  }

  render() { this.renderer.render(this.scene, this.camera); }
}
