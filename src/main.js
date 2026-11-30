import * as THREE from 'three';
import { Viewport } from './core/viewport.js';
import { PerfGovernor } from './core/perf.js';
import { GarageScene } from './scenes/garage.js';
import { RaceScene } from './scenes/race.js';
import { TEAMS } from './cars/teams.js';
import { TRACKS } from './tracks/defs.js';
import '../bonus/village/index.js';   // bonus stage: delete this line + bonus/village to remove it
import { DIFFICULTY } from './race/ai.js';
import { Input } from './ui/input.js';
import { SpeedLines } from './fx/effects.js';
import { Sound } from './audio/sound.js';
import { TIMES, WEATHER } from './world/environment.js';
import { TitleScene } from './scenes/title.js';
import { playAdaIntro } from '../modules/ada-intro/ada-intro.js';
import { PRESETS } from './race/assists.js';
import { SetupScene } from './scenes/setup.js';
import { profile } from './race/personality.js';
import { loadSeason, newSeason, clearSeason, recordRound, standings, previousStandings, bestSeason } from './race/season.js';
import { LapRecorder, getRecord, ghostEnabled, setGhostEnabled } from './race/records.js';
import { PodiumScene } from './scenes/podium.js';
import { PARTS, MAX_LEVEL, levels as upgLevels, nextCost, buy as buyUpgrade, points as upgPoints, racePoints } from './race/upgrades.js';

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
const store = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* blocked */ } },
};

const garage = new GarageScene(renderer, TEAMS);
let race = null;
let recorder = null;
let trackDetach = null;
let mode = 'intro';
let trackIndex = +store.get('vgp.track', 0) || 0;
if (!TRACKS[trackIndex]) trackIndex = 0;   // e.g. a removed bonus track
let laps = +store.get('vgp.laps', 3) || 3;
let diffId = store.get('vgp.diff', 'medium');
let tyreId = store.get('vgp.tyre', 'medium');
if (!['soft', 'medium', 'hard', 'inter', 'wet'].includes(tyreId)) tyreId = 'medium';
let weatherId = store.get('vgp.weather', 'dry'); if (!WEATHER[weatherId]) weatherId = 'dry';
let timeId = store.get('vgp.time', 'afternoon'); if (!TIMES[timeId]) timeId = 'afternoon';
const sound = new Sound();
sound.enabled = store.get('vgp.sound', 'on') !== 'off';
if (!DIFFICULTY[diffId]) diffId = 'medium';

const title = new TitleScene(renderer);
const setupScene = new SetupScene(renderer);
const podium = new PodiumScene(renderer);
title.setTeam(TEAMS[0]);
const viewport = new Viewport(stage, renderer, (vp) => {
  const { w, h } = vp.size;
  garage.setOrientation(vp.orientation, w, h);
  title.setOrientation(vp.orientation, w, h);
  setupScene.setOrientation(vp.orientation, w, h);
  podium.setOrientation(vp.orientation, w, h);
  race?.setOrientation(vp.orientation, w, h);
});
const perf = new PerfGovernor(viewport, store);

// ---------------- Garage HUD ----------------
const chips = $('chips');
TEAMS.forEach((t, i) => {
  const b = document.createElement('button');
  b.style.background = `linear-gradient(135deg, ${hex(t.primary)} 60%, ${hex(t.secondary)} 60%)`;
  b.setAttribute('aria-label', t.name);
  b.onclick = () => showTeam(garage.setTeam(i));
  chips.appendChild(b);
});

function teamColor(team) { return team.primary === 0xf2f2f2 ? team.secondary : team.primary; }
const lum = (c) => (0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255)) / 255;
// HUD accent: the team's accent if it reads on dark glass, else the brightest team colour
function accentColor(team) {
  for (const c of [team.accent, team.primary, team.secondary]) if (lum(c) > 0.35) return c;
  return 0xffffff;
}
function showTeam(team) {
  const root = document.documentElement.style;
  root.setProperty('--team', hex(teamColor(team)));
  root.setProperty('--accent', hex(accentColor(team)));
  $('tNum').textContent = team.number;
  $('tName').textContent = team.name.toUpperCase();
  $('tDriver').textContent = team.driver.toUpperCase();
  const pf = profile(team);
  $('tStyle').innerHTML = `<b>${pf.styleInfo.name}</b>${pf.bio}`;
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
  b.onclick = () => { trackIndex = i; store.set('vgp.track', i); syncPicks(); };
  pick.appendChild(b);
});
[3, 5, 7].forEach((n) => {
  const b = document.createElement('button'); b.textContent = n; b.dataset.v = n;
  b.onclick = () => { laps = n; store.set('vgp.laps', n); syncPicks(); };
  $('lapPick').appendChild(b);
});
Object.values(DIFFICULTY).forEach((d) => {
  const b = document.createElement('button'); b.textContent = d.name === 'MEDIUM' ? 'MED' : d.name; b.dataset.v = d.id;
  b.onclick = () => { diffId = d.id; store.set('vgp.diff', d.id); syncPicks(); };
  $('diffPick').appendChild(b);
});
[['beginner', 'EASY'], ['standard', 'STD'], ['pro', 'PRO']].forEach(([id, l]) => {
  const b = document.createElement('button'); b.textContent = l; b.dataset.v = id;
  b.onclick = () => { store.set('vgp.assists', id); race?.setPreset(id); syncPicks(); };
  $('assistPick').appendChild(b);
});
[['soft', 'S'], ['medium', 'M'], ['hard', 'H'], ['inter', 'I'], ['wet', 'W']].forEach(([id, l]) => {
  const b = document.createElement('button'); b.textContent = l; b.dataset.v = id; b.className = 'tyre-' + l.toLowerCase();
  b.onclick = () => { tyreId = id; store.set('vgp.tyre', id); syncPicks(); };
  $('tyrePick').appendChild(b);
});
[['dry', 'DRY'], ['cloudy', 'CLOUD'], ['rain', 'RAIN'], ['changing', 'MIX']].forEach(([id, l]) => {
  const b = document.createElement('button'); b.textContent = l; b.dataset.v = id;
  b.onclick = () => { weatherId = id; store.set('vgp.weather', id); syncPicks(); };
  $('weatherPick').appendChild(b);
});
[['morning', 'AM'], ['afternoon', 'PM'], ['sunset', 'DUSK'], ['night', 'NIGHT']].forEach(([id, l]) => {
  const b = document.createElement('button'); b.textContent = l; b.dataset.v = id;
  b.onclick = () => { timeId = id; store.set('vgp.time', id); syncPicks(); };
  $('timePick').appendChild(b);
});
function syncPicks() {
  // Night racing only on the floodlit oval
  const ovalPicked = TRACKS[trackIndex].style === 'oval';
  if (!ovalPicked && timeId === 'night') timeId = 'sunset';
  $('weatherPick').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === weatherId));
  $('timePick').querySelectorAll('button').forEach((b) => {
    b.classList.toggle('on', b.dataset.v === timeId);
    b.classList.toggle('disabled', b.dataset.v === 'night' && !ovalPicked);
  });
  $('tyrePick').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === tyreId));
  [...pick.children].forEach((c, i) => c.classList.toggle('on', i === trackIndex));
  $('lapPick').querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.v === laps));
  $('diffPick').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === diffId));
  updateSetupInfo();
  if (recordsReady) syncRecords();
  const preset = store.get('vgp.assists', 'standard');
  $('assistPick').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === preset));
}
syncPicks();

