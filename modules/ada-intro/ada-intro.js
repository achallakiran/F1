// ADA Studios intro: reusable across games. No dependencies.
//
//   import { playAdaIntro } from './modules/ada-intro/ada-intro.js';
//   await playAdaIntro({ onTap: () => mySound.unlock() });
//
// 1. Black screen, green pixel text types "> ADA STUDIOS / PRESENTS" with a
//    blinking cursor and a pulsing "[ TAP TO CONTINUE ]".
// 2. On tap or key press: the Alien Dimension Arcade badge with blue
//    lightning arcs, a settling shake and electric zap / thunder (~3.6 s).
// 3. The overlay removes itself; onComplete runs and the promise resolves.
// Reduced motion: no typing, a still badge for 1.8 s.
//
// Options (all optional):
//   host        element to cover (default document.body; the overlay is position:fixed)
//   sound       true to play the zap/thunder (default true)
//   line1/line2 text lines (default '> ADA STUDIOS' / '  PRESENTS')
//   prompt      tap prompt text
//   waitForTap  false to skip the tap and play the badge straight away (no audio
//               on mobile then, browsers need a tap first)
//   onTap       called inside the tap gesture: unlock your own game audio here
//   onComplete  called when the intro has finished
//   skippable   a second tap during the badge ends it early (default true)
// Assets (ada-badge.jpg, ada-pixel.ttf) load next to this file, so the
// folder can be copied into any game or loaded from another site.

const BASE = new URL('./', import.meta.url);
let styleAdded = false;

function addStyle() {
  if (styleAdded) return;
  styleAdded = true;
  const s = document.createElement('style');
  s.textContent = `
@font-face{font-family:AdaPx;src:url(${new URL('ada-pixel.ttf', BASE)}) format('truetype');font-display:block}
.ada-intro{position:fixed;inset:0;z-index:2147483000;background:#030604;display:grid;place-items:center;
  user-select:none;-webkit-user-select:none;touch-action:manipulation;cursor:pointer;-webkit-tap-highlight-color:transparent}
.ada-intro .ada-credit{font-family:AdaPx,ui-monospace,Menlo,monospace;text-align:left;white-space:pre;
  font-size:clamp(20px,5.2vmin,40px);line-height:1.6;color:#d8f5d0;text-shadow:0 0 8px rgba(120,255,140,.35)}
.ada-intro .ada-l2{color:#7fa892}
.ada-intro .ada-cur{display:inline-block;width:.6em;height:1em;vertical-align:-.12em;background:#8cff9c;animation:ada-cur 1s steps(1) infinite}
.ada-intro .ada-prompt{position:absolute;left:0;right:0;text-align:center;bottom:max(34px,calc(env(safe-area-inset-bottom) + 22px));
  font-family:AdaPx,ui-monospace,monospace;font-size:13px;letter-spacing:.2em;color:#9fd8aa;animation:ada-prompt 1.6s ease-in-out 1.8s infinite both}
.ada-intro canvas,.ada-intro img{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.ada-intro img{inset:auto;left:50%;top:50%;width:72vmin;height:auto;border-radius:50%;transform:translate(-50%,-50%)}
@keyframes ada-cur{0%,49%{opacity:1}50%,100%{opacity:0}}
@keyframes ada-prompt{0%,100%{opacity:.25}50%{opacity:.9}}
@media(prefers-reduced-motion:reduce){.ada-intro .ada-cur,.ada-intro .ada-prompt{animation:none}}`;
  document.head.appendChild(s);
}

function lightning(x, y, endX, endY) {
  const dx = endX - x, dy = endY - y, points = [[x, y]];
  for (let i = 1; i < 9; i++) {
    const t = i / 9, o = (Math.random() - 0.5) * 0.28;
    points.push([x + dx * t - dy * o, y + dy * t + dx * o]);
  }
  points.push([endX, endY]);
  return { points, life: 0.09 + Math.random() * 0.07, width: 1 + Math.random() * 1.8 };
}

function studioAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 1.25), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const env = (at, attack, dur, peak) => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, at);
      g.gain.exponentialRampToValueAtTime(peak, at + attack);
      g.gain.exponentialRampToValueAtTime(0.001, at + dur);
      g.connect(ctx.destination);
      return g;
    };
    const burst = (at, dur, from, to, peak, attack = 0.006) => {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter();
      src.buffer = noise; f.type = 'bandpass'; f.Q.value = 0.85;
      f.frequency.setValueAtTime(from, at); f.frequency.exponentialRampToValueAtTime(to, at + dur);
      src.connect(f).connect(env(at, attack, dur, peak));
      src.start(at, 0, dur);
    };
    const sweep = (at, dur, from, to, peak, type) => {
      const o = ctx.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + dur);
      o.connect(env(at, 0.018, dur, peak)); o.start(at); o.stop(at + dur);
    };
    return {
      zap(power, thunder) {
        if (ctx.state !== 'running') return;
        const now = ctx.currentTime;
        for (let i = 0; i < 3; i++) burst(now + i * 0.034, 0.055, 4100 - i * 470, 1520, 0.22 * power);
        sweep(now, 0.17, 160, 72, 0.045 * power, 'sawtooth');
        if (thunder) {
          burst(now, 0.12, 4100, 1750, 0.30);
          burst(now + 0.045, 0.96, 780, 100, 0.46, 0.06);
          sweep(now + 0.025, 0.77, 105, 32, 0.23, 'sine');
        }
      },
      close() { ctx.close().catch(() => {}); },
    };
  } catch { return null; }
}

