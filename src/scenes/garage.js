// "Garage Diorama": the car sits on a turntable inside a floating voxel slab
// of a team garage. Drag to orbit; arrows switch team; camera button cycles
// preset angles. This is the base for the Phase 7 menu screens.
import * as THREE from 'three';
import { VoxelGrid, voxelMaterial } from '../voxel/VoxelGrid.js';
import { buildCar } from '../cars/carModel.js';
import { COMPOUNDS } from '../cars/teams.js';

const E = 0.25; // environment voxel size (m)

function buildSlab() {
  const g = new VoxelGrid();
  const N = 26;
  for (let x = -N; x < N; x++) for (let z = -N; z < N; z++) {
    const edge = Math.max(Math.abs(x + 0.5), Math.abs(z + 0.5));
    let c = ((x >> 1) + (z >> 1)) & 1 ? 0x3b3f45 : 0x363a40;
    if (edge > N - 1.5) c = 0x24272b;
    else if (edge > N - 3 && edge <= N - 2) c = 0xf2c014;       // safety line
    if (Math.abs(z + 0.5) < 1 && x > 8) c = 0xf2f2f2;            // pit-box line
    g.set(x, -1, z, c);
    g.set(x, -2, z, 0x2a2d31);
    g.set(x, -3, z, 0x1d1f22);
  }
  return g;
}

// Four walls, each its own mesh. The scene hides whichever walls sit between
// the camera and the car, giving a dollhouse cut-away diorama from any angle.
function buildWalls(team) {
  const N = 26, H = 16;
  const back = new VoxelGrid(), left = new VoxelGrid(), right = new VoxelGrid(), front = new VoxelGrid();
  for (let x = -N; x < N; x++) for (let y = 0; y < H; y++) {
    let c = 0x2d3036;
    if (y >= 5 && y <= 11) c = ((x + 100) % 12) < 11 ? team.primary : 0x1c1e22;
    if (y === 4 || y === 12) c = team.accent;
    if (y >= H - 2) c = 0x1c1e22;
    back.set(x, y, -N, c);
    // Front: open garage mouth framed by pillars and a header beam
    if (Math.abs(x + 0.5) > N - 4 || y >= H - 3) front.set(x, y, N - 1, y === H - 3 ? team.accent : 0x2d3036);
  }
  for (let z = -N; z < N; z++) for (let y = 0; y < H; y++) {
    let c = 0x2a2d32;
    if (y >= 3 && y <= 9 && z > -20 && z < -6) c = (y + z) & 1 ? 0x4a4f57 : 0x434850; // tool board
    if (y === 2) c = team.accent;
    left.set(-N, y, z, c);
    // Right: roller shutter with horizontal ribs
    right.set(N - 1, y, z, y % 2 ? 0x3a3e45 : 0x30343a);
  }
  // Tool trolley
  back.box(-24, -21, 0, 3, -4, -1, 0xc8202a);
  back.box(-24, -21, 4, 4, -4, -1, 0x9aa0a8);
  for (let y = 1; y <= 3; y++) back.box(-21, -21, y, y, -4, -1, 0x7a1418);
  // Pit board on a stand against the back wall
  back.box(15, 15, 0, 4, -24, -24, 0x6a7078);
  back.box(19, 19, 0, 4, -24, -24, 0x6a7078);
  back.box(14, 20, 5, 9, -24, -24, 0x111418);
  back.box(15, 19, 8, 8, -23, -23, 0xffd21a);
  back.box(15, 18, 6, 6, -23, -23, 0xf2f2f2);
  back.box(-10, 10, 14, 14, -25, -25, team.accent);
  return [
    [back, new THREE.Vector3(0, 0, 1)],
    [front, new THREE.Vector3(0, 0, -1)],
    [left, new THREE.Vector3(1, 0, 0)],
    [right, new THREE.Vector3(-1, 0, 0)],
  ];
}

