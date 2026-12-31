import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { io as connect } from 'socket.io-client';
import { flushRoomSnapshotsForTesting, forgetLiveRoomsForTesting, httpServer } from '../src/app.js';
import { RoomStore } from '../src/rooms.js';
import { finishedGameAwards, settleSessionScores } from '../src/session-scores.js';
import { SOCKET_IO_PATH, type RoomState } from '../src/shared.js';

test('rooms come back in the lobby with players, settings and scores after a server restart', async () => {
  httpServer.listen(0, '127.0.0.1');
  await once(httpServer, 'listening');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw new Error('No test port');
  const url = `http://127.0.0.1:${address.port}`;
  const sockets = [connect(url, { path: SOCKET_IO_PATH }), connect(url, { path: SOCKET_IO_PATH })];
  try {
    const [tv, phone] = sockets;
    await Promise.all(sockets.map((socket) => once(socket, 'connect')));
    const created = await tv.emitWithAck('tv:create-room');
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const joined = await phone.emitWithAck('player:join', { roomCode: created.data.code, name: 'Ana' });
    assert.equal(joined.ok, true);
    if (!joined.ok) return;
    await tv.emitWithAck('tv:set-theme', 'night');
    tv.emit('tv:select-game', 'deadshift');
    await once(tv, 'room:state');
    await flushRoomSnapshotsForTesting();

    forgetLiveRoomsForTesting();
    sockets.forEach((socket) => socket.disconnect());
    const [newTv, newPhone] = [connect(url, { path: SOCKET_IO_PATH }), connect(url, { path: SOCKET_IO_PATH })];
    sockets.push(newTv, newPhone);
    await Promise.all([once(newTv, 'connect'), once(newPhone, 'connect')]);

    const preview = await newPhone.emitWithAck('player:preview-room', created.data.code);
    assert.equal(preview.ok, true);
    const resumed = await newTv.emitWithAck('tv:resume-room', created.data.hostResumeToken);
    assert.equal(resumed.ok, true);
    if (!resumed.ok) return;
    const state: RoomState = resumed.data;
    assert.equal(state.phase, 'lobby');
    assert.equal(state.theme, 'night');
    assert.equal(state.selectedGameId, 'deadshift');
    assert.deepEqual(state.players.map((player) => player.name), ['Ana']);

    const rejoined = await newPhone.emitWithAck('player:join', { roomCode: created.data.code, name: '', resumeToken: joined.data.resumeToken });
    assert.equal(rejoined.ok, true);
    if (rejoined.ok) assert.equal(rejoined.data.playerId, joined.data.playerId);

    const unknown = await newTv.emitWithAck('tv:resume-room', 'not-a-token');
    assert.equal(unknown.ok, false);
  } finally {
    sockets.forEach((socket) => socket.disconnect());
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }
});

test('finished games add podium points to the session standings once', () => {
  const room = new RoomStore().create('tv');
  for (const id of ['a', 'b', 'c', 'd']) room.players.set(id, { id, name: id, character: 0 });
  room.phase = 'playing';
  room.selectedGameId = 'doodle-duel';
  const view = { stage: 'finished', scores: { a: 10, b: 30, c: 30, d: 5 } };
  room.doodle = { view: () => view } as unknown as NonNullable<typeof room.doodle>;

  assert.deepEqual(finishedGameAwards(room), { b: 3, c: 3, a: 2, d: 1 });
  assert.equal(settleSessionScores(room), true);
  assert.equal(settleSessionScores(room), false);
  assert.deepEqual(room.session.scores, { b: 3, c: 3, a: 2, d: 1 });
  assert.equal(room.session.gamesPlayed, 1);
  assert.equal(room.session.lastGameId, 'doodle-duel');

  view.stage = 'draw';
  room.sessionSettled = false;
  assert.equal(finishedGameAwards(room), null);
});
