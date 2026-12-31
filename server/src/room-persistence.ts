import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getStore } from '@netlify/blobs';
import { LANGUAGES, ROOM_THEMES } from './shared.js';
import type { RoomSnapshot } from './rooms.js';

/** Snapshots older than this are ignored, so abandoned rooms do not come back. */
export const ROOM_SNAPSHOT_TTL_MS = 12 * 60 * 60 * 1000;

interface SnapshotBackend {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

const memory = new Map<string, string>();
const memoryBackend: SnapshotBackend = {
  get: async (key) => memory.get(key) ?? null,
  set: async (key, value) => { memory.set(key, value); },
  delete: async (key) => { memory.delete(key); },
};

function fileBackend(directory: string): SnapshotBackend {
  const fileFor = (key: string) => path.join(directory, `${key.replace(/[^a-zA-Z0-9_-]/g, '_')}.json`);
  return {
    async get(key) {
      try {
        return readFileSync(fileFor(key), 'utf8');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
      }
    },
    async set(key, value) {
      mkdirSync(directory, { recursive: true });
      const file = fileFor(key);
      const temporary = `${file}.${process.pid}.tmp`;
      writeFileSync(temporary, value, 'utf8');
      renameSync(temporary, file);
    },
    async delete(key) {
      rmSync(fileFor(key), { force: true });
    },
  };
}

function netlifyBackend(): SnapshotBackend {
  const store = getStore({ name: 'party-rooms', consistency: 'strong' });
  return {
    get: (key) => store.get(key, { type: 'text' }),
    set: async (key, value) => { await store.set(key, value); },
    delete: (key) => store.delete(key),
  };
}

/** Netlify Blobs in production, a local folder for `npm run dev`, and memory for tests. Read lazily so entry points can set it. */
function backend(): SnapshotBackend {
  const storage = process.env.ROOM_STORAGE;
  if (storage === 'netlify') return netlifyBackend();
  if (storage === 'file') {
    const directory = process.env.ROOM_STORAGE_PATH ?? fileURLToPath(new URL('../data/rooms', import.meta.url));
    return fileBackend(directory);
  }
  return memoryBackend;
}

const roomKey = (code: string) => `room-${code}`;
const hostKey = (token: string) => `host-${createHash('sha256').update(token).digest('hex').slice(0, 40)}`;

function parseSnapshot(contents: string | null): RoomSnapshot | null {
  if (!contents) return null;
  try {
    const snapshot = JSON.parse(contents) as RoomSnapshot;
    if (snapshot?.version !== 1 || typeof snapshot.code !== 'string' || typeof snapshot.hostResumeToken !== 'string') return null;
    if (!LANGUAGES.includes(snapshot.language) || !ROOM_THEMES.includes(snapshot.theme)) return null;
    if (!Array.isArray(snapshot.players) || !Array.isArray(snapshot.playerResumeTokens)) return null;
    if (!Number.isFinite(snapshot.savedAt) || Date.now() - snapshot.savedAt > ROOM_SNAPSHOT_TTL_MS) return null;
    return snapshot;
  } catch {
    return null;
  }
}

export async function loadRoomSnapshot(code: string): Promise<RoomSnapshot | null> {
  return parseSnapshot(await backend().get(roomKey(code.trim().toUpperCase())));
}

export async function loadRoomSnapshotByHostToken(token: string): Promise<RoomSnapshot | null> {
  const store = backend();
  const code = await store.get(hostKey(token));
  if (!code) return null;
  const snapshot = parseSnapshot(await store.get(roomKey(code)));
  return snapshot?.hostResumeToken === token ? snapshot : null;
}

export async function saveRoomSnapshot(snapshot: RoomSnapshot): Promise<void> {
  const store = backend();
  await store.set(hostKey(snapshot.hostResumeToken), snapshot.code);
  await store.set(roomKey(snapshot.code), JSON.stringify(snapshot));
}

export async function deleteRoomSnapshot(code: string, hostResumeToken: string): Promise<void> {
  const store = backend();
  await Promise.all([store.delete(roomKey(code)), store.delete(hostKey(hostResumeToken))]);
}