$('prev').onclick = () => showTeam(garage.next(-1));
$('next').onclick = () => showTeam(garage.next(1));
$('cam').onclick = () => { $('camName').textContent = garage.cyclePreset(); };
$('driveBtn').onclick = () => { sound.unlock(); openSetup(); };
$('startBtn').onclick = () => { sound.unlock(); startRace(); };
$('setupBack').onclick = () => toGarage();

window.addEventListener('keydown', (e) => {
  if (mode === 'garage') {
    if (e.key === 'ArrowLeft') showTeam(garage.next(-1));
    if (e.key === 'ArrowRight') showTeam(garage.next(1));
    if (e.key === 'c' || e.key === 'C') $('camName').textContent = garage.cyclePreset();
    if (e.key === 'Enter') openSetup();
  } else if (mode === 'setup') {
    if (e.key === 'Enter') startRace();
    if (e.key === 'Escape') toGarage();
  } else if (mode === 'race') {
    if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') togglePause();
    if (e.key === 'r' || e.key === 'R') race.physics.recover();
    if (e.key === 'c' || e.key === 'C') showCamToast(race.cycleCamera().name);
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

// ---------------- Race ----------------
const input = new Input($('dhud'));
const fmt = (t) => {
  if (t === null || t === undefined) return '–';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
};

let bannerTimer = 0;
function banner(text, cls = '', ms = 1400) {
  const el = $('banner');
  el.className = `banner show ${cls}`;
  el.textContent = text;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { el.className = `banner ${cls}`; }, ms);
}

let resultsTimer = 0;
function ensureRace() {
  if (race) return race;
  race = new RaceScene(renderer);
  const { w, h } = viewport.size;
  race.setOrientation(viewport.orientation, w, h);
  race.on('lights', (n) => {
    const el = $('lightsMsg');
    if (n === 'go') {
      sound.goBeep();
      el.className = 'lights'; el.textContent = 'GO!';
      setTimeout(() => { if (el.textContent === 'GO!') el.textContent = ''; }, 1200);
    } else { el.className = 'lights dots'; el.textContent = '●'.repeat(n) + '○'.repeat(5 - n); if (n > 0) sound.lightBeep(); }
  });
  race.on('lap', (c) => {
    if (recorder) {
      const was = recorder.newBest; recorder.newBest = false;
      recorder.onLap(c);
      if (recorder.newBest && c.lap >= 2) banner('NEW BEST LAP', 'up', 1800);
      recorder.newBest = recorder.newBest || was;
    }
    $('lapLast').textContent = fmt(c.last);
    $('lapBest').textContent = fmt(c.best);
    if (c.lap === race.laps && !c.finished) banner('FINAL LAP', 'final', 2200);
  });
  race.on('position', (now, prev) => banner(`P${now}`, now < prev ? 'up' : 'down', 1100));
  race.on('limits', (n, pen, total) => {
    banner(pen ? '+5s PENALTY · TRACK LIMITS' : `TRACK LIMITS ${((n - 1) % 3) + 1}/3`, 'warn', 2000);
    $('penChip').textContent = total ? `+${total}s` : '';
  });
  race.on('chequered', () => banner('CHEQUERED FLAG', 'final', 2000));
  race.on('radio', (text) => { radio(text); sound.radio(); });
  race.on('yellow', (on) => $('yflag').classList.toggle('show', on));
  race.on('sfx', (kind, arg) => {
    if (kind === 'roar') sound.roar(arg);
    else if (kind === 'cheer') sound.roar(0.5);
    else if (kind === 'impact') sound.impact(arg);
    else if (kind === 'scrape') sound.scrape?.(arg);
    else if (kind === 'crack') sound.crack();
    else if (kind === 'gasp') sound.gasp();
    else if (kind === 'wheelgun') sound.wheelGun();
  });
  race.on('pitstop', (stage, run) => {
    if (stage === 'enter') { banner('PIT LANE', 'up', 1800); radio('Box confirmed. Team has the car.'); showPitBoard(run); }
    if (stage === 'lane') radio('Limiter on.');
    if (stage === 'start') { $('pitBoard').classList.add('hidden'); }
    if (stage === 'end') radio(`Stop ${run.total.toFixed(1)}s. Go, go, go!`);
  });
  race.on('finish', (c) => {
    recorder?.onFinish(c);
    clearTimeout(resultsTimer);
    resultsTimer = setTimeout(showResults, race.player.retired ? 300 : 3200);
  });
  return race;
}

function clearReplayUi() {
  if (race) { race.replay = null; race.photo = null; }
  $('dhud').classList.remove('replay', 'photo');
  $('replayBar').classList.add('hidden'); $('photoBar').classList.add('hidden');
  renderer.domElement.style.filter = '';
}
function startRace(cfg = null) {
  clearReplayUi();
  if (cfg && !(cfg.round >= 0)) cfg = null;   // called from click handlers with an event
  skipIntro();
  $('season').classList.add('hidden');
  $('title').classList.add('hidden');
  $('setup').classList.add('hidden');
  $('dhud').classList.remove('podium');
  showUpgrades(false);
  if (race) race.awarded = undefined;
  ensureRace();
  clearTimeout(resultsTimer);
  const def = cfg ? TRACKS.find((t) => t.id === cfg.track) : TRACKS[trackIndex];
  const team = cfg ? TEAMS.find((t) => t.id === cfg.teamId) || TEAMS[garage.index] : TEAMS[garage.index];
  race.awarded = undefined;
  recorder?.dispose();
  race.load(def, team, { laps: cfg?.laps ?? laps, difficulty: cfg?.difficulty ?? diffId, compound: tyreId, weather: cfg ? 'dry' : weatherId,
    time: cfg?.time ?? timeId, quality: perf.lite ? 'performance' : 'quality', lite: perf.lite });
  race.seasonRound = cfg ? cfg.round : null;
  race.nemesis = cfg ? seasonNemesis(loadSeason()) : null;
  race.seasonRecorded = false;
  perf.attach(race);
  // Optional per-track extras (bonus modules): ambient sound, event hooks
  trackDetach?.(); trackDetach = null;
  if (def.attach) { try { trackDetach = def.attach({ race, sound }) || null; } catch (e) { console.error(e); } }
  $('yflag').classList.remove('show');
  $('pitBoard').classList.add('hidden');
  $('pitBtn').className = 'hudbtn pitbtn';
  $('radio').className = 'radio';
  buildMinimap();
  $('lapLast').textContent = '–'; $('lapBest').textContent = '–'; $('penChip').textContent = '';
  $('posOf').textContent = `/${race.cars.length}`;
  mode = 'race';
  $('hud').classList.add('hidden');
  $('dhud').classList.remove('hidden');
  $('results').classList.add('hidden');
  recorder = new LapRecorder(race);
  $('assistName').textContent = race.preset.name;
  $('autoPitName').textContent = race.autoPitPuncture ? 'ON' : 'OFF';
  showCamToast(race.cameraMode.name);
  setPaused(false);
}

let radioTimer = 0;
function radio(text) {
  const el = $('radio');
  el.textContent = text;
  el.className = 'radio show';
  clearTimeout(radioTimer);
  radioTimer = setTimeout(() => { el.className = 'radio'; }, 3200);
}

// ---- pit board: choices while driving down the pit lane ----
function showPitBoard(run) {
  const ch = run.choice, cond = race.player.cond;
  const tyres = $('pbTyres');
  tyres.innerHTML = '';
  [['soft', 'S'], ['medium', 'M'], ['hard', 'H'], ['inter', 'I'], ['wet', 'W']].forEach(([id, l]) => {
    const b = document.createElement('button');
    b.className = `tyre ${l.toLowerCase()}${ch.compound === id ? ' on' : ''}`;
    b.innerHTML = `<b>${l}</b><small>${id.toUpperCase()}</small>`;
    b.onclick = () => { race.setPitChoice({ compound: id }); showPitBoard(run); };
    tyres.appendChild(b);
  });
  const tog = (el, key, possible) => {
    el.className = possible ? (ch[key] ? 'on' : '') : 'off';
    el.onclick = possible ? () => { race.setPitChoice({ [key]: !ch[key] }); showPitBoard(run); } : null;
  };
  tog($('pbFw'), 'fw', cond.frontWingDamage > 0.02);
  tog($('pbRw'), 'rw', cond.rw > 0.02);
  tog($('pbFuel'), 'fuel', true);
  $('pitBoard').classList.remove('hidden');
}
$('pitBtn').onclick = () => {
  if (!race || race.player.pit) return;
  const on = race.requestBox();
  radio(on ? 'Copy. Box this lap.' : 'Okay, stay out.');
};
$('boxChip').onclick = () => {
  if (!race || race.player.pit || !race.player.boxReq) return;
  race.requestBox(false);
  radio('Okay, stay out.');
};

function setPaused(p) {
  if (!race) return;
  race.paused = p;
  $('pauseMenu').classList.toggle('hidden', !p);
  if (p) syncSettings();
}
const togglePause = () => { if (race?.replay || race?.photo) return; if ($('results').classList.contains('hidden')) setPaused(!race.paused); };
let toastTimer = 0;
function showCamToast(name) {
  const el = $('camToast');
  el.textContent = name;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1100);
}
$('camBtn').onclick = () => showCamToast(race.cycleCamera().name);
$('pmAutoPit').onclick = () => {
  race.autoPitPuncture = !race.autoPitPuncture;
  store.set('vgp.autopit', race.autoPitPuncture ? 'on' : 'off');
  $('autoPitName').textContent = race.autoPitPuncture ? 'ON' : 'OFF';
};
$('pmAssist').onclick = () => { $('assistName').textContent = race.cycleAssist().name; syncPicks(); };
const syncSettings = () => { $('soundName').textContent = sound.enabled ? 'ON' : 'OFF'; $('gfxName').textContent = perf.label; };
syncSettings();
$('pmSound').onclick = () => { sound.unlock(); sound.setEnabled(!sound.enabled); store.set('vgp.sound', sound.enabled ? 'on' : 'off'); syncSettings(); };
$('pmGfx').onclick = () => {
  perf.cycle(); syncSettings();   // resolution and shadows change now; scenery density from the next race
};
$('pauseBtn').onclick = togglePause;
$('pmResume').onclick = () => setPaused(false);
$('pmRestart').onclick = () => startRace();
$('pmRecover').onclick = () => { race.physics.recover(); setPaused(false); };
$('pmRetire').onclick = () => { setPaused(false); race.retire(); };
$('pmTrack').onclick = () => { trackIndex = (trackIndex + 1) % TRACKS.length; store.set('vgp.track', trackIndex); syncPicks(); startRace(); };
const toGarage = () => {
  clearReplayUi();
  clearTimeout(resultsTimer);
  perf.detach();
  trackDetach?.(); trackDetach = null;
  sound.silence();
  setPaused(false);
  skipIntro();
  $('dhud').classList.remove('podium');
  $('season').classList.add('hidden');
  mode = 'garage';
  $('title').classList.add('hidden');
  $('setup').classList.add('hidden');
  $('dhud').classList.add('hidden');
  $('results').classList.add('hidden');
  $('hud').classList.remove('hidden');
};
$('pmGarage').onclick = toGarage;
$('resGarage').onclick = () => (race?.seasonRound !== null && race?.seasonRound !== undefined ? openSeason() : toGarage());
$('resAgain').onclick = () => startRace();

// ---------------- Replay ----------------
const fmtT = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function syncReplayUi() {
  const R = race.replay; if (!R) return;
  const T = race.tape;
  $('rpPlay').innerHTML = `<svg><use href="#${R.playing ? 'i-pause' : 'i-play'}"/></svg>`;
  $('rpSpeed').textContent = `${R.speed}×`;
  $('rpCam').textContent = race.cameraMode.name;
  const f = R.focus;
  $('rpFocus').textContent = profile(f.team).short.toUpperCase();
  $('rpInfo').textContent = `LAP ${Math.min(race.laps, T.lapAt(R.t))}/${race.laps} · ${fmtT(R.t)}`;
  $('rpCar').textContent = `P${f.replayPos || f.pos} ${f.team.driver.toUpperCase()}`;
  if (!scrubbing) $('rpScrub').value = Math.round((R.t / Math.max(1, T.duration)) * 1000);
}
let scrubbing = false;
function openReplay() {
  if (!race.startReplay()) return;
  clearTimeout(resultsTimer);
  $('results').classList.add('hidden');
  $('dhud').classList.remove('podium');
  $('dhud').classList.add('replay');
  $('replayBar').classList.remove('hidden');
  mode = 'race';
  perf.attach(race);            // same render level as the race (no sampling while paused)
  sound.silence();
  syncReplayUi();
}
function closeReplay() {
  closePhoto();
  race.stopReplay();
  $('dhud').classList.remove('replay');
  $('replayBar').classList.add('hidden');
  showResults();
}
$('resReplay').onclick = openReplay;
$('rpExit').onclick = closeReplay;
$('rpPlay').onclick = () => { const R = race.replay; if (R.t >= race.tape.duration - 0.05) race.replaySeek(0); R.playing = !R.playing; syncReplayUi(); };
$('rpSpeed').onclick = () => { const R = race.replay; R.speed = R.speed === 1 ? 2 : R.speed === 2 ? 0.5 : 1; syncReplayUi(); };
$('rpCam').onclick = () => { race.replayCycleCam(); syncReplayUi(); };
$('rpPrev').onclick = () => { race.replayFocus(-1); syncReplayUi(); };
$('rpNext').onclick = () => { race.replayFocus(1); syncReplayUi(); };
$('rpLap').onclick = () => {
  const T = race.tape, R = race.replay;
  const next = T.laps.find((t) => t > R.t + 0.5);
  race.replaySeek(next ?? 0); R.playing = true; syncReplayUi();
};
$('rpScrub').addEventListener('input', (e) => { scrubbing = true; race.replaySeek(e.target.value / 1000 * race.tape.duration); syncReplayUi(); });
$('rpScrub').addEventListener('change', () => { scrubbing = false; });
$('rpPhoto').onclick = () => openPhoto();

// ---------------- Photo mode ----------------
const FILTERS = [
  { id: 'normal', name: 'NORMAL', css: '' },
  { id: 'warm', name: 'WARM', css: 'sepia(.35) saturate(1.3) contrast(1.05)' },
  { id: 'bw', name: 'BLACK & WHITE', css: 'grayscale(1) contrast(1.2)' },
  { id: 'vivid', name: 'VIVID', css: 'saturate(1.6) contrast(1.12)' },
];
let photoFilter = 0, photoFrom = null;
function openPhoto() {
  photoFrom = race.replay ? 'replay' : 'pause';
  if (race.replay) race.replay.playing = false;
  race.startPhoto();
  perf.detach();                // full resolution for pictures
  $('pauseMenu').classList.add('hidden');
  $('dhud').classList.add('photo');
  $('photoBar').classList.remove('hidden', 'bare');
  setFilter(photoFilter);
}
function closePhoto() {
  if (!race?.photo) return;
  race.stopPhoto();
  setFilter(0, true);
  $('dhud').classList.remove('photo');
  $('photoBar').classList.add('hidden');
  if (photoFrom === 'replay') { perf.attach(race); syncReplayUi(); }
  else $('pauseMenu').classList.remove('hidden');
}
function setFilter(k, keep) {
  if (!keep) photoFilter = k;
  renderer.domElement.style.filter = FILTERS[k].css;
  $('phFilter').textContent = FILTERS[photoFilter].name;
}
$('pmPhoto').onclick = openPhoto;
$('phExit').onclick = closePhoto;
$('phFilter').onclick = () => setFilter((photoFilter + 1) % FILTERS.length);
$('phIn').onclick = () => { race.photo.dist = Math.max(3, race.photo.dist * 0.8); };
$('phOut').onclick = () => { race.photo.dist = Math.min(40, race.photo.dist * 1.25); };
$('phHide').onclick = () => $('photoBar').classList.add('bare');
$('phSave').onclick = () => { photoShot = true; };
{
  const pad = $('phPad'), pts = new Map();
  let pinch = 0;
  pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
  pad.addEventListener('pointermove', (e) => {
    const P = race?.photo, o = pts.get(e.pointerId); if (!P || !o) return;
    const s = viewport.scale || 1;
    if (pts.size === 1) {
      P.yaw -= (e.clientX - o.x) / s * 0.008;
      P.pitch = Math.max(-0.05, Math.min(1.35, P.pitch + (e.clientY - o.y) / s * 0.006));
    }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) P.dist = Math.max(3, Math.min(40, P.dist * pinch / d));
      pinch = d;
    }
  });
  const up = (e) => { pts.delete(e.pointerId); pinch = 0; };
  pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
  // tap the picture to bring the buttons back after HIDE
  pad.addEventListener('click', () => { if ($('photoBar').classList.contains('bare') && !pts.size) $('photoBar').classList.remove('bare'); });
  pad.addEventListener('wheel', (e) => { const P = race?.photo; if (!P) return; e.preventDefault(); P.dist = Math.max(3, Math.min(40, P.dist * (e.deltaY > 0 ? 1.1 : 0.9))); }, { passive: false });
}
// Save: copy the frame right after it is drawn (no preserveDrawingBuffer needed)
let photoShot = false;
function capturePhoto() {
  photoShot = false;
  const src = renderer.domElement;
  const cv = document.createElement('canvas'); cv.width = src.width; cv.height = src.height;
  const ctx = cv.getContext('2d');
  ctx.drawImage(src, 0, 0);
  if (photoFilter) {
    const img = ctx.getImageData(0, 0, cv.width, cv.height), d = img.data, f = FILTERS[photoFilter].id;
    for (let i = 0; i < d.length; i += 4) {
      let r = d[i], g = d[i + 1], b = d[i + 2];
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      if (f === 'bw') { r = g = b = (l - 128) * 1.2 + 128; }
      else if (f === 'warm') { r = r * 1.1 + 12; g = g * 1.02 + 4; b = b * 0.84; }
      else if (f === 'vivid') { r = l + (r - l) * 1.6; g = l + (g - l) * 1.6; b = l + (b - l) * 1.6; r = (r - 128) * 1.1 + 128; g = (g - 128) * 1.1 + 128; b = (b - 128) * 1.1 + 128; }
      d[i] = r; d[i + 1] = g; d[i + 2] = b;     // Uint8ClampedArray clamps
    }
    ctx.putImageData(img, 0, 0);
  }
  // small watermark
  ctx.font = `italic 800 ${Math.round(cv.height * 0.03)}px system-ui, sans-serif`;
  ctx.fillStyle = 'rgba(255,255,255,.8)';
  ctx.fillText('VOXEL GP', cv.width * 0.025, cv.height * 0.96);
  const name = `voxelgp-${race.def.id}-${Date.now()}.png`;
  cv.toBlob(async (blob) => {
    if (!blob) return;
    const file = new File([blob], name, { type: 'image/png' });
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Voxel GP' }); return; }
    } catch { /* share cancelled: fall back to download */ }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 'image/png');
  const fl = $('phSave'); fl.textContent = 'SAVED'; setTimeout(() => { fl.innerHTML = '<svg><use href="#i-photo"/></svg>SAVE'; }, 1200);
  window.__lastPhoto = cv;
}


