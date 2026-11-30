// Race scene: 10 cars on a generated track. Player + 9 AI, start lights,
// laps, positions, gaps, contact, slipstream, track limits, chequered flag.
// Five camera views follow the player; voxel effects run for nearby cars.
import * as THREE from 'three';
import { Track, SURF } from '../tracks/Track.js';
import { buildTrack } from '../tracks/buildTrack.js';
import { buildCar } from '../cars/carModel.js';
import { CarPhysics, ASSIST } from '../physics/CarPhysics.js';
import { VoxelParticles, SkidMarks } from '../fx/effects.js';
import { computeRacingLine, computeSpeedPlan } from '../race/racingLine.js';
import { profile, pronoun as pronounOf } from '../race/personality.js';
import { AIDriver, DIFFICULTY } from '../race/ai.js';
import { RaceTape } from '../race/replay.js';
import { TEAMS } from '../cars/teams.js';
import { CarCondition, COMPOUND } from '../race/condition.js';
import { PitRun, PitCrew, lineDistance } from '../race/pit.js';
import { Environment } from '../world/environment.js';
import { Crowd } from '../world/crowd.js';
import { applyUpgrades, levels as upgradeLevels, MAX_LEVEL, PARTS } from '../race/upgrades.js';
import { PRESETS, assistInput, buildLineGuide, buildBrakingBoards } from '../race/assists.js';

const tmpM = new THREE.Matrix4();
const V = () => new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const CAR_LEN = 5.2, CAR_W = 1.95;

export const CAMERAS = [
  { id: 'chase', name: 'CHASE' },
  { id: 'high', name: 'HIGH CHASE' },
  { id: 'cockpit', name: 'COCKPIT' },
  { id: 'tv', name: 'TV CAMERA' },
  { id: 'top', name: 'TOP DOWN' },
];
// Replay cameras (TV trackside first) and the photo-mode orbit camera
export const REPLAY_CAMS = [CAMERAS[3], CAMERAS[0], CAMERAS[1], CAMERAS[2]];
const PHOTO_CAM = { id: 'photo', name: 'PHOTO' };

const WHEELS = [
  { id: 'fl', p: new THREE.Vector3(-0.85, 0.02, -1.6), rear: false },
  { id: 'fr', p: new THREE.Vector3(0.85, 0.02, -1.6), rear: false },
  { id: 'rl', p: new THREE.Vector3(-0.9, 0.02, 1.6), rear: true },
  { id: 'rr', p: new THREE.Vector3(0.9, 0.02, 1.6), rear: true },
];
export const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } },
};
const code = (name) => name.split(' ').pop().slice(0, 3).toUpperCase();

function seeded(seed) { let a = seed % 2147483647 || 1; return () => ((a = (a * 16807) % 2147483647) / 2147483647); }

