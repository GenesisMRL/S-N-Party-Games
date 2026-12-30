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