function showResults() {
  const rows = race.results();
  const me = rows.find((r) => r.isPlayer);
  const leader = rows[0];
  $('resTitle').textContent = me.retired ? 'RETIRED' : me.pos === 1 ? 'VICTORY' : `FINISHED P${me.pos}`;
  $('resSub').textContent = `${race.def.name.toUpperCase()} · ${race.laps} LAPS · ${race.difficulty.name}`;
  $('resTable').innerHTML = rows.map((r) => {
    let t;
    if (r.retired) t = 'DNF';
    else if (r === leader && r.finished) t = fmt(r.time);
    else if (r.finished) t = `+${r.gap.toFixed(3)}`;
    else if (r.lapsDown) t = `+${r.lapsDown} LAP`;
    else t = 'RUNNING';
    return `<div class="rrow${r.isPlayer ? ' me' : ''}"><span class="p">${r.retired ? '–' : r.pos}</span>
      <span class="c" style="background:${hex(teamColor(r.team))}"></span>
      <span>${r.driver.toUpperCase()}</span><span class="t">${t}${r.penalty ? ` <em class="pen">+${r.penalty}s</em>` : ''}</span>
      <span class="b">${fmt(r.best)}</span><span class="pts">${r.points ? '+' + r.points : ''}</span>
      <span class="st">${r.tyres}${r.stops ? ` · ${r.stops} STOP${r.stops > 1 ? 'S' : ''}` : ''}</span></div>`;
  }).join('');
  const earned = race.awarded ?? racePoints(me.points, !me.retired && me.finished !== false, race.difficulty.id);
  const total = (+store.get('vgp.points', 0) || 0) + (race.awarded === undefined ? earned : 0);
  if (race.awarded === undefined) { store.set('vgp.points', total); race.awarded = earned; }
  $('resPoints').textContent = `+${earned} UPGRADE POINTS · ${total} TOTAL`;
  // Season round: add the points to the championship (once) and route back to the season screen
  const inSeason = race.seasonRound !== null && race.seasonRound !== undefined;
  if (inSeason && !race.seasonRecorded && (me.finished || me.retired)) {
    season = recordRound(loadSeason(), rows); race.seasonRecorded = true;
  }
  if (inSeason && season) $('resSub').textContent += ` · SEASON ROUND ${race.seasonRound + 1}/${season.rounds.length}`;
  if (race.nemesis) {
    const nr = rows.find((r) => r.team.id === race.nemesis.teamId);
    if (nr) {
      const mePos = me.retired ? 'DNF' : `P${rows.find((r) => r.isPlayer).pos}`, hisPos = nr.retired ? 'DNF' : `P${nr.pos}`;
      $('resPoints').textContent += ` · VS ${profile(nr.team).short.toUpperCase()}: ${mePos} / ${hisPos}`;
    }
  }
  $('resAgain').classList.toggle('hidden', inSeason);
  $('resGarageLabel').textContent = inSeason ? 'SEASON' : 'GARAGE';
  const rec = getRecord(race.def.id);
  if (recorder?.newBest && rec?.bestLap) $('resSub').textContent += ` · NEW BEST LAP ${fmt(rec.bestLap)}`;
  $('banner').className = 'banner';
  $('results').classList.remove('hidden');
  // Podium: top three cars and drivers behind the results
  podium.setup(rows.filter((r) => !r.retired).slice(0, 3).map((r) => r.team));
  race.paused = true;
  sound.silence();
  sound.cheer?.();
  mode = 'podium';
  perf.detach();
  $('dhud').classList.add('podium');
}

