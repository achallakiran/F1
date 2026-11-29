// Fixed logical resolution per orientation, letterboxed to the screen.
// The whole game (canvas + HUD) lives in #stage, sized in logical pixels and
// scaled with a CSS transform, so layout never reflows and nothing zooms.
export const LOGICAL = {
  landscape: { w: 1280, h: 720 },
  portrait: { w: 720, h: 1280 },
};

export class Viewport {
  constructor(stage, renderer, onChange) {
    this.stage = stage;
    this.renderer = renderer;
    this.onChange = onChange;
    this.orientation = null;
    this.scale = 1;
    this.resize = this.resize.bind(this);
    window.addEventListener('resize', this.resize);
    window.addEventListener('orientationchange', () => setTimeout(this.resize, 150));
    blockZoom();
    this.resize();
  }

  get size() { return LOGICAL[this.orientation]; }

  // Fraction of the native pixel ratio to render at (graphics governor)
  setRenderScale(k) {
    if (Math.abs((this.renderScale || 1) - k) < 0.01) return;
    this.renderScale = k;
    this.resize();
  }

  resize() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const orientation = vw >= vh ? 'landscape' : 'portrait';
    const { w, h } = LOGICAL[orientation];
    const scale = Math.min(vw / w, vh / h);
    this.scale = scale;
    const st = this.stage.style;
    st.width = `${w}px`;
    st.height = `${h}px`;
    st.transform = `translate(-50%, -50%) scale(${scale})`;
    document.body.classList.toggle('portrait', orientation === 'portrait');
    document.body.classList.toggle('landscape', orientation === 'landscape');

    // Render at the on-screen pixel size (capped) for crisp voxels.
    const pr = Math.min(2, (window.devicePixelRatio || 1) * scale) * (this.renderScale || 1);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);

    const changed = orientation !== this.orientation;
    this.orientation = orientation;
    this.onChange?.(this, changed);
  }
}

function blockZoom() {
  const stop = (e) => e.preventDefault();
  document.addEventListener('gesturestart', stop, { passive: false });
  document.addEventListener('gesturechange', stop, { passive: false });
  document.addEventListener('dblclick', stop, { passive: false });
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  window.addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && ['+', '-', '=', '0'].includes(e.key)) e.preventDefault();
  });
}
