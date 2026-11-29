// Time of day and weather: sky, sun, fog, wet track, puddles, rain streaks,
// floodlights for night racing and a sun-glare sprite.
import * as THREE from 'three';

export const TIMES = {
  morning:   { name: 'MORNING',   sky: [0x6fa8e8, 0xf4e2c6], fog: 0xdfe5ea, sun: 0xffeccc, sunI: 2.0, hemi: [0xd8e6ff, 0x5a6a40], hemiI: 1.0, dir: [-0.7, 0.42, 0.45], exp: 1.0 },
  afternoon: { name: 'AFTERNOON', sky: null,                  fog: null,     sun: 0xfff4e0, sunI: 2.4, hemi: [0xdfeaff, 0x5a6a40], hemiI: 1.1, dir: [0.4, 0.9, 0.3], exp: 1.05 },
  sunset:    { name: 'SUNSET',    sky: [0x2c3a78, 0xff9150], fog: 0xe39a6c, sun: 0xffa45a, sunI: 2.5, hemi: [0xffc29c, 0x3c2c48], hemiI: 0.75, dir: [0.75, 0.16, -0.55], exp: 1.05 },
  night:     { name: 'NIGHT',     sky: [0x03060f, 0x18203c], fog: 0x0c1122, sun: 0xc6d4ff, sunI: 0.9, hemi: [0x8ea0d8, 0x24242c], hemiI: 0.85, dir: [0.15, 1, 0.1], exp: 1.15, lights: true },
};
export const WEATHER = {
  dry:      { name: 'DRY' },
  cloudy:   { name: 'CLOUDY' },
  rain:     { name: 'RAIN' },
  changing: { name: 'CHANGING' },
};

const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

export class Environment {
  constructor(race) {
    this.race = race;
    this.rainMesh = null;
    this.glare = null;
  }

  // Called after the track is built
  setup(timeId, weatherId, rnd, lapEstimate) {
    const R = this.race, def = R.def;
    this.time = TIMES[timeId] || TIMES.afternoon;
    if (this.time.lights && def.style !== 'oval') this.time = TIMES.sunset;   // night only on the oval
    this.weatherId = WEATHER[weatherId] ? weatherId : 'dry';

    this.resetWeather(rnd, lapEstimate, false);
    this.buildRain();
    this.buildPuddles();
    this.buildFloodlights();
    this.buildGlare();
    this.apply(true);
  }

  resetWeather(rnd, lapEstimate, apply = true) {
    const R = this.race, total = lapEstimate * R.laps;
    if (this.weatherId === 'rain') this.schedule = { start: 0.85, change: null };
    else if (this.weatherId === 'changing') {
      this.schedule = rnd() < 0.5
        ? { start: 0, change: { at: total * (0.25 + rnd() * 0.2), to: 0.85, ramp: 40 } }
        : { start: 0.8, change: { at: total * (0.3 + rnd() * 0.2), to: 0, ramp: 30 } };
    } else this.schedule = { start: 0, change: null };
    this.rain = this.schedule.start;
    this.wet = this.schedule.start > 0 ? 0.8 : 0;
    this.cloud = this.weatherId === 'dry' ? 0 : this.weatherId === 'cloudy' ? 0.7 : Math.max(0.6, this.rain);
    this.announced = {};
    if (apply) this.apply(true);
  }

  get wetness() { return this.wet; }

  update(dt, raceTime, started) {
    const S = this.schedule;
    let target = S.start;
    if (S.change && started && raceTime > S.change.at) {
      const k = Math.min(1, (raceTime - S.change.at) / S.change.ramp);
      target = S.start + (S.change.to - S.start) * k;
      if (!this.announced.change) { this.announced.change = true; this.race.weatherRadio(S.change.to > S.start ? 'rain' : 'drying'); }
    }
    this.rain = target;
    // Track gets wet quickly and dries slowly
    const goal = this.rain * 0.95;
    const rate = goal > this.wet ? 1 / 25 : 1 / 70;
    this.wet += Math.sign(goal - this.wet) * Math.min(Math.abs(goal - this.wet), rate * dt);
    if (this.weatherId !== 'dry' && this.weatherId !== 'cloudy') this.cloud = Math.max(0.35, Math.min(1, this.rain + 0.25));
    this.apply(false);
  }

