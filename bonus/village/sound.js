// Village ambience, generated with Web Audio like the rest of the game:
// birds chirping now and then, temple bells near the temple pond, and a
// dhol rhythm when the player finishes. Attached per race; detach stops it.
export function attachVillageSound({ race, sound }) {
  let active = true;
  const ctx = () => (sound.ctx && sound.enabled && sound.ctx.state === 'running' ? sound.ctx : null);
  const out = () => sound.master;

  const tone = (c, t, f0, f1, dur, vol, type = 'sine') => {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out()); o.start(t); o.stop(t + dur + 0.05);
  };
  const bird = () => {
    const c = ctx(); if (!c || race.paused) return;
    const t = c.currentTime, n = 2 + Math.floor(Math.random() * 3), base = 2600 + Math.random() * 1800;
    for (let k = 0; k < n; k++) tone(c, t + k * 0.11, base, base * 1.35, 0.08, 0.025);
  };
  const bell = () => {
    const c = ctx(); if (!c || race.paused) return;
    const t = c.currentTime;
    for (const [f, v] of [[880, 0.05], [1320, 0.03], [2210, 0.015]]) tone(c, t, f, f * 0.995, 2.2, v);
  };
  const dhol = () => {
    const c = ctx(); if (!c) return;
    const t = c.currentTime;
    const beats = [0, 0.25, 0.375, 0.5, 0.75, 1.0, 1.25, 1.375, 1.5, 1.75, 2.0, 2.125, 2.25, 2.5];
    beats.forEach((b, k) => {
      tone(c, t + b, k % 3 === 0 ? 95 : 160, 60, 0.22, k % 3 === 0 ? 0.35 : 0.18);
      if (k % 2) tone(c, t + b + 0.06, 420, 300, 0.07, 0.06, 'triangle');
    });
  };

  const temple = race.def.templeAt || 1090;
  let birdT = 1.5, bellT = 0;
  const tick = setInterval(() => {
    if (!active || !race.started) return;
    birdT -= 0.25;
    if (birdT <= 0) { bird(); birdT = 2 + Math.random() * 4; }
    const m = race.player.physics.i * race.track.spacing;
    bellT -= 0.25;
    if (Math.abs(m - temple) < 120 && bellT <= 0) { bell(); bellT = 2.5; }
  }, 250);
  race.on('finish', () => { if (active) dhol(); });

  return () => { active = false; clearInterval(tick); };
}
