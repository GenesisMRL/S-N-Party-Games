import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { io as connect } from 'socket.io-client';
import { httpServer } from '../src/app.js';
import { SOCKET_IO_PATH } from '../src/shared.js';

test('the TV and a player recover their room after temporary transport interruptions', async () => {
  httpServer.listen(0, '127.0.0.1');
  await once(httpServer, 'listening');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw new Error('No test port');
  const url = `http://127.0.0.1:${address.port}`;
  const tv = connect(url, { path: SOCKET_IO_PATH });
  const player = connect(url, { path: SOCKET_IO_PATH, transports: ['websocket'] });
  const second = connect(url, { path: SOCKET_IO_PATH, transports: ['polling'] });
  try {
    await Promise.all([once(tv, 'connect'), once(player, 'connect'), once(second, 'connect')]);
    const stateReceived = once(tv, 'room:state');
    const created = await tv.emitWithAck('tv:create-room');
    await stateReceived;
    assert.equal(created.ok, true);
    const joined = await player.emitWithAck('player:join', { roomCode: created.data.code, name: 'Tester' });
    assert.equal(joined.ok, true);
    const joinedSecond = await second.emitWithAck('player:join', { roomCode: created.data.code, name: 'Tester 2' });
    assert.equal(joinedSecond.ok, true);
    const playerId = player.id;
    const tvId = tv.id;

    let connected = once(player, 'connect');
    player.io.engine.close();
    await connected;
    assert.equal(player.recovered, true);
    assert.equal(player.id, playerId);

    connected = once(tv, 'connect');
    tv.io.engine.close();
    await connected;
    assert.equal(tv.recovered, true);
    assert.equal(tv.id, tvId);
    const state = once(player, 'room:state');
    tv.emit('tv:select-game', 'deadshift');
    assert.equal((await state)[0].selectedGameId, 'deadshift');
    assert.equal((await tv.emitWithAck('tv:set-deadshift-team', 'Test')).ok, true);
    const started = once(player, 'room:state');
    tv.emit('tv:start-game');
    assert.equal((await started)[0].phase, 'playing');
    connected = once(player, 'connect');
    player.io.engine.close();
    await connected;
    assert.equal(player.recovered, true);
    assert.equal((await player.emitWithAck('player:deadshift', { type: 'heal' })).error, 'Health is already full.');
    const closed = once(player, 'room:closed');
    tv.disconnect();
    assert.equal((await closed)[0], 'The TV screen disconnected.');
  } finally {
    tv.disconnect();
    player.disconnect();
    second.disconnect();
    await new Promise<void>((resolve, reject) => httpServer.close((error) => error ? reject(error) : resolve()));
  }
});

test('players can resume by token mid-game without changing identity', async () => {
  httpServer.listen(0, '127.0.0.1');
  await once(httpServer, 'listening');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw new Error('No test port');
  const url = `http://127.0.0.1:${address.port}`;
  const tv = connect(url, { path: SOCKET_IO_PATH });
  const player = connect(url, { path: SOCKET_IO_PATH, reconnection: false });
  const second = connect(url, { path: SOCKET_IO_PATH });
  const duplicate = connect(url, { path: SOCKET_IO_PATH });
  const resumed = connect(url, { path: SOCKET_IO_PATH });
  const intruder = connect(url, { path: SOCKET_IO_PATH });
  try {
    await Promise.all([
      once(tv, 'connect'),
      once(player, 'connect'),
      once(second, 'connect'),
      once(duplicate, 'connect'),
      once(resumed, 'connect'),
      once(intruder, 'connect'),
    ]);
    const created = await tv.emitWithAck('tv:create-room');
    assert.equal(created.ok, true);
    if (!created.ok) throw new Error(created.error);
    const joined = await player.emitWithAck('player:join', { roomCode: created.data.code, name: 'First' });
    assert.equal(joined.ok, true);
    if (!joined.ok) throw new Error(joined.error);
    const firstPlayer = joined.data.state.players.find((member) => member.id === joined.data.playerId);
    assert.ok(firstPlayer);

    const duplicateName = await duplicate.emitWithAck('player:join', { roomCode: created.data.code, name: 'first' });
    assert.equal(duplicateName.ok, false);

    const secondJoin = await second.emitWithAck('player:join', { roomCode: created.data.code, name: 'Second' });
    assert.equal(secondJoin.ok, true);
    const selected = once(tv, 'room:state');
    tv.emit('tv:select-game', 'deadshift');
    await selected;
    assert.equal((await tv.emitWithAck('tv:set-deadshift-team', 'Test Team')).ok, true);
    const started = once(tv, 'room:state');
    tv.emit('tv:start-game');
    assert.equal((await started)[0].phase, 'playing');

    const disconnected = once(player, 'disconnect');
    player.io.engine.close();
    await disconnected;
    await new Promise((resolve) => setTimeout(resolve, 100));

    const denied = await intruder.emitWithAck('player:join', { roomCode: created.data.code, name: 'Late joiner' });
    assert.equal(denied.ok, false);

    const recovery = await resumed.emitWithAck('player:join', {
      roomCode: created.data.code,
      name: '',
      resumeToken: joined.data.resumeToken,
    });
    assert.equal(recovery.ok, true, recovery.ok ? '' : recovery.error);
    if (!recovery.ok) throw new Error(recovery.error);
    assert.equal(recovery.data.playerId, joined.data.playerId);
    const recoveredPlayer = recovery.data.state.players.find((member) => member.id === recovery.data.playerId);
    assert.equal(recoveredPlayer?.name, firstPlayer.name);
    assert.equal(recoveredPlayer?.character, firstPlayer.character);
  } finally {
    tv.disconnect();
    player.disconnect();
    second.disconnect();
    duplicate.disconnect();
    resumed.disconnect();
    intruder.disconnect();
    await new Promise<void>((resolve, reject) => httpServer.close((error) => error ? reject(error) : resolve()));
  }
});