  apply(first) {
    const R = this.race, T = this.time, theme = R.def.theme, c = this.cloud;
    const grey = 0x8a929c;
    const skyTop = T.sky ? T.sky[0] : theme.sky[0], skyHor = T.sky ? T.sky[1] : theme.sky[1];
    const top = mix(skyTop, T.lights ? 0x05070d : 0x5d6670, c * 0.8), hor = mix(skyHor, T.lights ? 0x1a2030 : 0xa9b0b8, c * 0.8);
    if (first || Math.abs((this.lastCloud ?? -1) - c) > 0.01) {
      this.paintSky(top, hor);
      this.lastCloud = c;
      const cm = R.built.clouds?.material;
      if (cm) { cm.color.copy(mix(T.lights ? 0x30364a : 0xffffff, 0x6d747c, c)); cm.opacity = 0.9 + c * 0.1; }
    }
    // Dawn mist on tracks that ask for it (theme.mist): close, pale fog in the morning
    const mist = theme.mist && T === TIMES.morning ? 1 : 0;
    const fogC = mix(mist ? 0xe6ebe6 : (T.fog ?? theme.fog), T.lights ? 0x0c1122 : grey, c * 0.7);
    R.scene.fog.color.copy(fogC);
    R.scene.background.copy(fogC);
    R.scene.fog.near = (mist ? 40 : 260) - this.rain * (mist ? 20 : 160);
    R.scene.fog.far = (mist ? 520 : 2300) - this.rain * (mist ? 200 : 1500);
    R.sun.color.setHex(T.sun);
    R.sun.intensity = T.sunI * (1 - c * 0.65);
    R.hemi.color.setHex(T.hemi[0]); R.hemi.groundColor.setHex(T.hemi[1]);
    R.hemi.intensity = T.hemiI * (1 + c * 0.15);
    this.sunDir = new THREE.Vector3(...T.dir).normalize();
    R.renderer.toneMappingExposure = T.exp;

    // Wet track: darker, glossier asphalt and puddles
    const rm = R.built.ribbon?.material;
    if (rm) {
      rm.color.setScalar(1 - this.wet * 0.35);
      rm.roughness = 0.9 - this.wet * 0.6;
      rm.metalness = this.wet * 0.15;
    }
    if (this.puddles) { this.puddles.visible = this.wet > 0.45; this.puddles.material.opacity = Math.min(0.75, (this.wet - 0.45) * 2); }
    if (this.rainMesh) { this.rainMesh.visible = this.rain > 0.05; this.rainMesh.material.opacity = 0.18 + this.rain * 0.3; }
  }

  paintSky(top, hor) {
    const g = this.race.built.sky.geometry, p = g.attributes.position, col = g.attributes.color;
    for (let k = 0; k < p.count; k++) {
      const t = Math.max(0, p.getY(k) / 3000);
      const c = hor.clone().lerp(top, Math.pow(t, 0.6));
      col.setXYZ(k, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
  }

  buildRain() {
    const N = 1400, pos = new Float32Array(N * 6);
    this.rainSeed = new Float32Array(N * 3);
    for (let k = 0; k < N; k++) {
      this.rainSeed[k * 3] = (Math.random() - 0.5) * 60;
      this.rainSeed[k * 3 + 1] = Math.random() * 30;
      this.rainSeed[k * 3 + 2] = (Math.random() - 0.5) * 60;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rainMesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xc8d6e4, transparent: true, opacity: 0.4, depthWrite: false }));
    this.rainMesh.frustumCulled = false;
    this.race.scene.add(this.rainMesh);
  }