export class RaceScene {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 3600);
    this.orientation = 'landscape';
    this.hemi = new THREE.HemisphereLight(0xdfeaff, 0x5a6a40, 1.1);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff4e0, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 10; sc.far = 200;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);

    this.smoke = new VoxelParticles(520, new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.55, depthWrite: false }), { grow: true, spin: 0.8 });
    this.debris = new VoxelParticles(260, new THREE.MeshLambertMaterial(), { spin: 6 });
    this.sparks = new VoxelParticles(200, new THREE.MeshBasicMaterial({ toneMapped: false }), { spin: 10 });
    this.skids = new SkidMarks(1200);
    this.spray = new VoxelParticles(360, new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false }), { grow: true, spin: 0.5 });
    this.scene.add(this.spray.mesh);
    this.scene.add(this.smoke.mesh, this.debris.mesh, this.sparks.mesh, this.skids.mesh);

    this.camPos = V(); this.camLook = V(); this.camUp = UP.clone();
    this.paused = false;
    this.listeners = {};
    this.camIndex = Math.max(0, CAMERAS.findIndex((c) => c.id === store.get('vgp.cam', 'chase')));
    this.presetId = store.get('vgp.assists', 'standard');
    if (!PRESETS[this.presetId]) this.presetId = 'standard';
    this.blendT = 0; this.tvSide = 1; this.emitAcc = 0;
    this.autopilot = false;
    this.autoPitPuncture = store.get('vgp.autopit', 'off') === 'on';
    this.cars = [];
  }

  on(evt, fn) { (this.listeners[evt] ||= []).push(fn); }
  emit(evt, ...a) { for (const fn of this.listeners[evt] || []) fn(...a); }

  get cameraMode() {
    if (this.photo) return PHOTO_CAM;
    if (this.replay) return REPLAY_CAMS[this.replay.cam];
    return CAMERAS[this.camIndex];
  }
  // The car the camera follows (replays can follow any car)
  get focus() { return this.replay?.focus || this.player; }
  cycleCamera() {
    this.camIndex = (this.camIndex + 1) % CAMERAS.length;
    store.set('vgp.cam', this.cameraMode.id);
    this.blendT = this.cameraMode.id === 'tv' ? 0 : 0.6;
    this.tvAnchor = null;
    return this.cameraMode;
  }
  get preset() { return PRESETS[this.presetId]; }
  setPreset(id) {
    if (!PRESETS[id]) return this.preset;
    this.presetId = id;
    store.set('vgp.assists', id);
    if (this.player) this.player.physics.assist = ASSIST[this.preset.steer];
    this.applyLineGuide();
    return this.preset;
  }
  cycleAssist() {
    const ids = Object.keys(PRESETS);
    return this.setPreset(ids[(ids.indexOf(this.presetId) + 1) % ids.length]);
  }
  applyLineGuide() {
    if (!this.track) return;
    const mode = this.preset.line;
    if (this.lineGuide && this.lineGuide.mode !== mode) {
      this.scene.remove(this.lineGuide.mesh); this.lineGuide.mesh.geometry.dispose(); this.lineGuide = null;
    }
    if (mode !== 'off' && !this.lineGuide) {
      const mesh = buildLineGuide(this.track, this.line, this.plan, mode === 'braking');
      this.scene.add(mesh);
      this.lineGuide = { mode, mesh };
    }
  }
  get physics() { return this.player.physics; }

  // ---------------- setup ----------------
  load(def, playerTeam, opts = {}) {
    if (this.built) {
      this.scene.remove(this.built.group, this.built.sky);
      this.built.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    }
    for (const c of this.cars) this.scene.remove(c.model.root);
    if (this.flag) this.scene.remove(this.flag);
    this.env?.dispose();
    this.crowd?.dispose(); this.crowd = null;

    this.def = def;
    this.laps = opts.laps || 3;
    this.startCompound = COMPOUND[opts.compound] ? opts.compound : 'medium';
    this.difficulty = DIFFICULTY[opts.difficulty] || DIFFICULTY.medium;
    this.track = new Track(def);
    this.built = buildTrack(this.track, { lite: !!opts.lite });
    this.scene.add(this.built.group, this.built.sky);
    this.scene.fog = new THREE.Fog(def.theme.fog, 260, 2300);
    this.scene.background = new THREE.Color(def.theme.fog);
    this.line = computeRacingLine(this.track, { margin: def.style === 'oval' ? 2.0 : 1.4 });
    this.plan = computeSpeedPlan(this.track, this.line).v;
    this.flag = this.buildFlag();
    this.scene.add(this.flag);
    if (this.lineGuide) { this.scene.remove(this.lineGuide.mesh); this.lineGuide.mesh.geometry.dispose(); this.lineGuide = null; }
    this.built.group.add(buildBrakingBoards(this.track, this.plan));
    this.applyLineGuide();
    this.opts = { time: opts.time || 'afternoon', weather: opts.weather || 'dry', quality: opts.quality || 'quality' };
    this.env = new Environment(this);
    this.marshals = this.built.marshals;
    this.sun.castShadow = this.opts.quality !== 'performance';

    this.cars = TEAMS.map((team) => {
      const model = buildCar(team);
      this.scene.add(model.root);
      const physics = new CarPhysics(this.track);
      return { team, model, physics, code: code(team.driver), isPlayer: team.id === playerTeam.id, q: new THREE.Quaternion() };
    });
    this.player = this.cars.find((c) => c.isPlayer);
    this.crowdDensity = this.opts.quality === 'performance' ? 0.4 : 0.75;
    this.restart();
  }

  restart() {
    const rnd = seeded(Date.now() & 0xffff);
    if (!this.env.built) { this.env.setup(this.opts.time, this.opts.weather, rnd, this.track.length / 52); this.env.built = true; }
    else this.env.resetWeather(rnd, this.track.length / 52);
    this.crowd?.dispose();
    this.crowd = this.built.stands.length ? new Crowd(this.scene, this.built.stands, this.player.team, this.crowdDensity, rnd, this.def.look?.crowd) : null;
    for (const m of this.marshals) { m.active = 0; m.flag.visible = false; }
    this.incidentCD = new Map();
    this.battleT = 0;
    // Grid: AI ordered by team rating with a small shuffle, player starts P6
    const rating = (t) => t.stats.power + t.stats.aero + t.stats.grip + rnd() * 3;
    const ai = this.cars.filter((c) => !c.isPlayer).sort((a, b) => rating(b.team) - rating(a.team));
    const order = ai.slice(0, 5).concat([this.player], ai.slice(5));
    // Rivals develop their cars as the player upgrades (Medium and Hard)
    const upgTotal = Object.values(upgradeLevels()).reduce((a, b) => a + b, 0);
    const dev = 1 + (this.difficulty.develop || 0) * upgTotal / (MAX_LEVEL * PARTS.length);
    this.rivalDevelopment = dev;
    order.forEach((c, slot) => {
      c.slot = slot;
      c.physics.reset(slot);
      c.physics.assist = c.isPlayer ? ASSIST[this.preset.steer] : ASSIST.high;
      const st = c.team.stats;
      c.physics.perf = c.isPlayer
        ? { power: 0.97 + st.power * 0.006, grip: 0.98 + st.grip * 0.004 }
        : { power: (0.96 + st.power * 0.008) * (this.difficulty.power ?? 1) * dev, grip: dev };
      c.ai = c.isPlayer ? null : new AIDriver(c, this, this.difficulty, rnd);
      if (c.ai) c.ai.pace *= dev;
      // Strategy: start tyre and planned stop lap (AI); player uses the garage choice
      c.plan = c.isPlayer ? { compound: this.startCompound, stopLap: null } : this.aiPlan(rnd, c.ai.style);
      if (!c.isPlayer && this.env.wetness > 0.25) c.plan = { compound: this.env.wetness > 0.6 ? 'wet' : 'inter', stopLap: null };
      c.cond = new CarCondition(c.plan.compound, this.laps, this.track.length, c.team.stats.reliability, rnd);
      c.physics.mods = c.cond.mods;
      if (c.isPlayer) this.upgrades = applyUpgrades(c);
      c.model.setCompound(c.plan.compound);
      c.model.repair(); c.model.setPuncture(-1); c.model.setWheelsVisible(true); c.model.lift(0);
      if (c.crew) { c.crew.dispose(); c.crew = null; }
      Object.assign(c, {
        lap: 0, prevI: c.physics.i, marks: [false, false, false], lapStart: 0, last: null, best: null,
        finished: false, finishTime: null, retired: false, prog: 0, cpIdx: -1, cpTime: 0, gap: 0,
        warnings: 0, penalty: 0, offTrack: false, limitT: 0, pos: slot + 1,
        pit: null, boxReq: false, prevR: lineDistance(this.track, c.physics.i), pitDecideLap: -1,
        radioFlags: {}, behindT: 0, pitEndT: null,
      });
      c.profile = profile(c.team);
      c.q.identity();
    });
    this.time = 0;
    this.raceTime = 0;
    this.started = false;
    this.nemesis = null;                 // set by the season screen (teamId, points gap)
    this.tape = new RaceTape(this);
    this.replay = null; this.photo = null;
    this.rv = { next: 0, tick: 0, closing: {}, lastNemAhead: null, intro: false, said: {} };
    this.leaderTimes = new Map();
    this.lights = { t: 0, phase: 'on', lit: 0 };
    this.leaderFinished = false;
    this.playerFinishedAt = null;
    this.flag.visible = false;
    this.snapCamera = true;
    this.smoke.clear(); this.debris.clear(); this.sparks.clear(); this.skids.clear(); this.spray.clear();
    for (const pod of this.built.lamps) for (const l of pod) l.material.emissiveIntensity = 0;
    this.updateProgress();
    this.sortPositions();
    this.place(0);
  }

  aiPlan(rnd, style) {
    const plan = this.basePlan(rnd);
    // Style bias: smooth drivers like hard tyres, aggressive ones and rookies softs
    if (style?.compound && rnd() < 0.5) plan.compound = style.compound;
    return plan;
  }

  basePlan(rnd) {
    const L = this.laps, r = rnd();
    if (L <= 3) return { compound: r < 0.7 ? 'soft' : 'medium', stopLap: null };
    if (L <= 5) {
      if (r < 0.4) return { compound: 'medium', stopLap: 3 };
      if (r < 0.75) return { compound: 'soft', stopLap: 2 + Math.round(rnd()) };
      return { compound: 'hard', stopLap: null };
    }
    if (r < 0.45) return { compound: 'medium', stopLap: 4 };
    if (r < 0.8) return { compound: 'soft', stopLap: 3 };
    return { compound: 'hard', stopLap: 5 };
  }

  // Laps still to drive, including the unfinished part of the current lap
  lapsRemaining(c) {
    if (c.lap === 0) return this.laps;
    const frac = (c.physics.i * this.track.spacing) / this.track.length;
    return Math.max(0, this.laps - (c.lap - 1) - frac);
  }

  requestBox(on = !this.player.boxReq) { if (!this.player.pit) this.player.boxReq = on; return this.player.boxReq; }
  setPitChoice(choice) { const pit = this.player.pit; if (pit && !pit.locked) Object.assign(pit.choice, choice); }

  defaultChoice(c) {
    const left = Math.max(0, this.laps - c.lap);
    return { compound: CarCondition.suggest(left, this.env.wetness), fw: c.cond.frontWingDamage > 0.25, rw: c.cond.rw > 0.25,
      fuel: c.cond.fuel < c.cond.fuelPerLap * (left + 0.2) };
  }

  aiWantsToPit(c) {
    const cond = c.cond, lapsLeft = this.laps - c.lap + 1;
    if (cond.puncture >= 0) return true;
    if (lapsLeft <= 1) return false;                         // never stop on the last lap
    if (cond.frontWingDamage > 0.45 || cond.rw > 0.4) return true;
    // Wrong tyres for the conditions
    const w = this.env.wetness, rain = cond.compound.rain;
    if ((!rain && w > 0.35) || (rain && w < 0.15)) return true;
    if (cond.compound.id === 'inter' && w > 0.75 && lapsLeft >= 3) return true;
    if (cond.maxWear > 0.78) return true;
    if (c.plan.stopLap && c.lap >= c.plan.stopLap && cond.stops === 0) return true;
    // Undercut: stuck behind someone for a while and the stop is due next lap
    if (c.plan.stopLap && cond.stops === 0 && c.plan.stopLap - c.lap === 1 && c.behindT > (c.ai?.style?.undercut ?? 25)) return true;
    return false;
  }

  onPitStopStart(c, run) {
    const me = this.player;
    if (!c.isPlayer && me && !me.finished && !me.retired && this.laps - c.lap >= 1) {
      const d = c.pos - me.pos;
      if (this.isNemesis(c) || Math.abs(d) <= 2) {
        const n = c.profile.short;
        this.rivalSay(d < 0 ? `${n} has pitted from P${c.pos}. Push now.` : `${n} has pitted behind you. Watch the undercut.`, this.isNemesis(c));
      }
    }
    if (this.camera.position.distanceTo(c.model.root.position) < 250 || c.isPlayer) c.crew = new PitCrew(this.scene, c, run);
    if (c.isPlayer || this.camera.position.distanceTo(c.model.root.position) < 80) this.emit('sfx', 'wheelgun');
    c.onTyresFitted = () => c.model.setCompound(run.choice.compound);
    if (c.isPlayer) this.emit('pitstop', 'start', run);
  }

  onPitStopEnd(c, run) {
    const ch = run.choice, cond = c.cond;
    cond.fit(ch.compound);
    cond.stops++; cond.used.push(ch.compound);
    if (ch.fw) cond.fw = [0, 0];
    if (ch.rw) cond.rw = 0;
    if (ch.fw || ch.rw) { c.model.repair(); if (!ch.rw) c.model.damageRearWing(cond.rw); }
    if (ch.fuel) cond.fuel += cond.fuelPerLap * 1.2;
    c.model.setCompound(ch.compound);
    c.model.setPuncture(-1);
    c.crew?.release();
    c.radioFlags = {};
    c.pitEndT = this.raceTime;
    if (c.isPlayer) this.emit('pitstop', 'end', run);
  }

  safeRelease(c, run) {
    // Hold the car if another car is coming down the fast lane right behind
    for (const o of this.cars) {
      if (o === c || !o.pit || o.pit.phase === 'stop') continue;
      const gap = run.r - o.pit.r;
      if (gap > 0 && gap < 14) return false;
    }
    return true;
  }

  weatherRadio(kind) {
    this.emit('radio', kind === 'rain' ? 'Rain is starting. Inters will be the call.' : 'Track is drying. Slicks soon.');
  }

  radio(c, key, text) {
    if (!c.isPlayer || c.radioFlags[key]) return;
    c.radioFlags[key] = true;
    this.emit('radio', text);
  }

  handleCondition(c, dt) {
    const cond = c.cond, p = c.physics;
    for (const ev of cond.events) {
      if (ev.type === 'wing') {
        const pos = c.model.breakWing(ev.side);
        if (pos) this.spawnDebris(pos, c.team, p);
        this.incident(c, 'wing');
        this.radio(c, 'wing' + ev.side, 'Front wing damage. Box this lap.');
      } else if (ev.type === 'rearwing') {
        c.model.damageRearWing(cond.rw);
        this.radio(c, 'rw', 'Rear wing damaged, we are losing downforce.');
      } else if (ev.type === 'puncture') {
        c.model.setPuncture(ev.wheel);
        this.incident(c, 'puncture');
        this.radio(c, 'punct', this.autoPitPuncture ? 'Puncture! Box, box.' : 'Puncture! Tap PIT to box this lap.');
        if (c.isPlayer && this.autoPitPuncture) c.boxReq = true;
      } else if (ev.type === 'fault') {
        const msg = { misfire: 'Engine misfire. Short shift and bring it home.', gearbox: 'Gearbox problem, it is stuck in gear.', hydraulics: 'Hydraulics pressure low, steering is heavy.' }[ev.fault];
        if (c.isPlayer) this.emit('radio', msg);
      } else if (ev.type === 'faultEnd' && c.isPlayer) this.emit('radio', 'Issue cleared. Push now.');
    }
    cond.events.length = 0;
    p.gearStuck = cond.fault?.type === 'gearbox';
    if (!c.isPlayer || c.finished) return;
    const lapsLeft = this.laps - c.lap + 1;
    if (cond.maxWear > 0.75 && lapsLeft > 1) this.radio(c, 'wear1', 'Tyres are going off. Box this lap?');
    if (cond.maxWear > 0.92 && lapsLeft > 1) this.radio(c, 'wear2', 'Tyres are gone! Box, box.');
    if (cond.engineT > 122) this.radio(c, 'heat', 'Engine temps high. Pull out of the tow.');
    // (skip right at the line, where the lap counter updates a step later)
    if (c.lap > 0 && c.physics.i > 100 && cond.fuel < cond.fuelPerLap * this.lapsRemaining(c) * 0.92) this.radio(c, 'fuel', 'Fuel is critical. Lift and coast.');
  }

  spawnDebris(pos, team, p) {
    const cols = [team.primary, team.secondary, team.accent, 0x24272c];
    for (let k = 0; k < 18; k++) {
      this.debris.spawn(pos.x, pos.y + 0.2, pos.z,
        p.vx * 0.5 + (Math.random() - 0.5) * 8, 2 + Math.random() * 5, p.vz * 0.5 + (Math.random() - 0.5) * 8,
        1.4 + Math.random(), 0.12 + Math.random() * 0.14, cols[k % cols.length], 12);
    }
  }

  // Crowd, marshals and yellow flags for things happening on track
  updateRaceAtmosphere(dt) {
    // Wall hits big enough to be an incident
    for (const c of this.cars) {
      const p = c.physics;
      if (p.hitWall > 0.8 && p.speed > 10) this.incident(c, 'hit');
      // Continuous scraping: a grinding sound while the car rides the wall
      if (c.isPlayer && p.scraping && p.speed > 8 && (!c.scrapeCD || this.time > c.scrapeCD)) {
        c.scrapeCD = this.time + 0.18; this.emit('sfx', 'scrape', Math.min(1, p.speed / 60));
      }
      if (p.hitWall > 0.4 && (c.isPlayer || c.model.root.position.distanceTo(this.camera.position) < 60)) {
        if (!c.sfxCD || this.time > c.sfxCD) { c.sfxCD = this.time + 0.5; this.emit('sfx', 'impact', p.hitWall * 10); }
      }
    }
    // Close battles passing a stand
    this.battleT += dt;
    if (this.battleT > 1 && this.crowd && this.order) {
      this.battleT = 0;
      for (let k = 1; k < this.order.length; k++) {
        const a = this.order[k - 1], b = this.order[k];
        if (a.finished || b.finished || a.pit || b.pit) continue;
        if (Math.abs(b.gap - a.gap) < 0.5 && b.gap >= 0) this.crowd.react('stand', b.model.root.position, 100, 2);
      }
    }
    // Marshal flags
    let yellow = false;
    const pm = this.player.physics.i * this.track.spacing;
    for (const m of this.marshals) {
      if (m.active > 0) {
        m.active -= dt;
        m.flag.visible = m.active > 0;
        m.cloth.rotation.y = Math.sin(this.time * 9) * 0.6;
        m.flag.rotation.z = Math.sin(this.time * 4.5) * 0.4;
        let ahead = m.m - pm;
        if (ahead < -this.track.length / 2) ahead += this.track.length;
        if (ahead > 0 && ahead < 400) yellow = true;
      }
    }
    if (yellow !== this.yellow) { this.yellow = yellow; this.emit('yellow', yellow); }
  }

  incident(c, kind) {
    const last = this.incidentCD.get(c) || -99;
    if (this.time - last < 4) return;
    this.incidentCD.set(c, this.time);
    const pos = c.model.root.position;
    if (this.crowd) this.crowd.react('gasp', pos, 150, 2.5);
    if (pos.distanceTo(this.camera.position) < 150) this.emit('sfx', kind === 'wing' ? 'crack' : 'gasp');
    // Yellow flags at the posts before the incident
    const im = c.physics.i * this.track.spacing, L = this.track.length;
    for (const m of this.marshals) {
      let before = im - m.m;
      if (before < -L / 2) before += L; else if (before > L / 2) before -= L;
      if (before >= -30 && before < 420) m.active = 8;
    }
  }

  flares(level) {
    if (!this.crowd) return;
    const cols = [0xff3b2e, 0xffd21a, this.player.team.primary, 0xf4f4f4];
    for (const sec of this.crowd.sections) {
      if (level < 2 && sec.k % 2) continue;
      const row = this.crowd.frontRow(sec);
      for (let n = 0; n < Math.min(3 * level, row.length); n++) {
        const p = row[Math.floor(Math.random() * row.length)];
        for (let k = 0; k < 6; k++) this.smoke.spawn(p.x, p.y + 1, p.z, (Math.random() - 0.5) * 2, 2 + Math.random() * 2, (Math.random() - 0.5) * 2,
          2.5 + Math.random() * 2, 0.6 + Math.random() * 0.4, cols[(n + k) % cols.length]);
      }
    }
  }

  confetti(level) {
    const f = this.track.frame(0);
    const cols = [0xff3b2e, 0xffd21a, 0x1e9fe6, 0x1fd15a, 0xf4f4f4, this.player.team.primary];
    for (let k = 0; k < 140 * level; k++) {
      const d = (Math.random() - 0.5) * (this.track.HW[0] * 2 + 10);
      this.debris.spawn(f.cx + f.rx * d + (Math.random() - 0.5) * 20, f.cy + 9 + Math.random() * 6, f.cz + f.rz * d + (Math.random() - 0.5) * 20,
        (Math.random() - 0.5) * 3, -1 - Math.random(), (Math.random() - 0.5) * 3, 3.5 + Math.random() * 2, 0.12, cols[k % cols.length], 1.5);
    }
  }

  buildFlag() {
    const g = new THREE.Group();
    const t = this.track, f = t.frame(0);
    const span = t.HW[0] + 3;
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3, 0.12), new THREE.MeshStandardMaterial({ color: 0xdddddd }));
    pole.position.y = 1.5;
    g.add(pole);
    this.flagCells = [];
    const mats = [new THREE.MeshStandardMaterial({ color: 0x111111 }), new THREE.MeshStandardMaterial({ color: 0xf4f4f4 })];
    for (let x = 0; x < 6; x++) for (let y = 0; y < 4; y++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.04), mats[(x + y) & 1]);
      m.position.set(0.2 + x * 0.3, 2.85 - y * 0.3, 0);
      g.add(m); this.flagCells.push([m, x]);
    }
    g.position.set(f.cx + f.rx * (span - 1.2), f.cy + 8.9, f.cz + f.rz * (span - 1.2));
    g.rotation.y = Math.atan2(f.tx, f.tz) + Math.PI / 2;
    return g;
  }

  setOrientation(o, w, h) {
    this.orientation = o;
    this.camera.aspect = w / h;
    this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  // ---------------- race logic ----------------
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
      this.started = true;
      this.emit('lights', 'go');
      if (this.crowd) { this.crowd.react('stand', null, 1e9, 6); this.flares(1); }
      this.emit('sfx', 'roar', 1);
      return true;
    }
    return false;
  }

  autoInput(c) {
    // Player autopilot for tests uses the AI driver at full pace
    if (!c.autoAI) c.autoAI = new AIDriver(c, this, { ...DIFFICULTY.hard, mistake: 0 }, Math.random);
    return c.autoAI.input(1 / 60);
  }

  step(dt, input) {
    const go = this.updateLights(dt);
    this.time += dt;
    for (const c of this.cars) c.physics.revving = !go;
    if (!go) return;
    this.raceTime += dt;
    this.lastDt = dt;
    this.env.update(dt, this.raceTime, this.started);
    for (const c of this.cars) c.cond.wet = this.env.wetness;
    this.updateRaceAtmosphere(dt);
    this.updateSlipstream(dt);
    const h = dt / 2;
    const P = this.track.def.pit;
    for (const c of this.cars) {
      if (c.retired) continue;
      if (c.pit) {
        if (c.pit.step(dt)) {
          c.pit = null; c.boxReq = false;
          const ai = c.ai || c.autoAI;
          if (ai) { ai.lane = c.physics.d - this.line[c.physics.i]; ai.holdT = 4; }
        }
      } else {
        let inp;
        if (c.isPlayer) inp = (this.autopilot || c.finished) ? this.autoInput(c) : assistInput(this, c, input, this.preset.brake);
        else inp = c.ai.input(dt);
        c.physics.update(h, inp);
        c.physics.update(h, inp);
      }
      if (!c.pit) c.cond.update(dt, c.physics, this.raceTime, this.track.length);
      else c.cond.computeMods(this.raceTime);
      this.handleCondition(c, dt);

      // Pit decisions and entry
      const r = lineDistance(this.track, c.physics.i);
      if (P && !c.pit && !c.finished) {
        if (!c.isPlayer && c.pitDecideLap !== c.lap && r > P.entry - 260 && r < P.entry - 200) {
          c.pitDecideLap = c.lap;
          c.boxReq = this.aiWantsToPit(c);
        }
        if (c.isPlayer && this.autopilot && c.pitDecideLap !== c.lap && r > P.entry - 260 && r < P.entry - 200) {
          c.pitDecideLap = c.lap; c.boxReq = c.boxReq || this.aiWantsToPit(c);
        }
        // Box called: take the pit road when passing the entry
        const called = c.boxReq && c.prevR < P.entry && r >= P.entry && r < P.entry + 30;
        // Or the player simply drives onto the pit entry road (fully off the track on the pit side)
        const drivenIn = c.isPlayer && r >= P.entry && r < P.from - 15 && c.physics.d * P.side > this.track.HW[c.physics.i] + 2.5 && c.physics.speed > 3;
        if (called || drivenIn) {
          c.pit = new PitRun(this, c, this.defaultChoice(c));
          if (c.isPlayer) this.emit('pitstop', 'enter', c.pit);
        }
      }
      c.prevR = r;
      if (c.crew) { c.crew.update(dt); if (c.crew.finished) { c.crew.dispose(); c.crew = null; } }
    }
    this.resolveContacts();
    this.updateProgress();
    this.trackLimits(dt);
    this.sortPositions();
    this.rivalTick(dt);
    this.tape.record();
  }

  // ---------------- replay ----------------
  startReplay() {
    if (!this.tape?.len) return false;
    for (const c of this.cars) {
      c.model.repair(); c.model.setPuncture(-1); c.model.setWheelsVisible(true); c.model.lift(0);
      if (c.crew) { c.crew.dispose(); c.crew = null; }
    }
    this.smoke.clear(); this.debris.clear(); this.sparks.clear(); this.skids.clear(); this.spray.clear();
    this.flag.visible = false;
    this.replay = { t: 0, playing: true, speed: 1, cam: 0, focus: this.player };
    this.tvAnchor = null; this.snapCamera = true;
    return true;
  }
  stopReplay() { this.replay = null; this.photo = null; }
  replaySeek(t) {
    const R = this.replay; if (!R) return;
    R.t = Math.max(0, Math.min(this.tape.duration, t));
    this.tvAnchor = null; this.snapCamera = true;
  }
  replayCycleCam() {
    const R = this.replay; R.cam = (R.cam + 1) % REPLAY_CAMS.length;
    this.tvAnchor = null; this.blendT = 0.5;
    return REPLAY_CAMS[R.cam];
  }
  replayFocus(step) {
    const R = this.replay;
    const order = this.cars.filter((c) => c.model.root.visible || c === R.focus).sort((a, b) => (a.replayPos || 99) - (b.replayPos || 99));
    const k = order.indexOf(R.focus);
    R.focus = order[(k + step + order.length) % order.length];
    this.tvAnchor = null; this.snapCamera = true;
    return R.focus;
  }
  updateReplay(dt) {
    const R = this.replay, T = this.tape;
    const adv = R.playing && !this.photo ? dt * R.speed : 0;
    if (adv) { R.t += adv; if (R.t >= T.duration) { R.t = T.duration; R.playing = false; } }
    T.apply(R.t);
    for (const c of this.cars) c.physics.distance += Math.max(0, c.physics.speed) * adv;
    this.time += adv;
    // leader has finished: chequered flag out
    this.flag.visible = T.lapAt(R.t) >= this.laps && this.cars.some((c) => c.finishTime && R.t >= c.finishTime);
    this.place(dt);
    this.smoke.update(dt); this.debris.update(dt); this.sparks.update(dt); this.spray.update(dt);
  }

  // ---------------- photo mode ----------------
  startPhoto() {
    this.photo = { yaw: 0.6, pitch: 0.22, dist: 7.5 };
    this.snapCamera = true;
  }
  stopPhoto() { this.photo = null; this.tvAnchor = null; this.snapCamera = true; this.blendT = 0; }

  // ---- rival team radio ----
  rivalSay(text, important = false, key = null) {
    if (key) { if (this.raceTime < (this.rv.said[key] ?? -1)) return false; }
    if (!important && this.raceTime < this.rv.next) return false;
    if (key) this.rv.said[key] = this.raceTime + 60;
    this.rv.next = this.raceTime + 14;
    this.emit('radio', text);
    return true;
  }

  isNemesis(c) { return this.nemesis && c.team.id === this.nemesis.teamId; }

  rivalEvent(kind, c, other) {
    const me = this.player;
    if (!me || me.finished || me.retired) return;
    if (kind === 'defend' && other === me) {
      const n = c.profile.short;
      this.rivalSay(c.profile.style === 'defender' ? `${n} is defending hard. Switch to the other side.` : `${n} is covering the inside.`, this.isNemesis(c), 'def' + c.team.id);
    }
  }

  rivalTick(dt) {
    const me = this.player, rv = this.rv;
    if (!me || me.finished || me.retired || !this.started) return;
    // Season nemesis briefing after the start
    if (!rv.intro && this.nemesis && this.raceTime > 8) {
      rv.intro = true;
      const nem = this.cars.find((c) => c.team.id === this.nemesis.teamId);
      if (nem) {
        const g = this.nemesis.gap, n = nem.profile.short, who = pronounOf(nem);
        this.rivalSay(g > 0 ? `${n} is ${g} points behind you in the title. Keep ${who} behind.`
          : g < 0 ? `${n} is ${-g} points ahead in the title. Beat ${who} today.` : `Level on points with ${n}. This one matters.`, true);
      }
    }
    rv.tick += dt;
    if (rv.tick < 0.5) return;
    rv.tick = 0;
    const order = this.order, k = order.indexOf(me);
    const v = Math.max(10, me.physics.speed);
    // A rival closing in from behind
    const back = order[k + 1];
    if (back && !back.retired && !back.pit && !back.finished) {
      const gt = (me.prog - back.prog) / v;
      const st = rv.closing[back.team.id] ??= { armed: true, last: gt };
      if (gt > 2.2) st.armed = true;
      if (st.armed && gt < 1.0 && gt > 0.5 && st.last >= 1.0 && this.raceTime > 30) {
        st.armed = false;
        const s = back.profile.style;
        const obj = pronounOf(back), subj = obj === 'her' ? 'she' : 'he';
        const tail = { aggressive: ' Expect a late lunge.', rookie: ` Rookie, give ${obj} room.`, veteran: ` Veteran, ${subj} will wait for a mistake.`,
          defender: '', smooth: ' Quick and tidy, cover the line.' }[s] ?? '';
        this.rivalSay(`${back.profile.short} is closing, ${gt.toFixed(1)} behind.${tail}`, this.isNemesis(back));
      }
      st.last = gt;
    }
    // Nemesis: who is ahead changed
    const nem = this.nemesis && this.cars.find((c) => c.team.id === this.nemesis.teamId);
    if (nem && !nem.retired && this.raceTime > 15) {
      const ahead = me.pos < nem.pos;
      // Only on-track passes count (not places swapped by pit stops)
      const pitting = [me, nem].some((c) => c.pit || this.raceTime - (c.pitEndT ?? -99) < 30);
      if (rv.lastNemAhead !== null && ahead !== rv.lastNemAhead && !pitting) {
        this.rivalSay(ahead ? `You're ahead of ${nem.profile.short} now. Big points.` : `${nem.profile.short} got by. Get back at ${pronounOf(nem)}.`, true);
      }
      rv.lastNemAhead = ahead;
    }
  }

  updateSlipstream(dt) {
    const t = this.track, L = t.length;
    for (const c of this.cars) {
      let tow = 0, dirty = 0;
      const myS = c.physics.i * t.spacing;
      for (const o of this.cars) {
        if (o === c || o.retired || (o.pit && !o.pit.visible) || c.pit) continue;
        let ds = o.physics.i * t.spacing - myS;
        if (ds > L / 2) ds -= L; else if (ds < -L / 2) ds += L;
        if (ds < 4 || ds > 32 || Math.abs(o.physics.d - c.physics.d) > 2.6) continue;
        const straight = Math.abs(t.K[c.physics.i]) < 1 / 450;
        // The tow fades once the braking zone starts, so it cannot carry a car into the corner
        const braking = this.plan[t.idx(c.physics.i + 90)] < c.physics.speed * 0.85;
        if (straight && !braking) tow = Math.max(tow, 1 - ds / 32);
        else if (ds < 18) dirty = Math.max(dirty, 1 - ds / 18);
      }
      c.physics.tow += (tow - c.physics.tow) * Math.min(1, dt * 3);
      c.physics.dirty += (dirty - c.physics.dirty) * Math.min(1, dt * 3);
    }
  }

  resolveContacts() {
    const t = this.track, L = t.length;
    const cs = this.cars.filter((c) => !c.retired && (!c.pit || c.pit.visible));
    // Cars on the pit path are driven by the path: contact moves only the other car
    for (const c of cs) c.physics.onRails = !!c.pit;
    for (let a = 0; a < cs.length; a++) for (let b = a + 1; b < cs.length; b++) {
      const A = cs[a].physics, B = cs[b].physics;
      const dmgK = cs[a].isPlayer || cs[b].isPlayer ? 1 : 0.6;   // AI-vs-AI contact is gentler on parts
      let ds = B.i * t.spacing - A.i * t.spacing;
      if (ds > L / 2) ds -= L; else if (ds < -L / 2) ds += L;
      const dd = B.d - A.d;
      if (Math.abs(ds) >= CAR_LEN || Math.abs(dd) >= CAR_W) continue;
      const penL = CAR_LEN - Math.abs(ds), penD = CAR_W - Math.abs(dd);
      const rel = Math.abs(A.speed - B.speed);
      if (penD < penL * 0.55) {
        // Side by side: push apart sideways, bleed a little speed
        const s = Math.sign(dd) || 1;
        const shareA = A.onRails ? 0 : B.onRails ? 1 : 0.5;
        this.nudge(A, -s * penD * shareA); this.nudge(B, s * penD * (1 - shareA));
        A.vR = 0; B.vR = 0;
        this.scaleSpeed(A, 0.995); this.scaleSpeed(B, 0.995);
        A.hitWall = Math.max(A.hitWall, 0.35); B.hitWall = Math.max(B.hitWall, 0.35);
        A.wallSide = s; B.wallSide = -s;
        const lat = (3 + rel * 0.5) * dmgK;
        A.impact = { speed: lat, kind: 'side', side: s }; B.impact = { speed: lat, kind: 'side', side: -s };
      } else {
        // Nose to tail: the car behind loses speed, the one ahead gets a shove
        const [rear, front] = ds > 0 ? [A, B] : [B, A];
        const fwdPush = penL;
        if (!rear.onRails) { rear.x -= -Math.sin(rear.heading) * fwdPush; rear.z -= -Math.cos(rear.heading) * fwdPush; }
        else if (!front.onRails) { front.x += -Math.sin(front.heading) * fwdPush; front.z += -Math.cos(front.heading) * fwdPush; }
        if (rear.speed > front.speed) {
          const vr = rear.speed, vf = front.speed;
          this.setSpeed(rear, vf - 1 - rel * 0.2);
          this.setSpeed(front, vf + (vr - vf) * 0.35);
          if (rel > 9) { front.drift = 1; front.heading += (Math.random() - 0.5) * 0.4; }
          rear.hitWall = Math.max(rear.hitWall, Math.min(1, rel / 12));
          front.hitWall = Math.max(front.hitWall, Math.min(1, rel / 12));
          rear.wallSide = 0; front.wallSide = 0;
          rear.impact = { speed: rel * dmgK, kind: 'nose', side: 0 };
          front.impact = { speed: rel * dmgK, kind: 'tail', side: 0 };
        }
      }
    }
  }
  nudge(p, d) { if (p.onRails) return; p.x += -this.track.TZ[p.i] * d; p.z += this.track.TX[p.i] * d; }
  setSpeed(p, v) {
    if (p.onRails) return;
    const fx = -Math.sin(p.heading), fz = -Math.cos(p.heading);
    p.vx = fx * Math.max(0, v); p.vz = fz * Math.max(0, v); p.speed = Math.max(0, v);
  }
  scaleSpeed(p, k) { if (p.onRails) return; p.vx *= k; p.vz *= k; p.speed *= k; }

  updateProgress() {
    const t = this.track, N = t.N, L = t.length;
    for (const c of this.cars) {
      const i = c.physics.i;
      for (let q = 0; q < 3; q++) if (Math.abs(i - Math.round((q + 1) * N / 4)) < 40) c.marks[q] = true;
      if (c.prevI > N - 80 && i < 80 && this.started) {
        if (c.lap === 0) { c.lap = 1; c.lapStart = this.raceTime; if (c.isPlayer) this.emit('lap', c); }
        else if (c.marks.every(Boolean)) {
          const lt = this.raceTime - c.lapStart;
          c.last = lt; c.best = c.best === null ? lt : Math.min(c.best, lt);
          c.lapStart = this.raceTime; c.marks = [false, false, false];
          if (!c.finished && c.lap >= this.laps) {
            c.finished = true;
            c.finishTime = this.raceTime + c.penalty;
            if (!this.leaderFinished) {
              this.leaderFinished = true; this.flag.visible = true; this.emit('chequered', c);
              if (this.crowd) this.crowd.react('cheer', null, 1e9, c.isPlayer ? 14 : 9);
              this.flares(c.isPlayer ? 2 : 1); this.confetti(c.isPlayer ? 2 : 1);
              this.emit('sfx', 'roar', c.isPlayer ? 1.4 : 1);
            }
            if (c.isPlayer) { this.playerFinishedAt = this.time; this.emit('finish', c); }
          }
          c.lap++;
          if (c.isPlayer) this.emit('lap', c);
        }
      }
      c.prevI = i;
      if (c.finished) c.prog = this.laps * L + 1e6 - c.finishTime;
      else if (c.lap === 0) c.prog = i > N / 2 ? i * t.spacing - L : i * t.spacing;
      else c.prog = (c.lap - 1) * L + i * t.spacing;
      // timing checkpoints every 20 m of race distance
      const cp = Math.floor((c.finished ? this.laps * L : c.prog) / 20);
      if (cp !== c.cpIdx && !c.finished) {
        c.cpIdx = cp; c.cpTime = this.raceTime;
        if (!this.leaderTimes.has(cp)) this.leaderTimes.set(cp, this.raceTime);
      }
    }
  }

  sortPositions() {
    const L = this.track.length;
    const sorted = this.cars.slice().sort((a, b) => {
      if (a.retired !== b.retired) return a.retired ? 1 : -1;
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      return b.prog - a.prog;
    });
    const leader = sorted[0];
    sorted.forEach((c, k) => {
      const prev = c.pos;
      c.pos = k + 1;
      if (c.isPlayer && prev !== c.pos && this.started) this.emit('position', c.pos, prev);
      if (this.started && prev > c.pos && !c.finished && !c.pit && this.crowd) {
        const big = c.isPlayer || c.pos === 1;
        this.crowd.react('cheer', c.model.root.position, big ? 170 : 110, big ? 4.5 : 3);
        if (big) this.emit('sfx', 'cheer', c.model.root.position);
      }
      if (c === leader) c.gap = 0;
      else if (c.finished) c.gap = c.finishTime - leader.finishTime;
      else if (leader.prog - c.prog > L && !leader.finished) c.gap = -Math.floor((leader.prog - c.prog) / L);
      else c.gap = c.cpTime - (this.leaderTimes.get(c.cpIdx) ?? c.cpTime) + c.penalty;
    });
    this.order = sorted;
    for (let k = 1; k < sorted.length; k++) {
      const c = sorted[k], ahead = sorted[k - 1];
      const close = !c.finished && !ahead.finished && c.gap - ahead.gap < 1.0 && c.gap >= 0 && ahead.gap >= 0;
      c.behindT = close ? (c.behindT || 0) + (this.lastDt || 0) : 0;
    }
  }

  trackLimits(dt) {
    const c = this.player, p = c.physics, t = this.track;
    if (!this.started || c.finished) return;
    c.limitT = Math.max(0, c.limitT - dt);
    const sd = p.d >= 0 ? t.right : t.left;
    const edge = t.HW[p.i] + sd.kw[p.i] + 1.1;
    const corner = sd.kw[p.i] > 0;
    if (corner && Math.abs(p.d) > edge && p.speed > 15) c.offTrack = true;
    if (c.offTrack && Math.abs(p.d) < t.HW[p.i]) {
      c.offTrack = false;
      if (c.limitT <= 0) {
        c.limitT = 3;
        c.warnings++;
        const pen = c.warnings % 3 === 0;
        if (pen) c.penalty += 5;
        this.emit('limits', c.warnings, pen, c.penalty);
      }
    }
  }

  retire() { this.player.retired = true; this.emit('finish', this.player); }

  results() {
    const leader = this.order[0];
    return this.order.map((c) => ({
      pos: c.pos, team: c.team, code: c.code, driver: c.team.driver, isPlayer: c.isPlayer,
      finished: c.finished, retired: c.retired, best: c.best, penalty: c.penalty,
      time: c.finished ? c.finishTime : null,
      gap: c === leader ? 0 : c.finished ? c.finishTime - leader.finishTime : null,
      lapsDown: !c.finished && leader.finished ? Math.max(0, this.laps - c.lap + 1) : 0,
      points: c.retired ? 0 : POINTS[c.pos - 1] || 0,
      stops: c.cond.stops, tyres: c.cond.used.map((x) => COMPOUND[x].letter).join('-'),
    }));
  }

  // ---------------- effects ----------------
  updateEffects(dt) {
    this.emitAcc += dt;
    const tick = this.emitAcc > 1 / 40;
    if (tick) this.emitAcc = 0;
    const camP = this.camera.position;
    for (const c of this.cars) {
      const p = c.physics, root = c.model.root;
      const near = root.position.distanceTo(camP) < 90;
      const wet = this.env.wetness;
      // Spray behind the car on a wet track (light, short-lived mist)
      if (near && wet > 0.2 && p.speed > 15 && tick) {
        const back = new THREE.Vector3(0, 0.25, 2.3).applyMatrix4(root.matrixWorld);
        // The player's own spray would fill the chase camera, so only rivals throw it
        const n = c.isPlayer ? 0 : Math.ceil(wet * 2);
        for (let k = 0; k < n; k++) this.spray.spawn(back.x + (Math.random() - 0.5) * 1.4, back.y, back.z + (Math.random() - 0.5) * 1.4,
          p.vx * 0.6 + (Math.random() - 0.5) * 1.5, 0.4 + Math.random() * 0.6, p.vz * 0.6 + (Math.random() - 0.5) * 1.5,
          0.3 + wet * 0.2, 0.15 + wet * 0.08, 0xdfe4ea);
      }
      c.model.setBrakeGlow(near ? p.brakeHeat * 1.4 - 0.15 : 0);
      if (!near) { for (const w of WHEELS) this.skids.lift(c.code + w.id); continue; }
      const sp = Math.max(0, p.speed);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(c.q);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(c.q);
      const vel = new THREE.Vector3(p.vx, 0, p.vz);
      const wpos = WHEELS.map((w) => w.p.clone().applyMatrix4(root.matrixWorld));
      const onRoad = p.surface === SURF.ROAD || p.surface === SURF.KERB;
      WHEELS.forEach((w, k) => {
        const rearSlide = w.rear && (p.drift > 0.12 || (p.slip > 0.5 && sp > 20));
        const frontSlide = !w.rear && (p.lockup || p.slip > 0.45);
        if (onRoad && sp > 6 && (rearSlide || frontSlide)) {
          this.skids.add(c.code + w.id, wpos[k], up, w.rear ? 0.38 : 0.3);
          if (tick) this.smoke.spawn(wpos[k].x, wpos[k].y + 0.2, wpos[k].z,
            vel.x * 0.25 + (Math.random() - 0.5) * 2, 1 + Math.random(), vel.z * 0.25 + (Math.random() - 0.5) * 2,
            1.1 + Math.random() * 0.6, 0.35 + Math.random() * 0.25, Math.random() < 0.5 ? 0xc9ccd0 : 0xd8dadd);
        } else this.skids.lift(c.code + w.id);
      });
      if (tick && sp > 4 && (p.surface === SURF.GRAVEL || p.surface === SURF.GRASS)) {
        const cols = p.surface === SURF.GRAVEL ? [0xd8c38c, 0xbfa874, 0x9a8862] : [0x4f9a3a, 0x6b4a2b, 0x3e7e2e];
        for (let k = 0; k < Math.min(6, 1 + sp / 10); k++) {
          const w = wpos[2 + (k & 1)];
          const back = fwd.clone().multiplyScalar(-(2 + Math.random() * sp * 0.25));
          this.debris.spawn(w.x, w.y + 0.15, w.z, back.x + (Math.random() - 0.5) * 3, 2 + Math.random() * 4, back.z + (Math.random() - 0.5) * 3,
            0.7 + Math.random() * 0.4, 0.09 + Math.random() * 0.1, cols[k % 3], 14);
        }
        if (p.surface === SURF.GRAVEL) {
          const w = wpos[2];
          this.smoke.spawn(w.x, w.y + 0.3, w.z, (Math.random() - 0.5), 0.8, (Math.random() - 0.5), 1.3, 0.5, 0xd9c99d);
        }
      }
      const sparkAt = (pt, n, spread) => {
        for (let k = 0; k < n; k++) this.sparks.spawn(pt.x, pt.y + 0.1, pt.z,
          vel.x * 0.6 + (Math.random() - 0.5) * spread, 1 + Math.random() * 3, vel.z * 0.6 + (Math.random() - 0.5) * spread,
          0.25 + Math.random() * 0.3, 0.05 + Math.random() * 0.04, Math.random() < 0.6 ? 0xffb02e : 0xfff1a8, 9);
      };
      if (p.hitWall > 0.4 && sp > 8) {
        const side = new THREE.Vector3(p.wallSide, 0, p.wallSide ? 0 : -1.8).applyQuaternion(c.q);
        sparkAt(root.position.clone().add(side), 3, 6);
      }
      if (tick && p.bottoming > 0.1 && sp > 40) sparkAt(root.position.clone().addScaledVector(fwd, 0.4), Math.ceil(p.bottoming * 4), 3);
      // Puncture: rim sparks from the deflated wheel
      const cond = c.cond;
      if (cond.puncture >= 0 && sp > 8 && tick) {
        const wi = [0, 1, 2, 3][cond.puncture];
        sparkAt(wpos[wi], 3, 2);
      }
      // Engine smoke when overheating or misfiring
      if (tick && (cond.engineT > 122 || cond.fault?.type === 'misfire')) {
        const ex = root.position.clone().addScaledVector(fwd, -2.2).addScaledVector(up, 0.6);
        this.smoke.spawn(ex.x, ex.y, ex.z, vel.x * 0.3, 1.5, vel.z * 0.3, 1.4, 0.3, cond.fault ? 0x3a3c40 : 0x9a9ea4);
      }
    }
    this.smoke.update(dt); this.debris.update(dt); this.sparks.update(dt); this.spray.update(dt);
  }

  // ---------------- cars + camera ----------------
  poseCar(c, dt) {
    const p = c.physics, t = this.track, j = p.j ?? p.i;
    const f = t.frame(j);
    const fx = -Math.sin(p.heading), fz = -Math.cos(p.heading);
    const along = f.tx * fx + f.tz * fz;
    const F = new THREE.Vector3(fx, f.ty * along, fz).normalize();
    let U = new THREE.Vector3(f.nx, f.ny, f.nz);
    const R = new THREE.Vector3().crossVectors(F, U).normalize();
    U = new THREE.Vector3().crossVectors(R, F).normalize();
    tmpM.makeBasis(R, U, F.clone().negate());
    const q = new THREE.Quaternion().setFromRotationMatrix(tmpM);
    if (this.snapCamera) c.q.copy(q); else c.q.slerp(q, 1 - Math.exp(-dt * 14));
    c.model.root.quaternion.copy(c.q);
    c.model.root.position.set(p.x, p.y, p.z);
    c.model.root.updateMatrixWorld();
    c.model.update(p.distance, -p.steer, this.env.rain > 0.1 || this.env.wetness > 0.4, this.time);
  }

  place(dt) {
    for (const c of this.cars) this.poseCar(c, dt);
    const pc = this.focus, p = pc.physics, t = this.track, j = p.j ?? p.i;
    const mode = this.cameraMode.id;
    const cu = new THREE.Vector3(0, 1, 0).applyQuaternion(pc.q);
    const cf = new THREE.Vector3(0, 0, -1).applyQuaternion(pc.q);
    const pos = pc.model.root.position;
    const portrait = this.orientation === 'portrait';
    let want, look, up, rate = 9, fovAdd = 0, near = 0.3;

    if (mode === 'chase') {
      want = pos.clone().addScaledVector(cf, portrait ? -9.5 : -7.8).addScaledVector(cu, portrait ? 3.1 : 2.5);
      look = pos.clone().addScaledVector(cf, 6).addScaledVector(cu, 0.9);
      up = UP.clone().lerp(cu, 0.55);
    } else if (mode === 'high') {
      want = pos.clone().addScaledVector(cf, portrait ? -15 : -12.5).addScaledVector(cu, portrait ? 7 : 5.4);
      look = pos.clone().addScaledVector(cf, 10).addScaledVector(cu, 0.4);
      up = UP.clone().lerp(cu, 0.4);
      fovAdd = -4;
    } else if (mode === 'cockpit') {
      want = pos.clone().addScaledVector(cu, 1.22).addScaledVector(cf, 0.2);
      look = want.clone().addScaledVector(cf, 30).addScaledVector(cu, -1.0);
      up = cu.clone();
      rate = 60; fovAdd = 6; near = 0.05;
    } else if (mode === 'photo') {
      // Free orbit around the car: yaw 0 = straight behind
      const P = this.photo;
      const back = cf.clone().setY(0).normalize().negate();
      const side = new THREE.Vector3(-back.z, 0, back.x);
      const dir = back.multiplyScalar(Math.cos(P.yaw)).addScaledVector(side, Math.sin(P.yaw)).multiplyScalar(Math.cos(P.pitch));
      dir.y = Math.sin(P.pitch);
      look = pos.clone().addScaledVector(UP, 0.6);
      want = look.clone().addScaledVector(dir, P.dist);
      up = UP.clone();
      rate = 60; fovAdd = -6;
    } else if (mode === 'tv') {
      const a = this.tvAnchor;
      const ahead = a ? (a.x - pos.x) * cf.x + (a.z - pos.z) * cf.z : 0;
      if (!a || ahead < -45 || pos.distanceTo(a) > 280) {
        const ti = t.idx(j + Math.round(150 / t.spacing));
        const side = (this.tvSide *= -1);
        const sd = side > 0 ? t.right : t.left;
        const [x, y, z] = t.point(ti, side * (sd.barrier[ti] + 14));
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
    if (this.snapCamera || mode === 'tv' || mode === 'photo') k = 1;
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
    const sp = Math.max(0, p.speed);
    const shake = p.kerbHit * 0.05 + p.hitWall * 0.22 + p.bottoming * 0.08 + (sp > 60 ? (sp - 60) / 30 * 0.012 : 0);
    const sh = mode === 'photo' || this.replay ? 0 : mode === 'top' || mode === 'tv' ? shake * 0.3 : shake;
    this.camera.position.copy(this.camPos).add(new THREE.Vector3((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh));
    this.camera.up.copy(this.camUp);
    this.camera.lookAt(this.camLook);
    const fov = (portrait ? 74 : 60) + fovAdd + (mode === 'top' || mode === 'tv' || mode === 'photo' ? 0 : Math.min(12, sp / 8));
    if (Math.abs(this.camera.fov - fov) > 0.05 || this.camera.near !== near) {
      this.camera.fov = fov; this.camera.near = near; this.camera.updateProjectionMatrix();
    }

    // Chequered flag waves once the leader has finished
    if (this.flag.visible) for (const [m, x] of this.flagCells) m.position.z = Math.sin(this.time * 9 - x * 0.9) * 0.12 * x / 5;

    this.built.sky.position.copy(this.camera.position);
    this.env.updateRain(dt, this.camera, new THREE.Vector3(p.vx, 0, p.vz));
    this.env.updateGlare(this.camera);
    this.crowd?.update(dt, this.camera.position);
    const sd = this.env.sunDir || new THREE.Vector3(0.4, 0.9, 0.3);
    this.sun.position.set(pos.x + sd.x * 100, pos.y + sd.y * 100, pos.z + sd.z * 100);
    this.sun.target.position.copy(pos);
  }

  update(dt, input) {
    if (this.replay) { this.updateReplay(dt); return; }
    if (this.photo) { this.place(0); return; }
    if (this.paused) return;
    this.step(dt, input);
    this.place(dt);
    this.updateEffects(dt);
  }

  // 0..1 how deep the camera is inside the tunnel (street circuit)
  tunnelDepth() {
    const T = this.def?.tunnel;
    if (!T || !this.player) return 0;
    const m = this.focus.physics.i * this.track.spacing;
    const k = Math.min(m - T.from, T.to - m) / 25;
    return Math.max(0, Math.min(1, k + 0.4));
  }

  render() {
    const k = this.tunnelDepth(), cam = this.cameraMode.id;
    if (k > 0 && cam !== 'top' && cam !== 'tv') {
      const e = this.renderer.toneMappingExposure;
      this.renderer.toneMappingExposure = e * (1 - 0.42 * k);
      this.renderer.render(this.scene, this.camera);
      this.renderer.toneMappingExposure = e;
    } else this.renderer.render(this.scene, this.camera);
  }
}