test('a fresh TV connection restores the paused game and retains the paired remote', async () => {
  httpServer.listen(0, '127.0.0.1');
  await once(httpServer, 'listening');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw new Error('No test port');
  const url = `http://127.0.0.1:${address.port}`;
  const clients = Array.from({ length: 5 }, () => connect(url, { path: SOCKET_IO_PATH, transports: ['websocket'], reconnection: false }));
  const [tv, first, second, remote, replacement] = clients;
  try {
    await Promise.all(clients.map((client) => once(client, 'connect')));
    const { data: created } = await tv.timeout(2000).emitWithAck('tv:create-room');
    const { data: remoteToken } = await tv.timeout(2000).emitWithAck('tv:remote-token');
    const joined = await remote.timeout(2000).emitWithAck('remote:join', { code: created.code, token: remoteToken });
    assert.equal(joined.ok, true);
    for (const [index, player] of [first, second].entries()) {
      assert.equal((await player.timeout(2000).emitWithAck('player:join', { roomCode: created.code, name: `Tester ${index + 1}` })).ok, true);
    }

    tv.emit('tv:select-game', 'reaction-race');
    tv.emit('tv:start-game');
    assert.equal((await tv.timeout(2000).emitWithAck('tv:set-paused', true)).ok, true);
    assert.equal((await replacement.timeout(2000).emitWithAck('tv:resume-room', remoteToken)).ok, false);
    assert.equal((await first.timeout(2000).emitWithAck('tv:resume-room', created.hostResumeToken)).ok, false);

    const disconnected = once(tv, 'disconnect');
    tv.io.engine.close();
    await disconnected;
    const restored = await replacement.timeout(2000).emitWithAck('tv:resume-room', created.hostResumeToken);
    assert.equal(restored.ok, true);
    assert.equal(restored.data.code, created.code);
    assert.equal(restored.data.paused, true);
    assert.equal(restored.data.phase, 'playing');
    assert.equal(restored.data.reactionRace.round, 1);
    assert.deepEqual(restored.data.players.map(({ name }) => name), ['Tester 1', 'Tester 2']);
    assert.equal(Object.hasOwn(restored.data, 'hostResumeToken'), false);
    assert.deepEqual(await replacement.timeout(2000).emitWithAck('tv:remote-token'), { ok: true, data: remoteToken });

    const resumed = once(replacement, 'room:state');
    assert.equal((await remote.timeout(2000).emitWithAck('tv:set-paused', false)).ok, true);
    assert.equal((await resumed)[0].paused, false);
  } finally {
    clients.forEach((client) => client.disconnect());
    await new Promise<void>((resolve, reject) => httpServer.close((error) => error ? reject(error) : resolve()));
  }
});
