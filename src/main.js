import * as THREE from 'three';
import { Viewport } from './core/viewport.js';
import { GarageScene } from './scenes/garage.js';
import { TEAMS } from './cars/teams.js';

const stage = document.getElementById('stage');
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const garage = new GarageScene(renderer, TEAMS);

const viewport = new Viewport(stage, renderer, (vp) => {
  const { w, h } = vp.size;
  garage.setOrientation(vp.orientation, w, h);
});

// ---- HUD ----
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const $ = (id) => document.getElementById(id);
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

$('prev').onclick = () => showTeam(garage.next(-1));
$('next').onclick = () => showTeam(garage.next(1));
$('cam').onclick = () => { $('camName').textContent = garage.cyclePreset(); };
window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') showTeam(garage.next(-1));
  if (e.key === 'ArrowRight') showTeam(garage.next(1));
  if (e.key === 'c' || e.key === 'C') $('camName').textContent = garage.cyclePreset();
});

// Drag to orbit (pointer events cover mouse + touch)
let dragging = null;
canvas.addEventListener('pointerdown', (e) => { dragging = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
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

// ---- Loop ----
const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  garage.update(dt);
  garage.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__garage = garage; // debug hook
