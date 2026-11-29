import * as THREE from 'three';
import { Viewport } from './core/viewport.js';
import { GarageScene } from './scenes/garage.js';
import { DriveScene } from './scenes/drive.js';
import { TEAMS } from './cars/teams.js';
import { TRACKS } from './tracks/defs.js';
import { Input } from './ui/input.js';
import { SpeedLines } from './fx/effects.js';

const stage = document.getElementById('stage');
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const $ = (id) => document.getElementById(id);
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

const garage = new GarageScene(renderer, TEAMS);
let drive = null;
let mode = 'garage';
let trackIndex = 0;

const viewport = new Viewport(stage, renderer, (vp) => {
  const { w, h } = vp.size;
  garage.setOrientation(vp.orientation, w, h);
  drive?.setOrientation(vp.orientation, w, h);
});

// ---------------- Garage HUD ----------------
const chips = $('chips');
TEAMS.forEach((t, i) => {
  const b = document.createElement('button');
  b.style.background = `linear-gradient(135deg, ${hex(t.primary)} 60%, ${hex(t.secondary)} 60%)`;
  b.setAttribute('aria-label', t.name);
  b.onclick = () => showTeam(garage.setTeam(i));
  chips.appendChild(b);
});

function showTeam(team) {
  const root = document.documentElement.style;
  root.setProperty('--team', hex(team.primary === 0xf2f2f2 ? team.secondary : team.primary));
  root.setProperty('--accent', hex(team.accent === 0x111418 || team.accent === 0x14161a ? team.secondary : team.accent));
  $('tNum').textContent = team.number;
  $('tName').textContent = team.name.toUpperCase();
  $('tDriver').textContent = team.driver.toUpperCase();
  $('tStats').innerHTML = Object.entries(team.stats).map(([k, v]) =>
    `<div class="stat">${k.toUpperCase()}<div class="bar">${
      Array.from({ length: 10 }, (_, i) => `<i class="${i < v ? 'on' : ''}"></i>`).join('')}</div></div>`).join('');
  [...chips.children].forEach((c, i) => c.classList.toggle('on', i === garage.index));
  document.body.classList.remove('swap'); void document.body.offsetWidth; document.body.classList.add('swap');
}
showTeam(TEAMS[0]);

const pick = $('trackPick');
TRACKS.forEach((t, i) => {
  const b = document.createElement('button');
  b.innerHTML = `${t.name.toUpperCase()}<small>${t.subtitle.toUpperCase()}</small>`;
  b.onclick = () => { trackIndex = i; syncPick(); };
  pick.appendChild(b);
});
const syncPick = () => [...pick.children].forEach((c, i) => c.classList.toggle('on', i === trackIndex));
syncPick();

$('prev').onclick = () => showTeam(garage.next(-1));
$('next').onclick = () => showTeam(garage.next(1));
$('cam').onclick = () => { $('camName').textContent = garage.cyclePreset(); };
$('driveBtn').onclick = () => startDrive();

window.addEventListener('keydown', (e) => {
  if (mode === 'garage') {
    if (e.key === 'ArrowLeft') showTeam(garage.next(-1));
    if (e.key === 'ArrowRight') showTeam(garage.next(1));
    if (e.key === 'c' || e.key === 'C') $('camName').textContent = garage.cyclePreset();
    if (e.key === 'Enter') startDrive();
  } else {
    if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') togglePause();
    if (e.key === 'r' || e.key === 'R') drive.physics.recover();
    if (e.key === 'c' || e.key === 'C') showCamToast(drive.cycleCamera().name);
  }
});

let dragging = null;
canvas.addEventListener('pointerdown', (e) => { if (mode !== 'garage') return; dragging = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const s = viewport.scale;
  garage.drag((e.clientX - dragging.x) / s, (e.clientY - dragging.y) / s);
  dragging = { x: e.clientX, y: e.clientY };
  $('hint').style.opacity = 0;
});
const end = () => { dragging = null; };
canvas.addEventListener('pointerup', end);
canvas.addEventListener('pointercancel', end);

// ---------------- Drive ----------------
const input = new Input($('dhud'));
const fmt = (t) => {
  if (t === null || t === undefined) return '–';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
};

