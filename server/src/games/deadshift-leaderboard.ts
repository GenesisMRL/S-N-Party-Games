import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DeadshiftLeaderboardEntry } from '@sn-party-games/shared';

const file = process.env.DEADSHIFT_LEADERBOARD_PATH ?? fileURLToPath(new URL('../../data/deadshift-leaderboard.json', import.meta.url));

export function readDeadshiftLeaderboard(): DeadshiftLeaderboardEntry[] {
  let contents: string;
  try {
    contents = readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  const entries: unknown = JSON.parse(contents);
  if (!Array.isArray(entries) || !entries.every((entry) =>
    entry && typeof entry.team === 'string' && typeof entry.map === 'string' &&
    Number.isInteger(entry.rounds) && entry.rounds >= 0 && Number.isInteger(entry.kills) && entry.kills >= 0
  )) throw new Error('Invalid DeadShift leaderboard file');
  return entries as DeadshiftLeaderboardEntry[];
}

export function saveDeadshiftScore(entry: DeadshiftLeaderboardEntry): DeadshiftLeaderboardEntry[] {
  const entries = [...readDeadshiftLeaderboard(), entry]
    .sort((a, b) => b.rounds - a.rounds || b.kills - a.kills)
    .slice(0, 100);
  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  writeFileSync(temporary, JSON.stringify(entries, null, 2) + '\n', 'utf8');
  renameSync(temporary, file);
  return entries;
}