function buildTyreStack(compound, count) {
  const g = new VoxelGrid();
  for (let t = 0; t < count; t++) for (let x = -4; x <= 3; x++) for (let z = -4; z <= 3; z++) {
    const d = Math.hypot(x + 0.5, z + 0.5);
    if (d > 3.7 || d < 1.6) continue;
    for (let y = 0; y < 3; y++) {
      const side = y === 1 && d > 2.6 && d < 3.1 ? compound : 0x18191b;
      g.set(x, t * 3 + y, z, d > 3.2 ? 0x18191b : side);
    }
  }
  return g;
}

function buildTurntable() {
  const g = new VoxelGrid();
  const R = 16;
  for (let x = -R; x < R; x++) for (let z = -R; z < R; z++) {
    const d = Math.hypot(x + 0.5, z + 0.5);
    if (d > R) continue;
    const ring = d > R - 1.2;
    const groove = Math.abs(d - 9) < 0.5;
    g.set(x, 0, z, ring ? 0x8a9099 : groove ? 0x2a2d32 : ((x + z) & 1 ? 0x4b5058 : 0x474c54));
  }
  return g;
}

export class GarageScene {
  constructor(renderer, teams) {
    this.renderer = renderer;
    this.teams = teams;
    this.index = 0;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c0d10);
    this.scene.fog = new THREE.Fog(0x0c0d10, 14, 30);
    this.camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.1, 100);
    this.yaw = -0.7; this.pitch = 0.28; this.dist = 9.5;
    this.targetYaw = this.yaw; this.targetPitch = this.pitch;
    this.autoSpin = true;
    this.presetIndex = 0;
    this.time = 0;
    this.drop = 0;

    this.mat = voxelMaterial();
    this.buildLights();
    this.slab = buildSlab().toMesh(this.mat, E, [0, 0, 0]);
    this.scene.add(this.slab);

    this.table = new THREE.Group();
    const disc = buildTurntable().toMesh(this.mat, 0.2, [0, 0, 0]);
    this.table.add(disc);
    this.led = new THREE.Mesh(
      new THREE.TorusGeometry(3.22, 0.035, 6, 96),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    this.led.rotation.x = Math.PI / 2;
    this.led.position.y = 0.205;
    this.table.add(this.led);
    this.scene.add(this.table);

    // Tyre stacks showing the compound range
    const stacks = [['soft', 4, [3.9, -4.9]], ['medium', 3, [4.9, -3.8]], ['hard', 4, [-4.4, -3.9]], ['inter', 2, [5.2, 4.2]]];
    for (const [c, n, [x, z]] of stacks) {
      const m = buildTyreStack(COMPOUNDS[c], n).toMesh(this.mat, 0.1, [0, 0, 0]);
      m.position.set(x, 0, z);
      this.scene.add(m);
    }


    this.setTeam(0, true);
  }

  buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xcfd8ff, 0x2a2420, 0.9));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(4, 9, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = -6; sc.right = 6; sc.top = 6; sc.bottom = -6; sc.near = 1; sc.far = 25;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    this.scene.add(key);
    this.rim = new THREE.PointLight(0xffffff, 18, 12, 1.6);
    this.rim.position.set(-3.5, 2.2, -3.5);
    this.scene.add(this.rim);
    const fill = new THREE.DirectionalLight(0x9fb4ff, 0.6);
    fill.position.set(-6, 3, 6);
    this.scene.add(fill);
  }

  setTeam(i, instant = false) {
    const n = this.teams.length;
    this.index = ((i % n) + n) % n;
    const team = this.teams[this.index];
    if (this.car) {
      this.table.remove(this.car.root);
      this.car.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    }
    if (this.walls) for (const w of this.walls) { this.scene.remove(w.mesh); w.mesh.geometry.dispose(); }
    this.walls = buildWalls(team).map(([grid, normal]) => {
      const mesh = grid.toMesh(this.mat, E, [0, 0, 0]);
      this.scene.add(mesh);
      return { mesh, normal };
    });

    this.car = buildCar(team);
    this.car.root.position.y = 0.2;
    this.table.add(this.car.root);
    this.led.material.color.setHex(team.accent === 0x111418 || team.accent === 0x14161a ? team.primary : team.accent);
    this.rim.color.setHex(team.primary);
    this.drop = instant ? 0 : 1;
    return team;
  }

  next(d) { return this.setTeam(this.index + d); }

  // Upgrade lift: four hydraulic posts raise the car off the turntable
  setLift(on) {
    this.liftTarget = on ? 1 : 0;
    if (!this.liftRig) {
      const g = new VoxelGrid();
      for (const [x, z] of [[-11, -16], [10, -16], [-11, 15], [10, 15]]) for (let y = 0; y < 16; y++) g.set(x, y, z, y % 4 === 0 ? 0xf2c014 : 0x8a8f98);
      for (let z = -18; z <= 17; z++) for (const x of [-11, -10, 9, 10]) g.set(x, 16, z, 0x2d3036);
      this.liftRig = g.toMesh(this.mat, 0.1, [0, 0, 0]);
      this.liftRig.scale.y = 0.001;
      this.table.add(this.liftRig);
    }
  }

  cyclePreset() {
    const presets = [
      { yaw: -0.7, pitch: 0.28, name: 'HERO' },
      { yaw: Math.PI / 2, pitch: 0.08, name: 'PROFILE' },
      { yaw: 0, pitch: 0.12, name: 'NOSE' },
      { yaw: Math.PI, pitch: 0.35, name: 'CHASE' },
      { yaw: -0.4, pitch: 1.35, name: 'TOP' },
    ];
    this.presetIndex = (this.presetIndex + 1) % presets.length;
    const p = presets[this.presetIndex];
    this.autoSpin = false;
    this.table.rotation.y = 0;
    this.targetYaw = p.yaw; this.targetPitch = p.pitch;
    return p.name;
  }

  drag(dx, dy) {
    this.autoSpin = false;
    this.targetYaw -= dx * 0.008;
    this.targetPitch = Math.min(1.4, Math.max(0.03, this.targetPitch + dy * 0.005));
  }

  setOrientation(o, w, h) {
    this.camera.aspect = w / h;
    this.camera.fov = o === 'portrait' ? 50 : 30;
    this.dist = o === 'portrait' ? 13.5 : 10.5;
    // Shift the framing so the car sits clear of the team card:
    // right of it in landscape, above it in portrait.
    if (o === 'portrait') this.camera.setViewOffset(w, h, 0, h * 0.13, w, h);
    else this.camera.setViewOffset(w, h, -w * 0.12, h * 0.02, w, h);
    this.camera.updateProjectionMatrix();
  }

  update(dt) {
    this.time += dt;
    if (this.autoSpin) this.table.rotation.y += dt * 0.25;
    this.yaw += (this.targetYaw - this.yaw) * Math.min(1, dt * 6);
    this.pitch += (this.targetPitch - this.pitch) * Math.min(1, dt * 6);

    // Car drops onto the turntable when switching teams
    if (this.drop > 0) {
      this.drop = Math.max(0, this.drop - dt * 2.2);
      const t = this.drop;
      this.car.root.position.y = 0.2 + t * t * 2.5;
    }
    this.lift = (this.lift || 0) + ((this.liftTarget || 0) - (this.lift || 0)) * Math.min(1, dt * 3);
    if (this.drop === 0) this.car.root.position.y = 0.2 + this.lift * 1.0;
    if (this.liftRig) { this.liftRig.scale.y = Math.max(0.001, this.lift * 0.75); this.liftRig.visible = this.lift > 0.02; }
    if (this.lift > 0.02) this.car.update(this.time * 9, 0, false, this.time);
    else this.car.update(this.time * 2.5, Math.sin(this.time * 0.8) * 0.25, true, this.time);

    const ty = 0.55;
    const c = this.camera;
    c.position.set(
      Math.sin(this.yaw) * Math.cos(this.pitch) * this.dist,
      ty + Math.sin(this.pitch) * this.dist,
      Math.cos(this.yaw) * Math.cos(this.pitch) * this.dist
    );
    c.lookAt(0, ty, 0);
    // Cut-away: only keep walls the camera looks at from the inside
    for (const w of this.walls) w.mesh.visible = c.position.dot(w.normal) > 0.5;
  }

  render() { this.renderer.render(this.scene, this.camera); }
}