// ---- minimap ----
let mm = null;
function buildMinimap() {
  const t = race.track, cv = $('minimap');
  const size = cv.width, pad = 14;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < t.N; i++) { minX = Math.min(minX, t.X[i]); maxX = Math.max(maxX, t.X[i]); minZ = Math.min(minZ, t.Z[i]); maxZ = Math.max(maxZ, t.Z[i]); }
  const sc = (size - pad * 2) / Math.max(maxX - minX, maxZ - minZ);
  const ox = pad + ((size - pad * 2) - (maxX - minX) * sc) / 2, oz = pad + ((size - pad * 2) - (maxZ - minZ) * sc) / 2;
  const map = (x, z) => [ox + (x - minX) * sc, oz + (z - minZ) * sc];
  const bg = document.createElement('canvas'); bg.width = bg.height = size;
  const g = bg.getContext('2d');
  g.lineJoin = 'round'; g.lineCap = 'round';
  const path = (from, to, style, w) => {
    g.strokeStyle = style; g.lineWidth = w; g.beginPath();
    for (let i = from; i <= to; i += 4) { const [x, y] = map(t.X[i % t.N], t.Z[i % t.N]); if (i === from) g.moveTo(x, y); else g.lineTo(x, y); }
    g.stroke();
  };
  path(0, t.N, 'rgba(0,0,0,.45)', 9);
  path(0, t.N, 'rgba(255,255,255,.85)', 4);
  let s0 = -1;
  for (let i = 0; i <= t.N; i++) {
    const banked = Math.abs(t.BANK[i % t.N]) > 0.09;
    if (banked && s0 < 0) s0 = i;
    if ((!banked || i === t.N) && s0 >= 0) { path(s0, i, 'rgba(255,170,40,.95)', 4); s0 = -1; }
  }
  const [sx, sy] = map(t.X[0], t.Z[0]);
  g.fillStyle = '#fff'; g.fillRect(sx - 5, sy - 5, 10, 10);
  g.fillStyle = '#111'; g.fillRect(sx - 5, sy - 5, 5, 5); g.fillRect(sx, sy, 5, 5);
  mm = { bg, map, ctx: cv.getContext('2d') };
}
function drawMinimap() {
  const { bg, map, ctx } = mm;
  ctx.clearRect(0, 0, bg.width, bg.height);
  ctx.drawImage(bg, 0, 0);
  for (const c of race.cars.slice().sort((a, b) => a.isPlayer - b.isPlayer)) {
    if (c.retired) continue;
    const [x, y] = map(c.physics.x, c.physics.z);
    const r = c.isPlayer ? 7 : 4.5;
    ctx.fillStyle = '#000'; ctx.fillRect(x - r - 1.5, y - r - 1.5, r * 2 + 3, r * 2 + 3);
    ctx.fillStyle = hex(teamColor(c.team)); ctx.fillRect(x - r, y - r, r * 2, r * 2);
    if (c.isPlayer) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(x - r, y - r, r * 2, r * 2); }
  }
}