function playBadge(root, soundOn, skippable) {
  return new Promise((resolve) => {
    const sound = soundOn ? studioAudio() : null;
    const badge = new Image();
    badge.alt = 'ADA Studios logo';
    badge.src = new URL('ada-badge.jpg', BASE).href;
    badge.decode().then(start, () => { sound?.close(); resolve(); });

    function start() {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const display = reduced || !ctx ? badge : canvas;
      if (display === canvas) { canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', badge.alt); }
      root.appendChild(display);
      const duration = reduced || !ctx ? 1.8 : 3.6;
      const arcs = [];
      let age = 0, prev = performance.now(), nextArc = 0, nextZap = 0.08, closing = false, ended = false;
      const finish = () => { if (ended) return; ended = true; sound?.close(); resolve(); };
      if (skippable) setTimeout(() => root.addEventListener('pointerdown', finish, { once: true }), 400);

      function frame(now) {
        if (ended) return;
        const dt = Math.min(0.05, Math.max(0, (now - prev) / 1000));
        prev = now;
        if (document.hidden) { requestAnimationFrame(frame); return; }
        age += dt;
        if (age >= duration) { finish(); return; }
        if (age >= nextZap) {
          const surge = age < 0.8 || age > duration - 0.65;
          sound?.zap(surge ? 1 : 0.46, nextZap === 0.08);
          nextZap = age + (reduced ? duration : surge ? 0.28 : 0.70);
        }
        if (!closing && age >= 2.52) { closing = true; sound?.zap(0.9, true); }
        if (display === canvas) {
          const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
          if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
            canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
          const x = w / 2, y = h / 2, r = Math.min(w, h) * 0.36;
          const power = Math.min(1, age / 0.8, (duration - age) / 0.62);
          const shake = (1 - power) * Math.min(13, r * 0.08);
          const bx = x + Math.sin(age * 83) * shake, by = y + Math.cos(age * 97) * shake * 0.55;
          ctx.save(); ctx.globalAlpha = power;
          ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.clip();
          ctx.drawImage(badge, bx - r, by - r, r * 2, r * 2);
          ctx.restore();
          if (age >= nextArc) {
            nextArc = age + (power === 1 ? 0.24 : 0.085);
            const a = Math.random() * Math.PI * 2, e = a + (Math.random() - 0.5) * 1.65;
            const reach = r * (power === 1 ? 1.14 : 1.42);
            arcs.push(lightning(bx + Math.cos(a) * r, by + Math.sin(a) * r, bx + Math.cos(e) * reach, by + Math.sin(e) * reach));
          }
          ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round';
          for (let i = arcs.length - 1; i >= 0; i--) {
            const arc = arcs[i];
            arc.life -= dt;
            if (arc.life <= 0) { arcs.splice(i, 1); continue; }
            ctx.globalAlpha = Math.min(0.85, arc.life * 7);
            ctx.beginPath(); ctx.moveTo(...arc.points[0]);
            for (const p of arc.points.slice(1)) ctx.lineTo(...p);
            ctx.strokeStyle = '#294c84'; ctx.lineWidth = arc.width * 3; ctx.stroke();
            ctx.strokeStyle = '#c7e6ff'; ctx.lineWidth = arc.width; ctx.stroke();
          }
          ctx.restore();
        }
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }
  });
}

export function playAdaIntro(opts = {}) {
  const {
    host = document.body, sound = true, line1 = '> ADA STUDIOS', line2 = '  PRESENTS',
    prompt = '[ TAP TO CONTINUE ]', waitForTap = true, onTap, onComplete, skippable = true,
  } = opts;
  addStyle();
  const root = document.createElement('div');
  root.className = 'ada-intro';
  root.setAttribute('role', 'button');
  root.setAttribute('aria-label', 'ADA Studios presents. Tap to continue');
  root.tabIndex = 0;
  const credit = document.createElement('span');
  credit.className = 'ada-credit';
  credit.setAttribute('aria-hidden', 'true');
  const l1 = document.createElement('span'), cur = document.createElement('span'), l2 = document.createElement('span');
  cur.className = 'ada-cur'; l2.className = 'ada-l2';
  credit.append(l1, cur, '\n', l2);
  const tip = document.createElement('span');
  tip.className = 'ada-prompt'; tip.textContent = prompt; tip.setAttribute('aria-hidden', 'true');
  root.append(credit);
  if (waitForTap) root.append(tip);
  host.appendChild(root);
  root.focus?.({ preventScroll: true });

  // Typing effect
  let count = 0, timer = 0;
  const total = line1.length + 3 + line2.length;
  const type = () => {
    count++;
    l1.textContent = line1.slice(0, count);
    if (count > line1.length + 3) { l2.textContent = line2.slice(0, count - line1.length - 3); l2.after(cur); }
    if (count >= total) clearInterval(timer);
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { count = total - 1; type(); }
  else timer = setInterval(type, 85);

  return new Promise((resolve) => {
    const go = async (gesture) => {
      clearInterval(timer);
      credit.remove(); tip.remove();
      if (gesture) { try { onTap?.(); } catch (e) { console.error(e); } }
      await playBadge(root, sound && gesture, skippable);
      root.remove();
      try { onComplete?.(); } catch (e) { console.error(e); }
      resolve();
    };
    if (!waitForTap) { setTimeout(() => go(false), 1800); return; }
    let done = false;
    const tap = (e) => {
      if (done) return;
      if (e.type === 'keydown' && ['Shift', 'Control', 'Alt', 'Meta', 'Tab'].includes(e.key)) return;
      done = true;
      e.preventDefault?.();
      root.removeEventListener('click', tap);
      window.removeEventListener('keydown', tap);
      go(true);
    };
    // 'click' (not pointerdown): a touch pointerdown is not a user activation on
    // phones, so audio started from it stays silent. Click and key presses are.
    root.addEventListener('click', tap);
    window.addEventListener('keydown', tap);
  });
}

// Plain <script> use: window.AdaIntro.play({...})
if (typeof window !== 'undefined') window.AdaIntro = { play: playAdaIntro };
