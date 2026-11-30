// Championship season: a fixed calendar of rounds, real points for all ten
// drivers after every round, saved in localStorage so a season can be
// continued later. Pure data; the screens live in main.js.
const KEY = 'vgp.season';
const BEST = 'vgp.seasonBest';

// Calendar: track id + time of day (the oval runs under lights)
export const CALENDAR = [
  { track: 'kestrel', time: 'afternoon' },
  { track: 'harbour', time: 'afternoon' },
  { track: 'pinecrest', time: 'morning' },
  { track: 'halo', time: 'night' },
];
export const BONUS_ROUND = { track: 'village', time: 'sunset', bonus: true };

const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const write = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage blocked */ } };

export function loadSeason() { return read(); }
export function clearSeason() { try { localStorage.removeItem(KEY); } catch { /* blocked */ } }
export function bestSeason() { try { return JSON.parse(localStorage.getItem(BEST) || 'null'); } catch { return null; } }

export function newSeason({ laps, difficulty, teamId, teams, withBonus, availableTracks }) {
  const rounds = CALENDAR.filter((r) => availableTracks.includes(r.track));
  if (withBonus && availableTracks.includes(BONUS_ROUND.track)) rounds.push(BONUS_ROUND);
  const s = {
    laps, difficulty, teamId, rounds, round: 0, done: false,
    points: Object.fromEntries(teams.map((t) => [t.id, 0])),
    results: [],          // per round: { order: [teamId...], dnf: [teamId...], player: pos }
  };
  write(s);
  return s;
}

// Record a finished round (once). rows: race.results() with team, points, retired, pos
export function recordRound(s, rows) {
  if (!s || s.done || s.results.length > s.round) return s;
  const order = rows.filter((r) => !r.retired).map((r) => r.team.id);
  const dnf = rows.filter((r) => r.retired).map((r) => r.team.id);
  for (const r of rows) s.points[r.team.id] = (s.points[r.team.id] || 0) + (r.retired ? 0 : r.points || 0);
  const me = rows.find((r) => r.isPlayer);
  s.results.push({ order, dnf, player: me?.retired ? null : me?.pos ?? null });
  s.round += 1;
  if (s.round >= s.rounds.length) {
    s.done = true;
    const pos = standings(s).findIndex((x) => x.teamId === s.teamId) + 1;
    const best = bestSeason();
    if (!best || pos < best.pos || (pos === best.pos && s.points[s.teamId] > best.points)) {
      try { localStorage.setItem(BEST, JSON.stringify({ pos, points: s.points[s.teamId], difficulty: s.difficulty })); } catch { /* blocked */ }
    }
  }
  write(s);
  return s;
}

// Standings, best first; ties broken by wins, then best finish
export function standings(s) {
  const wins = {}, bestFin = {};
  for (const r of s.results) r.order.forEach((id, k) => {
    if (k === 0) wins[id] = (wins[id] || 0) + 1;
    bestFin[id] = Math.min(bestFin[id] ?? 99, k + 1);
  });
  return Object.entries(s.points)
    .map(([teamId, pts]) => ({ teamId, pts, wins: wins[teamId] || 0, best: bestFin[teamId] ?? 99 }))
    .sort((a, b) => b.pts - a.pts || b.wins - a.wins || a.best - b.best);
}

// Position of each team before the last round (for movement arrows)
export function previousStandings(s) {
  if (s.results.length < 2) return null;
  const prev = { ...s, points: { ...s.points }, results: s.results.slice(0, -1) };
  const last = s.results[s.results.length - 1];
  // undo the last round's points
  const PTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  last.order.forEach((id, k) => { prev.points[id] -= PTS[k] || 0; });
  return standings(prev).map((x) => x.teamId);
}