function ensureDrive() {
  if (drive) return drive;
  drive = new DriveScene(renderer);
  const { w, h } = viewport.size;
  drive.setOrientation(viewport.orientation, w, h);
  drive.on('lights', (n) => {
    const el = $('lightsMsg');
    if (n === 'go') {
      el.className = 'lights'; el.textContent = 'GO!';
      setTimeout(() => { if (el.textContent === 'GO!') el.textContent = ''; }, 1200);
    } else { el.className = 'lights dots'; el.textContent = '●'.repeat(n) + '○'.repeat(5 - n); }
  });
  drive.on('lap', (L) => {
    $('lapNo').textContent = `LAP ${L.n}`;
    $('lapLast').textContent = fmt(L.last);
    $('lapBest').textContent = fmt(L.best);
  });
  return drive;
}

function startDrive() {
  ensureDrive();
  const def = TRACKS[trackIndex];
  drive.load(def, TEAMS[garage.index]);
  $('trackName').textContent = def.name.toUpperCase();
  $('lapNo').textContent = 'LAP –';
  $('lapLast').textContent = '–'; $('lapBest').textContent = '–';
  mode = 'drive';
  $('hud').classList.add('hidden');
  $('dhud').classList.remove('hidden');
  $('assistName').textContent = drive.physics.assist.name;
  showCamToast(drive.cameraMode.name);
  setPaused(false);
}

function setPaused(p) {
  if (!drive) return;
  drive.paused = p;
  $('pauseMenu').classList.toggle('hidden', !p);
}
const togglePause = () => setPaused(!drive.paused);
let toastTimer = 0;
function showCamToast(name) {
  const el = $('camToast');
  el.textContent = name;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1100);
}
$('camBtn').onclick = () => showCamToast(drive.cycleCamera().name);
$('pmAssist').onclick = () => { $('assistName').textContent = drive.cycleAssist().name; };
$('pauseBtn').onclick = togglePause;
$('pmResume').onclick = () => setPaused(false);
$('pmRestart').onclick = () => { drive.restart(); $('lapNo').textContent = 'LAP –'; setPaused(false); };
$('pmRecover').onclick = () => { drive.physics.recover(); setPaused(false); };
$('pmTrack').onclick = () => { trackIndex = (trackIndex + 1) % TRACKS.length; syncPick(); startDrive(); };
$('pmGarage').onclick = () => {
  setPaused(false);
  mode = 'garage';
  $('dhud').classList.add('hidden');
  $('hud').classList.remove('hidden');
};

const speedLines = new SpeedLines($('speedLines'));
function updateDriveHud() {
  const p = drive.physics, L = drive.lap;
  $('spd').textContent = Math.round(Math.abs(p.speed) * 3.6);
  $('gear').textContent = p.speed < -0.5 ? 'R' : p.speed < 0.5 && p.input.throttle === 0 ? 'N' : p.gear;
  $('revs').style.width = `${Math.max(0, Math.min(1, (p.rpm - 4000) / 8500)) * 100}%`;
  $('lapTime').textContent = L.started ? fmt(drive.time - L.start) : '0:00.000';
  const bank = Math.abs(drive.track.BANK[p.i]) * 180 / Math.PI;
  const chip = $('bankChip');
  chip.textContent = `BANK ${bank.toFixed(0)}°`;
  chip.style.opacity = bank > 3 ? 1 : 0;
}

// ---------------- Loop ----------------
const clock = new THREE.Clock();
let hudTick = 0;
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  if (mode === 'garage') {
    garage.update(dt);
    garage.render();
  } else {
    drive.update(dt, input.read());
    hudTick += dt;
    if (hudTick > 0.05) { hudTick = 0; updateDriveHud(); }
    const kmh = Math.max(0, drive.physics.speed) * 3.6;
    const amt = drive.paused || drive.cameraMode.id === 'top' || drive.cameraMode.id === 'tv' ? 0 : Math.max(0, (kmh - 210) / 110) * 0.9;
    const { w, h } = viewport.size;
    speedLines.draw(Math.min(0.9, amt), w, h);
    drive.render();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Debug / test hooks
window.__garage = garage;
window.__app = {
  startDrive: (track = 0, team = 0) => { trackIndex = track; garage.setTeam(team, true); showTeam(TEAMS[team]); syncPick(); startDrive(); return drive; },
  get drive() { return drive; },
};