// ---- timing tower ----
function drawTower() {
  const order = race.order, me = race.player;
  const show = new Set([0, 1, 2]);
  const k = order.indexOf(me);
  for (let d = -1; d <= 1; d++) if (k + d >= 0 && k + d < order.length) show.add(k + d);
  const idx = [...show].sort((a, b) => a - b);
  let html = '', last = -1;
  for (const i of idx) {
    if (last >= 0 && i > last + 1) html += '<div class="tsep"></div>';
    const c = order[i];
    let g;
    if (i === 0) g = 'LEADER';
    else if (c.retired) g = 'OUT';
    else if (c.gap < 0) g = `+${-c.gap}L`;
    else g = `+${c.gap.toFixed(1)}`;
    const tc = c.pit ? '<em class="tc pit">PIT</em>' : `<em class="tc ${c.cond.compound.letter.toLowerCase()}">${c.cond.compound.letter}</em>`;
    html += `<div class="trow${c.isPlayer ? ' me' : ''}" data-t="${c.team.id}"><span class="p">${i + 1}</span><span class="c" style="background:${hex(teamColor(c.team))}"></span><span>${c.code}${tc}</span><span class="g">${g}</span></div>`;
    last = i;
  }
  $('tower').innerHTML = html;
}

function soundState() {
  const c = race.player, p = c.physics, cam = race.camera;
  const others = [];
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
  for (const o of race.cars) {
    if (o === c || o.retired) continue;
    const op = o.model.root.position;
    const dist = op.distanceTo(cam.position);
    if (dist > 160) continue;
    const dir = op.clone().sub(cam.position).normalize();
    const rel = new THREE.Vector3(o.physics.vx - p.vx, 0, o.physics.vz - p.vz);
    others.push({ dist, rpm: o.physics.rpm, throttle: o.physics.input.throttle || 0, closing: -rel.dot(dir), pan: dir.dot(right) });
  }
  others.sort((a, b) => a.dist - b.dist);
  const surf = p.surface;
  return {
    running: race.started || race.lights.lit > 0, paused: race.paused || !$('results').classList.contains('hidden'),
    cockpit: race.cameraMode.id === 'cockpit', limiter: !!c.pit && (c.pit.phase === 'lane' || c.pit.phase === 'out'),
    tunnel: race.tunnelDepth(),
    player: { rpm: p.rpm, throttle: p.input.throttle || (race.started ? 0 : 0.3), shifting: p.shiftT > 0, speed: Math.max(0, p.speed),
      slide: Math.max(p.drift, p.slip, p.lockup ? 0.7 : 0) * (surf <= 1 ? 1 : 0), kerb: surf === 1 && p.speed > 20, gravel: surf === 3 },
    others, engineVol: 1, crowdVol: 1,
    crowdNear: race.crowd ? race.crowd.nearness(cam.position) : 0,
    crowdExcite: race.crowd ? race.crowd.excitement(cam.position) : 0,
    rain: race.env.rain,
  };
}

