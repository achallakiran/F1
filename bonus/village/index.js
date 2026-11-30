// Bonus stage: Sonpur Village Run. Everything for this track lives in this
// folder; the core only offers generic hooks (scenery, boundary, garage look,
// surface colours, crowd palette, attach). To remove the stage, delete this
// folder and its import line in src/main.js.
import { registerTrack } from '../../src/tracks/defs.js';
import { villageDef } from './def.js';
import { buildVillageScenery, buildVillageFence, buildMechanicShed } from './scenery.js';
import { attachVillageSound } from './sound.js';
import { attachVillageLife } from './life.js';

registerTrack({
  ...villageDef,
  // Earth-coloured road (same grip as tarmac), terracotta-and-white kerbs,
  // a low earth bund where the picket fence stands
  look: {
    road: [0xa8743f, 0xb07b44, 0xa36f3c],
    kerb: [0xc2502e, 0xf4efe4],
    edgeLine: 0xc9925a,
    edgeDark: 0x8a5a30,
    runoff: (type, chk) => (type === 3 ? (chk ? 0xd2a46a : 0xc99c62)       // gravel → dust
      : type === 4 ? (chk ? 0xb08454 : 0xa87c4c)                             // tarmac run-off → packed earth
      : (chk ? 0x86a24c : 0x7f9b47)),                                        // grass
    barrier: [0x9c6a3c, 0xa8744a],
    barrierH: 0.15,
    stand: { rows: 5, frame: 0x8a5a32, post: 0x6b4426, seat: [0xb07a44, 0xa06a38], roof: false },
    // Hand-painted braking boards: limewash with a terracotta border, blue
    // numbers and the Devanagari numerals underneath
    boards: {
      plain: 0xe9dcc4, post: 0x6b4426,
      paint(x, n, w, h) {
        x.fillStyle = '#efe4cc'; x.fillRect(0, 0, w, h);
        x.fillStyle = '#c0623a'; x.fillRect(0, 0, w, 6); x.fillRect(0, h - 6, w, 6); x.fillRect(0, 0, 6, h); x.fillRect(w - 6, 0, 6, h);
        // brush texture: a few uneven strokes
        x.globalAlpha = 0.12; x.fillStyle = '#8a5a30';
        for (let k = 0; k < 9; k++) x.fillRect(8 + (k * 37) % (w - 30), 8 + (k * 13) % (h - 20), 18 + (k * 7) % 20, 2);
        x.globalAlpha = 1;
        x.fillStyle = '#1f4fa0'; x.textAlign = 'center';
        x.font = 'italic 900 30px Georgia, serif';
        x.fillText(String(n), w / 2 + 2, 33);
        x.fillStyle = '#b5302a'; x.font = '700 18px "Noto Sans Devanagari", "Mangal", sans-serif';
        x.fillText({ 100: '१००', 200: '२००', 300: '३००' }[n], w / 2, 54);
      },
    },
    crowd: {
      shirts: [0xe0313b, 0xf2a516, 0x1f8a4c, 0xf4efe4, 0xd4357a, 0x2a6fd6, 0xff7a12, 0xf7e04a, 0x7b2d8e, 0xffffff],
      skin: [0xc68e5e, 0xb07a4c, 0x9a6640, 0x8a5a38],
    },
  },
  buildScenery: buildVillageScenery,
  buildBoundary: buildVillageFence,
  buildGarage: buildMechanicShed,
  attach: (args) => {
    const stopSound = attachVillageSound(args), stopLife = attachVillageLife(args);
    return () => { stopSound(); stopLife(); };
  },
});
