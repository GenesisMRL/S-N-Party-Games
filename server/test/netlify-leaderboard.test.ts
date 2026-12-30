import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setEnvironmentContext } from '@netlify/blobs';
import { BlobsServer } from '@netlify/blobs/server';
import { readDeadshiftLeaderboard, saveDeadshiftScore } from '../src/games/deadshift-leaderboard.js';

test('Netlify Blob scores persist and concurrent writes do not overwrite each other', async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'deadshift-blobs-'));
  const blobs = new BlobsServer({ directory, token: 'test-token', logger: () => {} });
  const address = await blobs.start();
  process.env.DEADSHIFT_STORAGE = 'netlify';
  setEnvironmentContext({ siteID: 'test-site', token: 'test-token', apiURL: `http://127.0.0.1:${address.port}` });
  try {
    assert.deepEqual(await readDeadshiftLeaderboard(), []);
    await Promise.all([
      saveDeadshiftScore({ team: 'Alpha', map: 'Map', rounds: 2, kills: 12 }),
      saveDeadshiftScore({ team: 'Bravo', map: 'Map', rounds: 3, kills: 10 }),
      saveDeadshiftScore({ team: 'Charlie', map: 'Map', rounds: 2, kills: 15 }),
    ]);
    assert.deepEqual((await readDeadshiftLeaderboard()).map((entry) => entry.team), ['Bravo', 'Charlie', 'Alpha']);
  } finally {
    delete process.env.DEADSHIFT_STORAGE;
    await blobs.stop();
    rmSync(directory, { recursive: true, force: true });
  }
});