const speedLines = new SpeedLines($('speedLines'));
const wearColor = (w) => (w < 0.45 ? '#f4f4f4' : w < 0.7 ? '#ffd21a' : w < 0.88 ? '#ff8a1f' : '#ff3b3b');
const WARN = (icon, red) => `<svg class="${red ? 'red' : ''}"><use href="#${icon}"/></svg>`;
function updateStatus() {
  const c = race.player, cond = c.cond;
  for (let w = 0; w < 4; w++) {
    const el = $('stT' + w);
    el.style.fill = w === cond.puncture ? '#ff3b3b' : wearColor(cond.wear[w]);
    el.style.opacity = cond.temp[w] < 70 ? 0.6 : 1;
    el.classList.toggle('warnblink', w === cond.puncture);
  }
  $('stFwL').style.fill = cond.fw[0] > 0.45 ? '#ff3b3b' : cond.fw[0] > 0.1 ? '#ffd21a' : '#fff';
  $('stFwR').style.fill = cond.fw[1] > 0.45 ? '#ff3b3b' : cond.fw[1] > 0.1 ? '#ffd21a' : '#fff';
  $('stRw').style.fill = cond.rw > 0.4 ? '#ff3b3b' : cond.rw > 0.1 ? '#ffd21a' : '#fff';
  $('stComp').textContent = cond.compound.letter;
  const fuelRatio = cond.fuel / (cond.fuelPerLap * race.laps * 1.05);
  const fb = $('stFuel');
  fb.style.width = `${Math.min(1, fuelRatio) * 100}%`;
  fb.style.background = cond.fuel < cond.fuelPerLap * race.lapsRemaining(c) * 0.95 ? '#ff3b3b' : '#1fd15a';
  const eb = $('stEng');
  const et = Math.max(0, Math.min(1, (cond.engineT - 80) / 50));
  eb.style.width = `${et * 100}%`;
  eb.style.background = cond.engineT > 122 ? '#ff3b3b' : cond.engineT > 110 ? '#ffd21a' : '#1fd15a';
  let warn = '';
  if (cond.puncture >= 0) warn += WARN('i-pit', true);
  else if (cond.maxWear > 0.75) warn += WARN('i-pit', cond.maxWear > 0.9);
  if (cond.frontWingDamage > 0.45 || cond.rw > 0.4) warn += WARN('i-wing', true);
  if (cond.engineT > 122) warn += WARN('i-temp', true);
  if (cond.fault) warn += WARN('i-warn', false);
  $('stWarn').innerHTML = warn;
  const btn = $('pitBtn');
  const advise = !c.pit && !c.boxReq && (cond.puncture >= 0 || cond.frontWingDamage > 0.45 || cond.rw > 0.4 || cond.maxWear > 0.9);
  btn.className = `hudbtn pitbtn${c.pit ? ' inpit' : c.boxReq ? ' armed' : advise ? ' advise' : ''}`;
  $('boxChip').classList.toggle('show', !!c.boxReq && !c.pit);
}

function updateRaceHud() {
  const c = race.player, p = c.physics;
  $('spd').textContent = Math.round(Math.abs(p.speed) * 3.6);
  $('gear').textContent = p.speed < -0.5 ? 'R' : p.speed < 0.5 && p.input.throttle === 0 ? 'N' : p.gear;
  $('revs').style.width = `${Math.max(0, Math.min(1, (p.rpm - 4000) / 8500)) * 100}%`;
  $('posNo').textContent = `P${c.pos}`;
  $('lapNo').textContent = c.lap === 0 ? `–/${race.laps}` : `${Math.min(c.lap, race.laps)}/${race.laps}`;
  lapTimeText.nodeValue = c.finished ? fmt(c.finishTime) : c.lap > 0 ? fmt(race.raceTime - c.lapStart) : '0:00.000';
  const dl = recorder?.delta();
  const de = $('lapDelta');
  if (dl === null || dl === undefined) de.textContent = '';
  else { de.textContent = `${dl < 0 ? '−' : '+'}${Math.abs(dl).toFixed(2)}`; de.className = `delta ${dl < 0 ? 'ahead' : 'behind'}`; }
  const bank = Math.abs(race.track.BANK[p.i]) * 180 / Math.PI;
  const chip = $('bankChip');
  chip.textContent = `BANK ${bank.toFixed(0)}°`;
  chip.style.opacity = bank > 3 ? 1 : 0;
  brakeBtn.classList.toggle('assist', !!c.assistBraking);
}
const brakeBtn = document.querySelector('[data-ctl="brake"]');

