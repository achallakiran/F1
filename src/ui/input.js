// Keyboard + on-screen touch buttons -> { throttle, brake, steer }.
// Buttons are plain elements with data-ctl="left|right|throttle|brake";
// each pointer is tracked separately so two thumbs work at once.
export class Input {
  constructor(root) {
    this.keys = new Set();
    this.touch = { left: 0, right: 0, throttle: 0, brake: 0 };
    this.enabled = true;
    const map = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
      ArrowUp: 'throttle', KeyW: 'throttle', ArrowDown: 'brake', KeyS: 'brake', Space: 'brake' };
    window.addEventListener('keydown', (e) => { if (map[e.code]) { this.keys.add(map[e.code]); e.preventDefault(); } });
    window.addEventListener('keyup', (e) => { if (map[e.code]) this.keys.delete(map[e.code]); });
    window.addEventListener('blur', () => { this.keys.clear(); for (const k in this.touch) this.touch[k] = 0; });

    for (const el of root.querySelectorAll('[data-ctl]')) {
      const ctl = el.dataset.ctl;
      const pointers = new Set();
      const sync = () => { this.touch[ctl] = pointers.size ? 1 : 0; el.classList.toggle('on', pointers.size > 0); };
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); pointers.add(e.pointerId); el.setPointerCapture?.(e.pointerId); sync(); });
      const up = (e) => { pointers.delete(e.pointerId); sync(); };
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('lostpointercapture', up);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  // Steering builds up while a button is held (~0.3 s to full lock), so a
  // quick tap is a small correction; release returns to centre quickly.
  read() {
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0, (now - (this.lastT || now)) / 1000));
    this.lastT = now;
    if (!this.enabled) { this.steer = 0; return { throttle: 0, brake: 0, steer: 0 }; }
    const on = (k) => this.keys.has(k) || this.touch[k] > 0;
    const want = (on('right') ? 1 : 0) - (on('left') ? 1 : 0);
    let s = this.steer || 0;
    if (want === 0) s -= Math.sign(s) * Math.min(Math.abs(s), dt * 7);
    else {
      if (Math.sign(s) !== want) s = 0.18 * want;                 // instant small bite on a new press
      s += want * dt / 0.3;
      s = Math.max(-1, Math.min(1, s));
    }
    this.steer = s;
    return { throttle: on('throttle') ? 1 : 0, brake: on('brake') ? 1 : 0, steer: s };
  }
}
