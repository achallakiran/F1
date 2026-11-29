// Voxel particle effects (smoke, gravel, grass, sparks) and skid marks.
// Every system is a single InstancedMesh, so effects cost one draw call each.
import * as THREE from 'three';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const _c = new THREE.Color();
const _e = new THREE.Euler();

export class VoxelParticles {
  constructor(capacity, material, { grow = false, spin = 2 } = {}) {
    this.cap = capacity;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.grow = grow; this.spin = spin;
    this.p = new Float32Array(capacity * 3);
    this.v = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.age = new Float32Array(capacity).fill(1e9);
    this.size = new Float32Array(capacity);
    this.grav = new Float32Array(capacity);
    this.rot = new Float32Array(capacity);
    this.next = 0;
    for (let k = 0; k < capacity; k++) { this.mesh.setMatrixAt(k, _m.makeScale(0, 0, 0)); this.mesh.setColorAt(k, _c.setHex(0xffffff)); }
  }

  spawn(x, y, z, vx, vy, vz, life, size, color, gravity = 0) {
    const k = this.next; this.next = (k + 1) % this.cap;
    this.p[k * 3] = x; this.p[k * 3 + 1] = y; this.p[k * 3 + 2] = z;
    this.v[k * 3] = vx; this.v[k * 3 + 1] = vy; this.v[k * 3 + 2] = vz;
    this.life[k] = life; this.age[k] = 0; this.size[k] = size; this.grav[k] = gravity;
    this.rot[k] = Math.random() * 6.28;
    this.mesh.setColorAt(k, _c.setHex(color));
    this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt) {
    for (let k = 0; k < this.cap; k++) {
      if (this.age[k] >= this.life[k]) { if (this.age[k] < 1e8) { this.mesh.setMatrixAt(k, _m.makeScale(0, 0, 0)); this.age[k] = 1e9; } continue; }
      this.age[k] += dt;
      const t = this.age[k] / this.life[k];
      const o = k * 3;
      this.v[o + 1] -= this.grav[k] * dt;
      const drag = this.grow ? Math.exp(-dt * 2.5) : Math.exp(-dt * 0.6);
      this.v[o] *= drag; this.v[o + 1] *= this.grow ? Math.exp(-dt * 1.2) : 1; this.v[o + 2] *= drag;
      this.p[o] += this.v[o] * dt; this.p[o + 1] += this.v[o + 1] * dt; this.p[o + 2] += this.v[o + 2] * dt;
      const sc = this.grow ? this.size[k] * (1 + t * 3.2) * (1 - t * t) : this.size[k] * (1 - t * t);
      this.rot[k] += dt * this.spin;
      _q.setFromEuler(_e.set(this.rot[k], this.rot[k] * 0.7, 0));
      _m.compose(_p.set(this.p[o], this.p[o + 1], this.p[o + 2]), _q, _s.set(sc, sc, sc));
      this.mesh.setMatrixAt(k, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear() { this.age.fill(1e9); for (let k = 0; k < this.cap; k++) this.mesh.setMatrixAt(k, _m.makeScale(0, 0, 0)); this.mesh.instanceMatrix.needsUpdate = true; }
}

// Skid marks: thin dark strips laid between successive wheel positions.
export class SkidMarks {
  constructor(capacity = 900) {
    this.cap = capacity;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: 0x111214, transparent: true, opacity: 0.55, depthWrite: false }), capacity);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.next = 0;
    this.last = new Map();
    for (let k = 0; k < capacity; k++) this.mesh.setMatrixAt(k, _m.makeScale(0, 0, 0));
  }

  // id: wheel id; up: surface normal (Vector3)
  add(id, pos, up, width = 0.32) {
    const prev = this.last.get(id);
    this.last.set(id, pos.clone());
    if (!prev) return;
    const dir = pos.clone().sub(prev);
    const len = dir.length();
    if (len < 0.05 || len > 4) return;
    dir.divideScalar(len);
    const right = new THREE.Vector3().crossVectors(dir, up).normalize();
    const u = new THREE.Vector3().crossVectors(right, dir);
    _m.makeBasis(right, u, dir).scale(_s.set(width, 0.01, len + 0.05))
      .setPosition(_p.copy(prev).add(pos).multiplyScalar(0.5).addScaledVector(up, 0.03));
    this.mesh.setMatrixAt(this.next, _m);
    this.next = (this.next + 1) % this.cap;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  lift(id) { this.last.delete(id); }
  clear() { for (let k = 0; k < this.cap; k++) this.mesh.setMatrixAt(k, _m.makeScale(0, 0, 0)); this.mesh.instanceMatrix.needsUpdate = true; this.last.clear(); }
}

// Radial speed streaks drawn on a 2D canvas over the view.
export class SpeedLines {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
  }
  draw(amount, w, h) {
    const cv = this.cv;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    cv.style.opacity = amount;
    if (amount <= 0.01) return;
    const c = this.ctx;
    c.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h * 0.46, R = Math.hypot(w, h) / 2;
    c.lineCap = 'square';
    for (let k = 0; k < 46; k++) {
      const a = Math.random() * Math.PI * 2;
      const r0 = R * (0.42 + Math.random() * 0.45);
      const len = 40 + Math.random() * 140 * amount;
      c.strokeStyle = `rgba(255,255,255,${0.12 + Math.random() * 0.22})`;
      c.lineWidth = 1 + Math.random() * 2.5;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      c.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len));
      c.stroke();
    }
  }
}