// ---------------- Loop ----------------
const clock = new THREE.Clock();
let hudTick = 0, slowTick = 0;
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  if (mode === 'intro') {
    // the intro overlay covers the screen: nothing to draw
  } else if (mode === 'title') {
    title.update(dt);
    title.render();
  } else if (mode === 'podium') {
    podium.update(dt);
    podium.render();
  } else if (mode === 'setup') {
    setupScene.update(dt);
    setupScene.render();
  } else if (mode === 'garage') {
    garage.update(dt);
    garage.render();
  } else {
    race.update(dt, input.read());
    if (!race.paused) perf.sample(dt);
    recorder?.update();
    if (sound.ready) sound.update(soundState());
    hudTick += dt; slowTick += dt;
    if (hudTick > 0.05) { hudTick = 0; updateRaceHud(); drawMinimap(); }
    if (slowTick > 0.25) { slowTick = 0; drawTower(); updateStatus(); }
    const kmh = Math.max(0, race.physics.speed) * 3.6;
    const cam = race.cameraMode.id;
    const amt = race.paused || cam === 'top' || cam === 'tv' ? 0 : Math.max(0, (kmh - 210) / 110) * 0.9;
    const { w, h } = viewport.size;
    speedLines.draw(Math.min(0.9, amt), w, h);
    race.render();
    if (photoShot) capturePhoto();
    if (race.replay && (hudTick === 0)) syncReplayUi();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Debug / test hooks
window.__garage = garage;
window.__app = {
  startRace: (track = 0, team = 0, opts = {}) => {
    trackIndex = track; garage.setTeam(team, true); showTeam(TEAMS[team]);
    if (opts.laps) laps = opts.laps;
    if (opts.difficulty) diffId = opts.difficulty;
    syncPicks(); startRace(); return race;
  },
  get race() { return race; },
  hud: () => { updateRaceHud(); drawMinimap(); drawTower(); updateStatus(); },
  results: showResults,
  sound,
};

// ---------------- Intro + title ----------------
let introDone = false;
function skipIntro() {
  if (introDone) return;
  introDone = true;
  document.querySelector('.ada-intro')?.remove();
}
function showTitle() {
  clearReplayUi();
  skipIntro();
  perf.detach();
  mode = 'title';
  title.setTeam(TEAMS[garage.index]);
  $('hud').classList.add('hidden');
  $('dhud').classList.add('hidden');
  $('results').classList.add('hidden');
  $('title').classList.remove('hidden');
  $('tSetPanel').classList.add('hidden');
  $('tPoints').textContent = (+store.get('vgp.points', 0) || 0).toLocaleString();
  const ss = loadSeason();
  $('tSeasonInfo').textContent = !ss ? 'NEW' : ss.done ? 'COMPLETE' : `ROUND ${ss.round + 1}/${ss.rounds.length}`;
  $('season').classList.add('hidden');
  const lv = upgLevels(); $('tUpgInfo').textContent = `${Object.values(lv).reduce((a, b) => a + b, 0)}/${PARTS.length * MAX_LEVEL}`;
  $('tRaceInfo').textContent = `${TRACKS[trackIndex].name || ''} · ${laps} laps`.replace(/^ · /, '');
}
function syncTitleSettings() {
  $('sSoundV').textContent = sound.enabled ? 'ON' : 'OFF';
  $('sGfxV').textContent = perf.mode.toUpperCase();
  const pid = store.get('vgp.assists', 'standard');
  $('sAssistV').textContent = (PRESETS[pid] || PRESETS.standard).name;
  $('sAutoPitV').textContent = store.get('vgp.autopit', 'off') === 'on' ? 'ON' : 'OFF';
}
$('tRace').onclick = () => { sound.unlock(); startRace(); };
$('tGarage').onclick = () => { toGarage(); showTeam(TEAMS[garage.index]); };
$('tSettings').onclick = () => { syncTitleSettings(); $('tSetPanel').classList.toggle('hidden'); };
$('sClose').onclick = () => $('tSetPanel').classList.add('hidden');
$('sSound').onclick = () => { sound.unlock(); sound.setEnabled(!sound.enabled); store.set('vgp.sound', sound.enabled ? 'on' : 'off'); syncTitleSettings(); };
$('sGfx').onclick = () => { perf.cycle(); perf.detach(); syncTitleSettings(); };
$('sAssist').onclick = () => {
  const ids = Object.keys(PRESETS), cur = store.get('vgp.assists', 'standard');
  const next = ids[(ids.indexOf(cur) + 1) % ids.length];
  store.set('vgp.assists', next); race?.setPreset(next); syncPicks(); syncTitleSettings();
};
$('sAutoPit').onclick = () => {
  const on = store.get('vgp.autopit', 'off') !== 'on';
  store.set('vgp.autopit', on ? 'on' : 'off'); if (race) race.autoPitPuncture = on; syncTitleSettings();
};
$('homeBtn').onclick = showTitle;
window.addEventListener('keydown', (e) => {
  if (mode === 'title' && e.key === 'Enter') { sound.unlock(); startRace(); }
});
if (new URLSearchParams(location.search).has('nointro')) showTitle();
else playAdaIntro({ sound: sound.enabled, onTap: () => sound.unlock(), onComplete: () => { if (mode === 'intro') showTitle(); } });
window.__app.showTitle = showTitle;
window.__app.skipIntro = skipIntro;

// ---------------- Race setup ----------------
function updateSetupInfo() {
  if (typeof setupScene === 'undefined') return;
  const def = TRACKS[trackIndex];
  const info = setupScene.build(def);
  $('suName').textContent = def.name;
  $('suSub').textContent = def.subtitle;
  const stat = (v, l) => `<div><b>${v}</b><span>${l}</span></div>`;
  $('suStats').innerHTML = stat(`${(info.length / 1000).toFixed(2)} km`, 'LAP') + stat(info.corners, 'CORNERS')
    + stat(`${info.maxBank.toFixed(0)}°`, 'MAX BANK') + stat(`${info.climb.toFixed(0)} m`, 'CLIMB');
}
function openSetup() {
  skipIntro();
  perf.detach();
  showUpgrades(false);
  mode = 'setup';
  sound.silence();
  updateSetupInfo();
  syncRecords();
  $('dhud').classList.add('hidden');
  $('dhud').classList.remove('podium');
  $('results').classList.add('hidden');
  $('hud').classList.add('hidden');
  $('title').classList.add('hidden');
  $('setup').classList.remove('hidden');
}

// ---------------- Upgrades ----------------
function renderUpgrades(flash) {
  const lv = upgLevels(), pts = upgPoints();
  $('upgPts').textContent = pts.toLocaleString();
  $('upgList').innerHTML = PARTS.map((p) => {
    const l = lv[p.id], cost = nextCost(p.id);
    const btn = cost === null ? '<button class="max" disabled>MAX</button>'
      : `<button data-buy="${p.id}" ${pts < cost ? 'disabled' : ''}>${cost} PTS</button>`;
    return `<div class="uprow${flash === p.id ? ' bought' : ''}"><svg><use href="#${p.icon}"/></svg>
      <div class="nm"><b>${p.name}</b><small>${p.desc}</small>
      <div class="pips">${Array.from({ length: MAX_LEVEL }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</div></div>${btn}</div>`;
  }).join('');
  $('upgList').querySelectorAll('[data-buy]').forEach((b) => {
    b.onclick = () => { if (buyUpgrade(b.dataset.buy)) { sound.ready && sound.wheelGun?.(); renderUpgrades(b.dataset.buy); } };
  });
}
function showUpgrades(on) {
  $('upgPanel').classList.toggle('hidden', !on);
  $('hud').classList.toggle('upg-open', on);
  garage.setLift(on);
  if (on) { renderUpgrades(); $('hint').style.opacity = 0; }
}
$('upgBtn').onclick = () => showUpgrades($('upgPanel').classList.contains('hidden'));
$('upgClose').onclick = () => showUpgrades(false);
$('tUpgrades').onclick = () => { toGarage(); showTeam(TEAMS[garage.index]); showUpgrades(true); };
window.__app.openSetup = openSetup;
window.__app.showUpgrades = showUpgrades;

// ---------------- Records + ghost ----------------
const lapTimeText = $('lapTime').firstChild;
[['on', 'ON'], ['off', 'OFF']].forEach(([id, l]) => {
  const b = document.createElement('button'); b.textContent = l; b.dataset.v = id;
  b.onclick = () => { setGhostEnabled(id === 'on'); syncPicks(); };
  $('ghostPick').appendChild(b);
});
function syncRecords() {
  const g = ghostEnabled() ? 'on' : 'off';
  $('ghostPick').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === g));
  const r = getRecord(TRACKS[trackIndex].id);
  const parts = [];
  parts.push(`BEST LAP <b>${r?.bestLap ? fmt(r.bestLap) : '–'}</b>`);
  const rt = r?.races?.[String(laps)];
  parts.push(`BEST ${laps}-LAP RACE <b>${rt ? fmt(rt) : '–'}</b>`);
  $('suRec').innerHTML = parts.map((p) => `<span>${p}</span>`).join('');
}
var recordsReady = true;
syncPicks();
window.__app.recorder = () => recorder;

