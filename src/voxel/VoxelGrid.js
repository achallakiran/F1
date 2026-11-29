// Sparse voxel grid -> single merged BufferGeometry with hidden-face culling.
// Each voxel stores a hex colour. Only faces touching empty space are emitted,
// so a full car becomes one draw call per part.
import * as THREE from 'three';

const FACES = [
  { n: [1, 0, 0],  c: [[1,0,0],[1,1,0],[1,1,1],[1,0,1]] },
  { n: [-1, 0, 0], c: [[0,0,1],[0,1,1],[0,1,0],[0,0,0]] },
  { n: [0, 1, 0],  c: [[0,1,1],[1,1,1],[1,1,0],[0,1,0]] },
  { n: [0, -1, 0], c: [[0,0,0],[1,0,0],[1,0,1],[0,0,1]] },
  { n: [0, 0, 1],  c: [[1,0,1],[1,1,1],[0,1,1],[0,0,1]] },
  { n: [0, 0, -1], c: [[0,0,0],[0,1,0],[1,1,0],[1,0,0]] },
];

// Slight per-face shading baked into vertex colours so voxel edges read
// clearly even under flat lighting (like the reference renders).
const FACE_SHADE = [0.92, 0.92, 1.0, 0.7, 0.85, 0.85];

const key = (x, y, z) => `${x},${y},${z}`;

export class VoxelGrid {
  constructor() { this.map = new Map(); }

  set(x, y, z, color) {
    x = Math.round(x); y = Math.round(y); z = Math.round(z);
    if (color === null) this.map.delete(key(x, y, z));
    else this.map.set(key(x, y, z), color);
  }
  get(x, y, z) { return this.map.get(key(x, y, z)); }
  has(x, y, z) { return this.map.has(key(x, y, z)); }

  // Fill an inclusive box. color may be a hex or fn(x,y,z) -> hex|null.
  box(x0, x1, y0, y1, z0, z1, color) {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++)
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
        for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) {
          const c = typeof color === 'function' ? color(x, y, z) : color;
          if (c !== undefined) this.set(x, y, z, c);
        }
  }

  // Box mirrored across z = 0 (car centreline). z0..z1 given for +z side.
  mbox(x0, x1, y0, y1, z0, z1, color) {
    this.box(x0, x1, y0, y1, z0, z1, color);
    this.box(x0, x1, y0, y1, -z1, -z0, color);
  }

  get count() { return this.map.size; }

  // scale: world units per voxel. origin: voxel coord mapped to world (0,0,0).
  toGeometry(scale = 0.1, origin = [0, 0, 0], jitter = 0.03) {
    const pos = [], nor = [], col = [], idx = [];
    const tmp = new THREE.Color();
    let v = 0;
    for (const [k, hex] of this.map) {
      const [x, y, z] = k.split(',').map(Number);
      // Deterministic tiny brightness jitter per voxel for a hand-built feel.
      const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
      const j = 1 + ((h - Math.floor(h)) - 0.5) * 2 * jitter;
      for (let f = 0; f < 6; f++) {
        const F = FACES[f];
        if (this.has(x + F.n[0], y + F.n[1], z + F.n[2])) continue;
        tmp.setHex(hex).multiplyScalar(FACE_SHADE[f] * j);
        for (const c of F.c) {
          pos.push((x + c[0] - origin[0]) * scale, (y + c[1] - origin[1]) * scale, (z + c[2] - origin[2]) * scale);
          nor.push(F.n[0], F.n[1], F.n[2]);
          col.push(tmp.r, tmp.g, tmp.b);
        }
        idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
        v += 4;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  }

  toMesh(material, scale, origin) {
    const m = new THREE.Mesh(this.toGeometry(scale, origin), material);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }
}

export const voxelMaterial = (opts = {}) =>
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05, ...opts });
