import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { io as connect } from 'socket.io-client';
import { httpServer } from '../src/app.js';
import { SOCKET_IO_PATH } from '../src/shared.js';

test('team setup, shop, firing and return to lobby work over Socket.IO', async () => {
  httpServer.listen(0, '127.0.0.1');
  await once(httpServer, 'listening');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw new Error('No test port');
  const url = `http://127.0.0.1:${address.port}`;
  const tv = connect(url, { path: SOCKET_IO_PATH, transports: ['websocket'] });
  const a = connect(url, { path: SOCKET_IO_PATH, transports: ['websocket'] });
  const b = connect(url, { path: SOCKET_IO_PATH, transports: ['websocket'] });
  try {
    await Promise.all([once(tv, 'connect'), once(a, 'connect'), once(b, 'connect')]);
    const room = await tv.emitWithAck('tv:create-room');
    assert.equal(room.ok, true);
    for (const [socket, name] of [[a, 'Ash'], [b, 'Bolt']] as const) {
      assert.equal((await socket.emitWithAck('player:join', { roomCode: room.data.code, name })).ok, true);
    }
    tv.emit('tv:select-game', 'tower-blasters');
    assert.equal((await tv.emitWithAck('tv:set-tower-mode', 2)).ok, true);
    assert.equal((await a.emitWithAck('player:tower-team', 0)).ok, true);
    assert.equal((await b.emitWithAck('player:tower-team', 1)).ok, true);
    const started = once(tv, 'room:state');
    tv.emit('tv:start-game');
    const state = (await started)[0];
    assert.equal(state.tower.stage, 'turn');
    assert.equal(state.tower.players.length, 2);
    assert.equal((await b.emitWithAck('player:tower-buy', 'grenade')).ok, true);
    const reconnected = once(a, 'connect');
    a.io.engine.close();
    await reconnected;
    assert.equal(a.recovered, true);
    const input = { move: 0, angle: 45, power: 70, weapon: 'launcher' };
    assert.equal((await b.emitWithAck('player:tower-fire', input)).ok, false);
    assert.equal((await a.emitWithAck('player:tower-fire', input)).ok, true);
    const lobby = once(tv, 'room:state');
    tv.emit('tv:back-to-lobby');
    const [lobbyState] = await lobby;
    assert.equal(lobbyState.phase, 'lobby');
    assert.equal(lobbyState.tower, null);
  } finally {
    tv.disconnect(); a.disconnect(); b.disconnect();
    await new Promise<void>((resolve, reject) => httpServer.close((error) => error ? reject(error) : resolve()));
  }
});
