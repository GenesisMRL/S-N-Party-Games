import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getStore } from '@netlify/blobs';
import type { DeadshiftLeaderboardEntry } from '../shared.js';

const file = process.env.DEADSHIFT_LEADERBOARD_PATH ?? fileURLToPath(new URL('../../data/deadshift-leaderboard.json', import.meta.url));
let pendingSave: Promise<void> = Promise.resolve();

function parseEntries(contents: string): DeadshiftLeaderboardEntry[] {
  const entries: unknown = JSON.parse(contents);
  if (!Array.isArray(entries) || !entries.every((entry) =>
    entry && typeof entry.team === 'string' && typeof entry.map === 'string' &&
    Number.isInteger(entry.rounds) && entry.rounds >= 0 && Number.isInteger(entry.kills) && entry.kills >= 0
  )) throw new Error('Invalid DeadShift leaderboard');
  return entries as DeadshiftLeaderboardEntry[];
}

function sorted(entries: DeadshiftLeaderboardEntry[]): DeadshiftLeaderboardEntry[] {
  return entries.sort((a, b) => b.rounds - a.rounds || b.kills - a.kills).slice(0, 100);
}

function blobStore() {
  return getStore({ name: 'deadshift-leaderboard', consistency: 'strong' });
}

function readLocal(): DeadshiftLeaderboardEntry[] {
  let contents: string;
  try {
    contents = readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  return parseEntries(contents);
}

export async function readDeadshiftLeaderboard(): Promise<DeadshiftLeaderboardEntry[]> {
  if (process.env.DEADSHIFT_STORAGE === 'netlify') {
    const data = await blobStore().get('scores', { type: 'text' });
    return data === null ? [] : parseEntries(data);
  }
  return readLocal();
}

export function saveDeadshiftScore(entry: DeadshiftLeaderboardEntry): Promise<DeadshiftLeaderboardEntry[]> {
  const result = pendingSave.then(() => writeDeadshiftScore(entry));
  pendingSave = result.then(() => undefined, () => undefined);
  return result;
}

async function writeDeadshiftScore(entry: DeadshiftLeaderboardEntry): Promise<DeadshiftLeaderboardEntry[]> {
  if (process.env.DEADSHIFT_STORAGE === 'netlify') {
    const store = blobStore();
    for (let attempt = 0; attempt < 10; attempt++) {
      const current = await store.getWithMetadata('scores');
      if (current && !current.etag) throw new Error('DeadShift leaderboard is missing an ETag');
      const entries = sorted([...(current ? parseEntries(current.data) : []), entry]);
      const result = await store.setJSON('scores', entries, current ? { onlyIfMatch: current.etag } : { onlyIfNew: true });
      if (result.modified) return entries;
    }
    throw new Error('Could not update the DeadShift leaderboard after repeated concurrent changes');
  }
  const entries = sorted([...readLocal(), entry]);
  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  writeFileSync(temporary, JSON.stringify(entries, null, 2) + '\n', 'utf8');
  renameSync(temporary, file);
  return entries;
}
