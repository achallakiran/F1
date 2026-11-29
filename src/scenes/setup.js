// Race setup: the chosen circuit as a tabletop diorama. The ribbon is built
// from the same Track lookup the race uses (heights exaggerated so banking
// and elevation read clearly), standing on a slab with skirts, slowly turning.
import * as THREE from 'three';
import { Track } from '../tracks/Track.js';

const MAT = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });

export class SetupScene {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x15171c);
    this.camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.5, 600);
    this.scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2a2420, 1.6));
    const key = new THREE.DirectionalLight(0xffe6c8, 2.0); key.position.set(60, 120, 40); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fb0ff, 0.8); rim.position.set(-80, 40, -60); this.scene.add(rim);
    this.table = new THREE.Group();
    this.scene.add(this.table);
    // Table top
    const top = new THREE.Mesh(new THREE.CylinderGeometry(78, 80, 3, 48), new THREE.MeshLambertMaterial({ color: 0x2c4129 }));
    top.position.y = -4.5; this.scene.add(top);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(78.5, 0.5, 6, 64), new THREE.MeshBasicMaterial({ color: 0xf2c014 }));
    ring.rotation.x = Math.PI / 2; ring.position.y = -3; this.scene.add(ring);
    this.time = 0; this.portrait = false; this.cache = new Map();
  }

  build(def) {
    if (this.current === def.id) return this.info;
    this.current = def.id;
    if (this.model) this.table.remove(this.model);
    if (!this.cache.has(def.id)) this.cache.set(def.id, this.makeModel(def));
    const { group, info } = this.cache.get(def.id);
    this.model = group; this.info = info;
    this.table.add(group);
    return info;
  }

  makeModel(def) {
    const t = new Track(def);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minY = Infinity;
    for (let i = 0; i < t.N; i++) {
      minX = Math.min(minX, t.X[i]); maxX = Math.max(maxX, t.X[i]);
      minZ = Math.min(minZ, t.Z[i]); maxZ = Math.max(maxZ, t.Z[i]);
      minY = Math.min(minY, t.Y[i] - t.HW[i] * Math.tan(Math.abs(t.BANK[i])));
    }
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    const s = 135 / Math.max(maxX - minX, maxZ - minZ);
    const wx = 2.2;                            // road width exaggeration so it reads at this size
    const ex = 3.2;                            // height exaggeration
    const pos = [], col = [], idx = [];
    const c = new THREE.Color();
    let v = 0;
    const P = (i, d, lift = 0) => {
      const [x, y, z] = t.point(i, d);
      // widen around the centreline (keeps the bank slope, just drawn wider)
      const cxw = t.X[i], czw = t.Z[i];
      const X = cxw + (x - cxw) * wx, Z = czw + (z - czw) * wx, Y = t.Y[i] + (y - t.Y[i]) * wx;
      return [(X - cx) * s, (Y - minY) * s * ex + lift, (Z - cz) * s];
    };
    const quad = (a, b, cc, dd, hex) => {
      c.setHex(hex);
      pos.push(...a, ...b, ...cc, ...dd);
      for (let k = 0; k < 4; k++) col.push(c.r, c.g, c.b);
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3); v += 4;
    };
    const step = 2;
    const pit = def.pit;
    for (let i = 0; i < t.N; i += step) {
      const j = t.idx(i + step);
      const hw = t.HW[i], hwj = t.HW[j];
      const bank = Math.abs(t.BANK[i]) * 180 / Math.PI;
      // Road: banked sections glow orange, more bank = brighter
      const R0 = def.look?.road?.[0] ?? 0x3a3c42, R1 = def.look?.road?.[1] ?? 0x40424a;
      const road = bank > 3 ? new THREE.Color(R0).lerp(new THREE.Color(0xff8a1a), Math.min(1, bank / 22)).getHex()
        : ((i / 40) | 0) % 2 ? R0 : R1;
      const startLine = i < step * 2;
      quad(P(i, -hw, 0.4), P(i, hw, 0.4), P(j, hwj, 0.4), P(j, -hwj, 0.4), startLine ? 0xffffff : road);
      // Kerbs (red/white) where the race has them
      for (const sd of [-1, 1]) {
        const side = sd > 0 ? t.right : t.left;
        const kw = Math.max(side.kw[i], 1.2);
        const KC = def.look?.kerb || [0xd0202e, 0xf4f1ea];
        const kc = side.kw[i] > 0 ? (((i / 6) | 0) % 2 ? KC[0] : KC[1]) : 0x5e8f48;
        quad(P(i, sd * hw, 0.4), P(i, sd * (hw + kw), 0.3), P(j, sd * (hwj + kw), 0.3), P(j, sd * hwj, 0.4), kc);
        // Skirt down to the table: the diorama's "cut" edge
        const a = P(i, sd * (hw + kw), 0.3), b = P(j, sd * (hwj + kw), 0.3);
        quad(a, b, [b[0], -3, b[2]], [a[0], -3, a[2]], 0x2e3a2a);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const group = new THREE.Group();
    group.add(new THREE.Mesh(g, MAT));
    // Pit lane marker and start gantry
    if (pit) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 3), new THREE.MeshLambertMaterial({ color: 0x1fd15a }));
      const i = t.idx(Math.round((pit.from + pit.to) / 2 / t.spacing));
      const p = P(i, pit.side * (t.HW[i] + 6), 1);
      m.position.set(...p); group.add(m);
    }
    const gantry = new THREE.Mesh(new THREE.BoxGeometry(1, 5, 1), new THREE.MeshLambertMaterial({ color: 0xf2c014 }));
    gantry.position.set(...P(0, t.HW[0] + 3, 2.5)); group.add(gantry);
    // Info for the HUD
    let maxBank = 0, corners = 0, inCorner = false;
    for (let i = 0; i < t.N; i++) {
      maxBank = Math.max(maxBank, Math.abs(t.BANK[i]) * 180 / Math.PI);
      const k = Math.abs(t.K[i]) > 1 / 160;
      if (k && !inCorner) corners++;
      inCorner = k;
    }
    let ys = 0; for (let i = 0; i < t.N; i++) ys = Math.max(ys, t.Y[i]);
    return { group, info: { length: t.length, maxBank, corners, climb: ys - minY } };
  }

  setOrientation(o, w, h) {
    this.portrait = o === 'portrait';
    this.camera.aspect = w / h;
    this.camera.fov = this.portrait ? 52 : 32;
    if (this.portrait) this.camera.setViewOffset(w, h, 0, h * 0.2, w, h);
    else this.camera.setViewOffset(w, h, w * 0.17, -h * 0.1, w, h);
    this.camera.updateProjectionMatrix();
  }

  update(dt) {
    this.time += dt;
    this.table.rotation.y = this.time * 0.12;
    const d = this.portrait ? 290 : 250;
    this.camera.position.set(0, d * 0.55, d * 0.85);
    this.camera.lookAt(0, -2, 0);
  }

  render() { this.renderer.render(this.scene, this.camera); }
}
