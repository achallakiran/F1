// Village life during a race: chulha smoke drifting up from the yards and
// villagers on flat roofs jumping and cheering as cars go by. Runs its own
// animation loop while the race is attached; detach stops it.
import * as THREE from 'three';

export function attachVillageLife({ race }) {
  const smoke = race.scene.getObjectByName('village-smoke');
  const roof = race.scene.getObjectByName('village-roof');
  if (!smoke && !roof) return () => {};
  let active = true, last = performance.now(), t = 0, acc = 0;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const wind = new THREE.Vector2(0.8, 0.35);

  const updateSmoke = () => {
    const { sources, P } = smoke.userData;
    let k = 0;
    sources.forEach(([x, y, z], n) => {
      for (let j = 0; j < P; j++) {
        const ph = (t * 0.16 + j / P + n * 0.37) % 1;
        const rise = ph * 7.5;
        const sway = Math.sin(t * 0.9 + n + ph * 4) * 0.35;
        const size = (0.28 + ph * 1.25) * (ph < 0.8 ? 1 : (1 - ph) / 0.2);
        p.set(x + wind.x * rise * 0.35 + sway, y + rise, z + wind.y * rise * 0.35);
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, n + ph * 2);
        s.setScalar(Math.max(0.001, size));
        smoke.setMatrixAt(k++, m4.compose(p, q, s));
      }
    });
    smoke.instanceMatrix.needsUpdate = true;
  };

  const updateRoof = (dt) => {
    const { figs, base } = roof.userData;
    const arr = roof.instanceMatrix.array;
    let dirty = false;
    for (const f of figs) {
      // a car within ~38 m (and moving) sets them off
      for (const c of race.cars) {
        if (!c.model.root.visible) continue;
        const cp = c.model.root.position;
        if ((cp.x - f.x) ** 2 + (cp.z - f.z) ** 2 < 38 * 38 && Math.abs(c.physics.speed) > 10) { f.cheer = 2.4; break; }
      }
      if (f.cheer > 0) {
        f.cheer -= dt;
        const off = f.cheer > 0 ? Math.abs(Math.sin((t + f.ph) * 9)) * 0.45 : 0;
        for (let i = f.s; i < f.e; i++) arr[i * 16 + 13] = base[i * 16 + 13] + off;
        dirty = true;
      }
    }
    if (dirty) roof.instanceMatrix.needsUpdate = true;
  };

  const loop = (now) => {
    if (!active) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const live = !race.paused || race.replay;
    if (live && !race.photo) {
      t += dt; acc += dt;
      if (acc >= 1 / 30) {               // 30 updates a second is plenty
        if (smoke) updateSmoke();
        if (roof) updateRoof(acc);
        acc = 0;
      }
    }
    requestAnimationFrame(loop);
  };
  if (smoke) updateSmoke();
  requestAnimationFrame(loop);
  return () => { active = false; };
}