// ---------------- Season ----------------
let season = loadSeason();
const seDraft = { laps: 3, difficulty: 'medium', bonus: false };
const trackName = (id) => TRACKS.find((t) => t.id === id)?.name || id;
function segButtons(el, items, get, set) {
  el.querySelectorAll('button').forEach((b) => b.remove());
  for (const [v, l] of items) {
    const b = document.createElement('button'); b.textContent = l; b.dataset.v = v;
    b.classList.toggle('on', get() === v);
    b.onclick = () => { set(v); renderSeason(); };
    el.appendChild(b);
  }
}
let abandonArmed = false;
function renderSeason() {
  season = loadSeason();
  const s = season;
  const fresh = !s;
  $('seNew').classList.toggle('hidden', !fresh || false);
  $('seCal').classList.toggle('hidden', fresh);
  $('seAbandon').classList.toggle('hidden', fresh);
  $('seAbandon').classList.toggle('warn', abandonArmed);
  $('seAbandon').firstChild.nodeValue = abandonArmed ? 'Tap again to abandon' : 'Abandon season';
  const best = bestSeason();
  if (fresh) {
    $('seName').textContent = 'NEW SEASON';
    $('seSub').textContent = best ? `BEST SEASON: P${best.pos} · ${best.points} PTS` : `${TRACKS.filter((t) => ['kestrel', 'harbour', 'pinecrest', 'halo'].includes(t.id)).length + (seDraft.bonus && TRACKS.some((t) => t.id === 'village') ? 1 : 0)} ROUNDS · REAL POINTS`;
    segButtons($('seLaps'), [[3, '3'], [5, '5'], [7, '7']], () => seDraft.laps, (v) => { seDraft.laps = v; });
    segButtons($('seDiff'), [['easy', 'EASY'], ['medium', 'MED'], ['hard', 'HARD']], () => seDraft.difficulty, (v) => { seDraft.difficulty = v; });
    const hasBonus = TRACKS.some((t) => t.id === 'village');
    $('seBonus').classList.toggle('hidden', !hasBonus);
    segButtons($('seBonus'), [[false, 'NO'], [true, 'VILLAGE']], () => seDraft.bonus, (v) => { seDraft.bonus = v; });
    $('seGo').firstChild.textContent = 'START';
    $('seTable').innerHTML = '';
    $('seTable').classList.add('hidden');
    return;
  }
  $('seTable').classList.remove('hidden');
  const team = TEAMS.find((t) => t.id === s.teamId);
  $('seName').textContent = s.done ? 'SEASON COMPLETE' : `ROUND ${s.round + 1} OF ${s.rounds.length}`;
  $('seSub').textContent = `${team?.name || ''} · ${s.laps} LAPS · ${s.difficulty.toUpperCase()} RIVALS`;
  $('seCal').classList.toggle('hidden', !!s.done);
  if (s.done) {
    const tbl = standings(s), champ = TEAMS.find((t) => t.id === tbl[0].teamId);
    const myPos = tbl.findIndex((x) => x.teamId === s.teamId) + 1;
    $('seSub').textContent = myPos === 1 ? `YOU ARE THE CHAMPION · ${tbl[0].pts} PTS` : `CHAMPION ${champ.driver.toUpperCase()} · YOU FINISHED P${myPos}`;
  }
  $('seCal').innerHTML = s.rounds.map((r, k) => {
    const res = s.results[k];
    const state = res ? 'done' : k === s.round ? 'next' : '';
    const info = res ? (res.player ? `P${res.player}` : 'DNF') : k === s.round ? 'NEXT' : '';
    return `<div class="secal ${state}"><b>R${k + 1}</b><span>${trackName(r.track)}${r.bonus ? ' · BONUS' : ''}${r.time === 'night' ? ' · NIGHT' : ''}</span><small>${info}</small></div>`;
  }).join('');
  const table = standings(s), prev = previousStandings(s);
  const nemId = !s.done && seasonNemesis(s)?.teamId;
  $('seTable').innerHTML = `<div class="sethead">DRIVERS' STANDINGS</div>` + table.map((x, k) => {
    const t = TEAMS.find((tt) => tt.id === x.teamId);
    const was = prev ? prev.indexOf(x.teamId) : k;
    const mv = was > k ? '<span class="mv up">▲</span>' : was < k ? '<span class="mv down">▼</span>' : '<span class="mv"></span>';
    return `<div class="setr${x.teamId === s.teamId ? ' me' : ''}"><span class="p">${k + 1}</span><span class="c" style="background:${hex(t.primary)}"></span>
      <span>${t.driver.toUpperCase()}${x.teamId === s.teamId ? '' : `<span class="sty">${profile(t).styleInfo.name}${nemId === x.teamId ? ' · NEMESIS' : ''}</span>`}</span>${mv}<span class="pts">${x.pts}</span></div>`;
  }).join('');
  $('seGo').firstChild.textContent = s.done ? 'NEW' : 'RACE';
}
function openSeason() {
  clearReplayUi();
  skipIntro();
  perf.detach();
  showUpgrades(false);
  clearTimeout(resultsTimer);
  sound.silence();
  abandonArmed = false;
  season = loadSeason();
  $('dhud').classList.add('hidden'); $('dhud').classList.remove('podium');
  $('results').classList.add('hidden'); $('hud').classList.add('hidden');
  $('title').classList.add('hidden'); $('setup').classList.add('hidden');
  $('season').classList.remove('hidden');
  if (season?.done) {
    // Season finale: the championship top three on the podium
    const top = standings(season).slice(0, 3).map((x) => TEAMS.find((t) => t.id === x.teamId));
    podium.setup(top);
    mode = 'podium';
  } else {
    const r = season ? season.rounds[season.round] : { track: 'kestrel' };
    setupScene.build(TRACKS.find((t) => t.id === r.track) || TRACKS[0]);
    mode = 'setup';
  }
  renderSeason();
}
$('seGo').onclick = () => {
  sound.unlock();
  const s = loadSeason();
  if (!s || s.done) {
    if (s?.done) clearSeason();
    season = newSeason({ laps: seDraft.laps, difficulty: seDraft.difficulty, teamId: TEAMS[garage.index].id, teams: TEAMS,
      withBonus: seDraft.bonus, availableTracks: TRACKS.map((t) => t.id) });
    openSeason();
    return;
  }
  const r = s.rounds[s.round];
  startRace({ round: s.round, track: r.track, time: r.time, laps: s.laps, difficulty: s.difficulty, teamId: s.teamId });
};
$('seAbandon').onclick = () => {
  if (!abandonArmed) { abandonArmed = true; renderSeason(); return; }
  abandonArmed = false; clearSeason(); openSeason();
};
$('seGarage').onclick = () => { $('season').classList.add('hidden'); toGarage(); };
$('seasonBack').onclick = () => { $('season').classList.add('hidden'); showTitle(); };
$('tSeason').onclick = () => openSeason();
window.__app.openSeason = openSeason;
window.__app.season = () => loadSeason();

// Tap a timing-tower row: short rival profile card
let rivalCardTimer = 0;
$('tower').addEventListener('click', (ev) => {
  const row = ev.target.closest('.trow'); if (!row) return;
  const team = TEAMS.find((t) => t.id === row.dataset.t); if (!team) return;
  const pf = profile(team), el = $('rivalCard');
  const isMe = team.id === race.player?.team.id;
  const nem = race.nemesis && race.nemesis.teamId === team.id;
  el.style.setProperty('--rc', hex(teamColor(team)));
  el.innerHTML = `<b>${team.driver}</b><small>#${team.number} · ${team.name.toUpperCase()}</small>` +
    (isMe ? '<p>That is you.</p>' : `<em>${pf.styleInfo.name}</em>${nem ? '<em class="nem">NEMESIS</em>' : ''}<p>${pf.bio} ${pf.styleInfo.note}</p>`);
  el.classList.add('show');
  clearTimeout(rivalCardTimer);
  rivalCardTimer = setTimeout(() => el.classList.remove('show'), 3500);
});

// Season nemesis: the rival closest to the player on points (from round 2)
function seasonNemesis(s) {
  if (!s || !s.results.length) return null;
  const mine = s.points[s.teamId] || 0;
  let best = null;
  for (const [id, pts] of Object.entries(s.points)) {
    if (id === s.teamId) continue;
    const d = Math.abs(pts - mine) - (pts > mine ? 0.5 : 0);   // ties: prefer the one ahead
    if (!best || d < best.d) best = { teamId: id, d, gap: mine - pts };
  }
  return best && { teamId: best.teamId, gap: best.gap };
}

window.__app.openReplay = openReplay;
window.__app.closeReplay = closeReplay;
window.__app.openPhoto = openPhoto;
window.__app.closePhoto = closePhoto;
