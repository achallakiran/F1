// Original circuits. Points: [x, z, elevation, halfWidth?, bankDeg?]
// x = east, z = south, metres before `scale`. The first point is the start line
// and the list runs in driving order. Bank is a magnitude; its direction is
// worked out from the corner, so the outside of the corner is always higher.

export const TRACKS = [
  {
    id: 'kestrel',
    name: 'Kestrel Bay Circuit',
    subtitle: 'Seaside dunes · road course',
    style: 'road',
    scale: 1.7,
    halfWidth: 6.5,
    theme: {
      sky: [0x5aa0e6, 0xcfe6ff], fog: 0xbfd8ee,
      ground: [0x6aa84a, 0x63a044], slope: 0x5b973f, hills: [0xe3cf96, 0xd9c286, 0x8fb35a],
      sea: true,
    },
    points: [
      [0, 220, 0],
      [0, -100, 0],
      [0, -330, 1],
      [20, -430, 1],
      [85, -475, 1],
      [148, -440, 1],
      [160, -350, 2],
      [228, -292, 2],
      [240, -205, 3],
      [318, -152, 4],
      [376, -64, 6],
      [380, 58, 1],
      [342, 140, 2, 6.5, 18],
      [296, 228, 2, 7, 18],
      [220, 282, 1, 7, 18],
      [148, 318, 1, 6.5, 4],
      [72, 384, 1, 6.5, 15],
      [16, 362, 0, 6.5, 15],
      [0, 300, 0],
    ],
    pit: { from: 40, to: 186, side: 1, entry: -125, exit: 290 },
    stands: [
      { at: 120, side: -1, len: 120 },
      { at: 690, side: -1, len: 60 },
      { at: 2300, side: -1, len: 90 },
      { at: 2950, side: 1, len: 70 },
    ],
  },
  {
    id: 'halo',
    name: 'Halo Speedbowl',
    subtitle: 'Banked tri-oval',
    style: 'oval',
    scale: 1.0,
    halfWidth: 8,
    theme: {
      sky: [0x3f7fd0, 0xf6d9b0], fog: 0xe9d6bd,
      ground: [0x5f9e45, 0x58963f], slope: 0x548f3b, hills: [0x9aa67a, 0x8a9a6a, 0x6f8c4f],
      sea: false,
    },
    points: [
      [205, 160, 0],
      [232, 0, 0, 8, 5],
      [205, -160, 0],
      [182, -300, 0, 8, 26],
      [132, -442, 0, 8, 28],
      [0, -512, 0, 8, 28],
      [-132, -442, 0, 8, 28],
      [-182, -300, 0, 8, 20],
      [-185, 0, 0],
      [-182, 300, 0, 8, 15],
      [-132, 442, 0, 8, 15],
      [0, 512, 0, 8, 15],
      [132, 442, 0, 8, 15],
      [182, 300, 0, 8, 8],
    ],
    pit: { from: 20, to: 166, side: -1, entry: -195, exit: 270 },
    stands: [
      { at: 60, side: 1, len: 200 },
      { at: 330, side: 1, len: 160 },
      { at: 1500, side: 1, len: 100 },
    ],
  },
  {
    id: 'harbour',
    name: 'Porto Lumen Street Circuit',
    subtitle: 'Harbour town · street circuit',
    style: 'street',
    scale: 1.35,
    halfWidth: 5.2,
    theme: {
      sky: [0x4f93d8, 0xf3e2c4], fog: 0xe6dccb,
      ground: [0xbdb3a3, 0xb6ac9c], slope: 0xc9b48e, hills: [0xb7a07a, 0xa58f6a, 0x8f7c5c],
      sea: false, harbour: { edge: -58 },
    },
    // Harbour front straight (north), climb to the square, downhill to the
    // hairpin, the tunnel back toward the sea, harbour chicane, pool section
    // and the last hairpin onto the straight.
    points: [
      [0, 150, 0],
      [0, -60, 0],
      [0, -140, 0],
      [8, -190, 1, 5.2, 4],
      [42, -214, 3],
      [130, -236, 9],
      [205, -266, 15],
      [252, -300, 19],
      [300, -300, 21],
      [338, -268, 21, 5.4, 6],
      [350, -210, 18],
      [354, -150, 14],
      [350, -108, 12, 5.6],
      [326, -92, 11, 5.6],
      [286, -104, 10],
      [222, -82, 8],
      [150, -44, 5],
      [94, 6, 3],
      [64, 52, 2],
      [70, 88, 1],
      [52, 118, 1],
      [60, 190, 0],
      [74, 236, 0],
      [52, 270, 0],
      [52, 318, 0, 5.6],
      [30, 360, 0, 5.6],
      [4, 354, 0],
      [-2, 300, 0],
    ],
    pit: { from: 40, to: 186, side: -1, entry: -120, exit: 255 },
    tunnel: { from: 1370, to: 1590 },
    stands: [
      { at: 90, side: 1, len: 120 },
      { at: 880, side: -1, len: 60 },
      { at: 1990, side: -1, len: 60 },
    ],
  },
];

// Bonus modules add tracks here (see bonus/). Removing a module removes its track.
export function registerTrack(def) {
  if (!TRACKS.some((t) => t.id === def.id)) TRACKS.push(def);
  return def;
}