  // Rain streaks live in a box that follows the camera
  updateRain(dt, camera, carVel) {
    if (!this.rainMesh || !this.rainMesh.visible) return;
    const s = this.rainSeed, pos = this.rainMesh.geometry.attributes.position.array;
    const N = s.length / 3, fall = 26 * dt, cp = camera.position;
    const vx = -carVel.x * 0.04, vz = -carVel.z * 0.04;
    for (let k = 0; k < N; k++) {
      s[k * 3 + 1] -= fall;
      if (s[k * 3 + 1] < -4) { s[k * 3 + 1] += 34; s[k * 3] = (Math.random() - 0.5) * 60; s[k * 3 + 2] = (Math.random() - 0.5) * 60; }
      const x = cp.x + s[k * 3], y = cp.y + s[k * 3 + 1] - 12, z = cp.z + s[k * 3 + 2];
      pos[k * 6] = x; pos[k * 6 + 1] = y; pos[k * 6 + 2] = z;
      pos[k * 6 + 3] = x + vx; pos[k * 6 + 4] = y + 0.9; pos[k * 6 + 5] = z + vz;
    }
    this.rainMesh.geometry.attributes.position.needsUpdate = true;
  }

  buildPuddles() {
    const t = this.race.track, n = 70;
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.02, 1),
      new THREE.MeshStandardMaterial({ color: 0x223444, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.6, depthWrite: false }), n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    let a = 9876;
    const rnd = () => ((a = (a * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < n; k++) {
      const i = Math.floor(rnd() * t.N);
      const d = (rnd() * 2 - 1) * (t.HW[i] - 1);
      const [x, y, z] = t.point(i, d);
      q.setFromAxisAngle(up, Math.atan2(t.TX[i], t.TZ[i]));
      m.compose(new THREE.Vector3(x, y + 0.03, z), q, new THREE.Vector3(1.5 + rnd() * 2.5, 1, 2 + rnd() * 5));
      im.setMatrixAt(k, m);
    }
    im.visible = false;
    im.renderOrder = 1;
    this.puddles = im;
    this.race.scene.add(im);
  }

  // Floodlight towers around the oval for night races
  buildFloodlights() {
    if (!this.time.lights) return;
    const t = this.race.track, items = [];
    const poleGeo = new THREE.BoxGeometry(0.8, 34, 0.8), headGeo = new THREE.BoxGeometry(5, 2.4, 1.2);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x5a6068 });
    const headMat = new THREE.MeshBasicMaterial({ color: 0xfff8e0, toneMapped: false });
    const g = new THREE.Group();
    for (let m = 0; m < t.length; m += 130) {
      for (const s of [1, -1]) {
        const i = t.idx(Math.round(m / t.spacing));
        const sd = s > 0 ? t.right : t.left;
        if (sd.open && sd.open[i]) continue;
        const d = s * (sd.barrier[i] + (sd.type[i] === 5 ? 20 : 6));
        const [x, y, z] = t.point(i, d);
        const pole = new THREE.Mesh(poleGeo, poleMat); pole.position.set(x, t.groundY + 17, z);
        const head = new THREE.Mesh(headGeo, headMat); head.position.set(x, t.groundY + 34.5, z);
        head.lookAt(t.X[i], t.groundY + 30, t.Z[i]);
        g.add(pole, head);
      }
    }
    this.race.built.group.add(g);
  }

  buildGlare() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const c = cv.getContext('2d');
    const grd = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,250,235,1)'); grd.addColorStop(0.15, 'rgba(255,236,200,0.7)');
    grd.addColorStop(0.4, 'rgba(255,210,160,0.18)'); grd.addColorStop(1, 'rgba(255,200,150,0)');
    c.fillStyle = grd; c.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(cv);
    this.glare = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false }));
    this.glare.scale.set(420, 420, 1);
    this.glare.renderOrder = 10;
    this.race.scene.add(this.glare);
  }

  updateGlare(camera) {
    const g = this.glare;
    if (!g) return;
    const on = !this.time.lights && this.cloud < 0.5;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const facing = fwd.dot(this.sunDir);
    g.visible = on && facing > 0.55;
    if (!g.visible) return;
    g.position.copy(camera.position).addScaledVector(this.sunDir, 1500);
    g.material.opacity = Math.min(1, (facing - 0.55) * 3) * (1 - this.cloud);
  }

  dispose() {
    for (const o of [this.rainMesh, this.puddles, this.glare]) if (o) this.race.scene.remove(o);
    this.rainMesh = this.puddles = this.glare = null;
  }
}
