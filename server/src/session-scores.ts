import type { Room } from './rooms.js';

const PODIUM_POINTS = [3, 2, 1];

/** Awards 3/2/1 points to the top three distinct results; tied results share a place. */
function podium(entries: { id: string; value: number }[]): Record<string, number> {
  const sorted = [...entries].sort((a, b) => b.value - a.value);
  const awards: Record<string, number> = {};
  let place = -1;
  let previous: number | undefined;
  for (const entry of sorted) {
    if (entry.value !== previous) place++;
    previous = entry.value;
    if (place >= PODIUM_POINTS.length) break;
    awards[entry.id] = PODIUM_POINTS[place];
  }
  return awards;
}

function winners(ids: string[]): Record<string, number> {
  return Object.fromEntries(ids.map((id) => [id, PODIUM_POINTS[0]]));
}

/** Party-night points for the running game once it has finished, or null while it is still going. */
export function finishedGameAwards(room: Room): Record<string, number> | null {
  const trivia = room.trivia?.view();
  if (trivia) {
    if (trivia.stage !== 'finished') return null;
    const winnerSet = new Set(trivia.winnerIds);
    // Winners always take first place, even if a non-winner has a higher act 3 tower.
    return podium(Object.entries(trivia.scores).map(([id, score]) => ({ id, value: winnerSet.has(id) ? Number.MAX_SAFE_INTEGER : score })));
  }
  const paranormal = room.paranormal?.view();
  if (paranormal) return paranormal.stage === 'finished' ? winners(paranormal.winnerIds) : null;
  const doodle = room.doodle?.view();
  if (doodle) return doodle.stage === 'finished' ? podium(Object.entries(doodle.scores).map(([id, value]) => ({ id, value }))) : null;
  const tower = room.tower?.view();
  if (tower) return tower.stage === 'finished' ? winners(tower.winnerIds) : null;
  const gunrunners = room.gunrunners?.view();
  if (gunrunners) {
    if (gunrunners.stage !== 'finished') return null;
    return podium(gunrunners.racers.filter((racer) => !racer.dnf).map((racer) => ({ id: racer.id, value: -racer.position })));
  }
  const race = room.reactionRace?.view();
  if (race) {
    if (race.stage !== 'finished') return null;
    return podium(race.racers.map((racer) => ({ id: racer.id, value: racer.id === race.winnerId ? Number.MAX_SAFE_INTEGER : racer.distance })));
  }
  const deadshift = room.deadshift?.view();
  if (deadshift) {
    if (deadshift.stage !== 'finished') return null;
    // Co-op: the whole squad shares points for how long it lasted.
    const points = Math.min(3, 1 + Math.floor(deadshift.roundsSurvived / 5));
    return Object.fromEntries(deadshift.players.map((player) => [player.id, points]));
  }
  return null;
}

/** Adds the finished game's awards to the session once per game. Returns true when standings changed. */
export function settleSessionScores(room: Room): boolean {
  if (room.sessionSettled || room.phase !== 'playing') return false;
  const awards = finishedGameAwards(room);
  if (!awards) return false;
  room.sessionSettled = true;
  for (const [id, points] of Object.entries(awards)) {
    if (!room.players.has(id)) continue;
    room.session.scores[id] = (room.session.scores[id] ?? 0) + points;
  }
  room.session.gamesPlayed++;
  room.session.lastAwards = awards;
  room.session.lastGameId = room.selectedGameId;
  return true;
}
