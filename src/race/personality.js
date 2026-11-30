// Rival personalities: each fictional driver races with a style that shapes
// the AI inside its difficulty level (never makes a level easier or harder overall).
export const STYLES = {
  aggressive: { name: 'AGGRESSIVE', note: 'Late on the brakes, goes for every gap.',
    aggression: 1.35, mistake: 1.3, pace: 1.0, react: 0.9, defend: 0.25, compound: 'soft', undercut: 25 },
  defender:   { name: 'DEFENDER', note: 'Covers the inside. Hard to pass.',
    aggression: 0.9, mistake: 1.0, pace: 1.0, react: 1.0, defend: 1, compound: null, undercut: 25 },
  smooth:     { name: 'SMOOTH', note: 'Kind to tyres, rarely makes mistakes.',
    aggression: 0.85, mistake: 0.6, pace: 1.0, react: 1.0, defend: 0.35, compound: 'hard', undercut: 25 },
  rookie:     { name: 'ROOKIE', note: 'Fast on a good day, but errors come.',
    aggression: 1.15, mistake: 1.8, pace: 0.997, react: 1.25, defend: 0.2, compound: 'soft', undercut: 99 },
  veteran:    { name: 'VETERAN', note: 'Great starts, clever pit calls.',
    aggression: 1.0, mistake: 0.7, pace: 1.0, react: 0.7, defend: 0.6, compound: 'medium', undercut: 12 },
};

export const PROFILES = {
  nightjar:    { style: 'veteran',    short: 'Quintero',  bio: 'Reigning champion, number one on the car.' },
  ember:       { style: 'aggressive', short: 'Marsh',     bio: 'Brakes later than anyone in the paddock.' },
  quicksilver: { style: 'smooth',     short: 'Reiter',    bio: 'Silky lines, never wastes a lap.' },
  volt:        { style: 'aggressive', short: 'Okoye',     bio: 'All power, all attack, all the time.' },
  scarlet:     { style: 'defender',   short: 'Varenne',   bio: 'Wide car, wide elbows. Rarely loses a place.' },
  verdant:     { style: 'defender',   short: 'Duarte',    bio: 'Places her car where you want to go.' },
  azure:       { style: 'smooth',     short: 'Holmström', bio: 'Calm, precise, never flustered.' },
  ultraviolet: { style: 'rookie',     short: 'Tanabe',    bio: 'First season. Quick, but still learning.' },
  polar:       { style: 'veteran',    short: 'Ekdahl',    bio: 'Fifteen seasons. Knows every trick.' },
  jade:        { style: 'rookie',     short: 'Raman',     bio: 'Junior champion with a lot to prove.' },
};

export function profile(team) {
  const p = PROFILES[team.id] || { style: 'smooth', short: team.driver.split(' ').pop(), bio: '' };
  return { ...p, styleInfo: STYLES[p.style] };
}

// He / she for radio lines
const SHE = new Set(['verdant', 'ultraviolet', 'jade']);
export const pronoun = (team) => (SHE.has(team.id) ? 'her' : 'him');
