// Fictional teams. Liveries follow the reference sheet's variety
// (red, blue, yellow, green, papaya, navy, silver, purple, white, neon).
// pattern drives how primary/secondary paint is split across the body.
export const TEAMS = [
  { id: 'scarlet', name: 'Scarlet Forge', driver: 'Luca Varenne', number: 16,
    primary: 0xd81e1e, secondary: 0xf4f4f4, accent: 0xffd21a, pattern: 'band',
    helmet: 0xffd21a, stats: { power: 8, aero: 7, grip: 7, reliability: 6 } },
  { id: 'azure', name: 'Azure Vector', driver: 'Mika Holmström', number: 11,
    primary: 0x1e9fe6, secondary: 0xf4f4f4, accent: 0x111418, pattern: 'split',
    helmet: 0xf4f4f4, stats: { power: 7, aero: 8, grip: 6, reliability: 8 } },
  { id: 'volt', name: 'Volt Aurum', driver: 'Kai Okoye', number: 7,
    primary: 0xffd400, secondary: 0x14161a, accent: 0x14161a, pattern: 'chevron',
    helmet: 0x14161a, stats: { power: 9, aero: 6, grip: 6, reliability: 6 } },
  { id: 'verdant', name: 'Verdant Apex', driver: 'Elena Duarte', number: 14,
    primary: 0x0f5a44, secondary: 0x0b2b22, accent: 0xc6ff2e, pattern: 'stripe',
    helmet: 0xc6ff2e, stats: { power: 6, aero: 7, grip: 8, reliability: 7 } },
  { id: 'ember', name: 'Ember Kinetic', driver: 'Theo Marsh', number: 4,
    primary: 0xff7a12, secondary: 0x1a2330, accent: 0x2fc6ff, pattern: 'split',
    helmet: 0x2fc6ff, stats: { power: 8, aero: 8, grip: 7, reliability: 5 } },
  { id: 'nightjar', name: 'Nightjar GP', driver: 'Rafael Quintero', number: 1,
    primary: 0x1a2250, secondary: 0xd4202c, accent: 0xffc400, pattern: 'fade',
    helmet: 0xd4202c, stats: { power: 9, aero: 8, grip: 7, reliability: 7 } },
  { id: 'quicksilver', name: 'Quicksilver Dynamics', driver: 'Jonas Reiter', number: 63,
    primary: 0xb7bec6, secondary: 0x16191d, accent: 0x18d6c0, pattern: 'fade',
    helmet: 0x18d6c0, stats: { power: 8, aero: 7, grip: 8, reliability: 8 } },
  { id: 'ultraviolet', name: 'Ultraviolet Motorsport', driver: 'Aiko Tanabe', number: 22,
    primary: 0x3a1fb8, secondary: 0xf4f4f4, accent: 0xff2e7a, pattern: 'chevron',
    helmet: 0xff2e7a, stats: { power: 7, aero: 6, grip: 7, reliability: 7 } },
  { id: 'polar', name: 'Polar Racing', driver: 'Nils Ekdahl', number: 31,
    primary: 0xf2f2f2, secondary: 0xc8102e, accent: 0x14161a, pattern: 'stripe',
    helmet: 0xc8102e, stats: { power: 6, aero: 7, grip: 6, reliability: 9 } },
  { id: 'jade', name: 'Jade Comet', driver: 'Priya Raman', number: 27,
    primary: 0x1fd15a, secondary: 0x0c0f0d, accent: 0xf4f4f4, pattern: 'band',
    helmet: 0xf4f4f4, stats: { power: 7, aero: 7, grip: 7, reliability: 7 } },
];

// Shared non-livery colours.
export const PALETTE = {
  carbon: 0x24272c,
  carbon2: 0x1a1c20,
  tyre: 0x17181a,
  tyreWall: 0x232427,
  rim: 0x8d939b,
  hub: 0x3a3d42,
  halo: 0x2b2e33,
  visor: 0x0a0c10,
  skid: 0xb08a4a,
  number: 0xffffff,
};

// Tyre compound sidewall colours (used now on the viewer, later by pit stops).
export const COMPOUNDS = {
  soft: 0xe8262b, medium: 0xffd21a, hard: 0xf2f2f2, inter: 0x2fbf4a, wet: 0x2a7de1,
};
