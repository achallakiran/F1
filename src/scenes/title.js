// Title screen in the Voxel Bikes style: a low three-quarter close-up of the
// player's car cruising down the pit straight while the world scrolls past.
// Warm afternoon light, waving fans behind the fence, flags, sponsor boards,
// layered hills. The car stays put; the sections loop around it.
import * as THREE from 'three';
import { buildCar } from '../cars/carModel.js';

const SEC = 16, COUNT = 9, SPEED = 26;   // section length (m), sections, scroll speed (m/s)

function seeded(seed) { return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }; }

// Merge plain coloured boxes into one geometry (flat-shaded, vertex colours)
function batch(boxes) {
  const pos = [], nor = [], col = [], idx = [];
  const c = new THREE.Color();
  const F = [
    [[1, 0, 0], [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]]],
    [[-1, 0, 0], [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]]],
    [[0, 1, 0], [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]]],
    [[0, -1, 0], [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]]],
    [[0, 0, 1], [[1, -1, 1], [1, 1, 1], [-1, 1, 1], [-1, -1, 1]]],
    [[0, 0, -1], [[-1, -1, -1], [-1, 1, -1], [1, 1, -1], [1, -1, -1]]],
  ];
  let v = 0;
  for (const [x, y, z, w, h, d, hex] of boxes) {
    c.setHex(hex);
    for (const [n, q] of F) {
      if (n[1] === -1) continue;                 // bottoms are never seen
      for (const p of q) { pos.push(x + p[0] * w / 2, y + p[1] * h / 2, z + p[2] * d / 2); nor.push(...n); col.push(c.r, c.g, c.b); }
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

const MAT = new THREE.MeshLambertMaterial({ vertexColors: true });

export class TitleScene {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.2, 260);
    this.scene.background = new THREE.Color(0xa9d2d6);
    this.scene.fog = new THREE.Fog(0xb4cfd2, 40, 150);
    this.scene.add(new THREE.HemisphereLight(0xffecd0, 0x8a6e6a, 1.9));
    const sun = new THREE.DirectionalLight(0xffe2c0, 2.3);
    sun.position.set(14, 18, -10);
    this.scene.add(sun);
    this.time = 0; this.dist = 0; this.portrait = false;

    // Ground and far hills (static)
    const far = [];
    far.push([-40, -0.6, 0, 200, 1, 260, 0x7f8a5a]);
    far.push([30, -0.6, 0, 60, 1, 260, 0x86905e]);
    const rnd = seeded(11);
    for (let i = 0; i < 16; i++) {
      const z = -120 + i * 16 + rnd() * 6;
      far.push([-70 - rnd() * 8, 2 + rnd() * 3, z, 18, 6 + rnd() * 8, 18, i % 2 ? 0x8fa79c : 0x9fb5aa]);
      far.push([-95, 4 + rnd() * 4, z + 8, 22, 12 + rnd() * 10, 20, 0xadc1b8]);
    }
    this.scene.add(new THREE.Mesh(batch(far), MAT));

    this.sections = [];
    this.arms = [];
    this.marker = new THREE.Object3D();
    const shirts = [0xcf263d, 0xffe5d5, 0x376d78, 0xe09b62, 0x954c5e, 0x234a5e, 0xf2c014, 0x2f7d4f];
    const cube = new THREE.BoxGeometry(1, 1, 1);
    for (let s = 0; s < COUNT; s++) {
      const B = [];
      const put = (x, y, z, w, h, d, c) => B.push([x, y, z, w, h, d, c]);
      const z0 = 0;
      // Asphalt (pit straight), lines, kerbs
      for (let k = 0; k < 4; k++) {
        const z = z0 - SEC / 2 + 2 + k * 4;
        put(-1.5, -0.1, z, 16, 0.2, 4, k % 2 ? 0x46474c : 0x4b4c51);
        put(-1.5, 0.005, z, 0.25, 0.02, 2.2, 0xe8e8e8);                 // centre dash
        put(-9.9, 0.03, z - 1, 0.9, 0.08, 2, 0xd0202e); put(-9.9, 0.03, z + 1, 0.9, 0.08, 2, 0xf4f1ea);
        put(6.9, 0.03, z - 1, 0.9, 0.08, 2, 0xf4f1ea); put(6.9, 0.03, z + 1, 0.9, 0.08, 2, 0xd0202e);
        put(-10.9, 0.0, z, 1.2, 0.12, 4, 0x7a9a4e);                       // grass strip
      }
      // Pit wall on the near side (mostly off screen)
      put(9.6, -0.1, z0, 5.0, 0.2, SEC, 0x3d3e43);                          // pit lane
      put(12.4, 0.55, z0, 0.5, 1.1, SEC, 0xdcdcdc);
      put(12.4, 1.14, z0, 0.56, 0.08, SEC, 0xd0202e);
      // Fence posts + rails, sponsor boards
      for (let k = 0; k < 4; k++) put(-12, 1.3, z0 - SEC / 2 + k * 4, 0.12, 2.6, 0.12, 0x49282f);
      put(-12, 2.55, z0, 0.1, 0.1, SEC, 0xf8ddcc);
      put(-12, 0.45, z0, 0.14, 0.9, SEC, s % 3 === 0 ? 0xd0202e : s % 3 === 1 ? 0x1d3f7a : 0xf2c014);
      put(-11.9, 0.45, z0 - 4, 0.02, 0.5, 5, 0xffffff);
      // Grandstand rows with fans
      const wave = [];
      for (let row = 0; row < 5; row++) {
        const y = 0.9 + row * 0.7, x = -14.4 - row * 1.0;
        put(x, y - 0.45, z0, 1.0, 0.5 + row * 0.35, SEC, row % 2 ? 0xa56357 : 0xcc8c76);
        for (let j = 0; j < 15; j++) {
          if (rnd() < 0.12) continue;
          const z = z0 - SEC / 2 + 0.6 + j * 1.05 + rnd() * 0.2;
          const shirt = shirts[Math.floor(rnd() * shirts.length)];
          put(x, y, z, 0.36, 0.46, 0.4, shirt);
          put(x, y + 0.38, z, 0.28, 0.28, 0.28, rnd() < 0.45 ? 0xbc8467 : 0xe4a987);
          if (rnd() < 0.5) put(x, y + 0.54, z, 0.3, 0.08, 0.3, shirt);
          if ((j + row) % 2 === 0) {
            const phase = rnd() * 6.28;
            for (const side of [-1, 1]) wave.push({ x, y: y + 0.12, z: z + side * 0.24, side, phase, color: shirt });
          }
        }
      }
      // Roof over the stand every other section, flags
      if (s % 2 === 0) {
        put(-16.4, 5.4, z0, 6, 0.25, SEC, 0xe9e4da);
        put(-12.8, 4.0, z0 - SEC / 2 + 0.5, 0.2, 2.8, 0.2, 0x542d34);
        put(-12.8, 4.0, z0 + SEC / 2 - 0.5, 0.2, 2.8, 0.2, 0x542d34);
      } else {
        put(-12.6, 3.6, z0, 0.12, 7.2, 0.12, 0x542d34);
        for (let j = 0; j < 6; j++) put(-12.6, 6.8 - j * 0.04, z0 + 0.3 + j * 0.32, 0.1, 0.86 - j * 0.07, 0.33, j % 2 ? 0xf4f1ea : 0xd0202e);
      }
      const group = new THREE.Group();
      group.add(new THREE.Mesh(batch(B), MAT));
      const mesh = new THREE.InstancedMesh(cube, new THREE.MeshLambertMaterial(), wave.length);
      mesh.frustumCulled = false;
      const col = new THREE.Color();
      wave.forEach((a, k) => mesh.setColorAt(k, col.setHex(a.color)));
      group.add(mesh);
      this.scene.add(group);
      this.sections.push(group);
      this.arms.push({ mesh, wave });
    }
    this.car = null;
  }

  setTeam(team) {
    if (this.car) { this.scene.remove(this.car.root); }
    this.car = buildCar(team);
    this.scene.add(this.car.root);
  }

  setOrientation(o, w, h) {
    this.portrait = o === 'portrait';
    this.camera.aspect = w / h;
    this.camera.fov = this.portrait ? 50 : 34;
    this.camera.updateProjectionMatrix();
  }

  update(dt) {
    this.time += dt;
    this.dist = (this.dist + dt * SPEED) % (SEC * COUNT);
    const span = SEC * COUNT;
    this.sections.forEach((g, i) => {
      // The car drives toward -Z, so the world flows toward +Z
      let z = i * SEC + this.dist;
      z = ((z + span / 2) % span) - span / 2;
      g.position.z = z;
      const { mesh, wave } = this.arms[i];
      mesh.visible = Math.abs(z) < 70;
      if (!mesh.visible) return;
      wave.forEach((a, k) => {
        const sway = Math.sin(this.time * 5.3 + a.phase), lift = 0.34 + 0.13 * sway;
        this.marker.position.set(a.x + 0.03, a.y + lift * 0.44, a.z + a.side * (0.06 + 0.04 * sway));
        this.marker.rotation.set(a.side * (0.48 + 0.29 * sway), 0, 0.2 * sway);
        this.marker.scale.set(0.14, lift, 0.14);
        this.marker.updateMatrix();
        mesh.setMatrixAt(k, this.marker.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    });
    if (this.car) {
      const c = this.car;
      c.root.position.set(0, 0.01 + Math.sin(this.time * 17) * 0.006, 0);
      c.root.rotation.set(Math.sin(this.time * 9) * 0.002, 0, Math.sin(this.time * 0.7) * 0.004);
      c.update(this.time * SPEED, Math.sin(this.time * 0.6) * 0.03, false, this.time);
    }
    const cam = this.camera;
    if (this.portrait) { cam.position.set(4.3, 1.25, -7.4); cam.lookAt(-0.4, 0.9, 0.6); }
    else { cam.position.set(8.4, 1.25, -4.6); cam.lookAt(-3.0, 1.45, 3.2); }
  }

  render() { this.renderer.render(this.scene, this.camera); }
}
