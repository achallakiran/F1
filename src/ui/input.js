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

  read() {
    if (!this.enabled) return { throttle: 0, brake: 0, steer: 0 };
    const on = (k) => this.keys.has(k) || this.touch[k] > 0;
    return {
      throttle: on('throttle') ? 1 : 0,
      brake: on('brake') ? 1 : 0,
      steer: (on('right') ? 1 : 0) - (on('left') ? 1 : 0),
    };
  }
}
