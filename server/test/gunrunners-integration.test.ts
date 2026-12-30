import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { io as connect } from 'socket.io-client';
import { httpServer } from '../src/app.js';
import { SOCKET_IO_PATH, type RoomState } from '../src/shared.js';

test('a Gunrunners race starts, accepts controls and survives a temporary disconnect', async () => {
  httpServer.listen(0, '127.0.0.1');
  await once(httpServer, 'listening');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw new Error('No test port');
  const url = `http://127.0.0.1:${address.port}`;
  const tv = connect(url, { path: SOCKET_IO_PATH, transports: ['websocket'] });
  const first = connect(url, { path: SOCKET_IO_PATH, transports: ['websocket'] });
  const second = connect(url, { path: SOCKET_IO_PATH, transports: ['websocket'] });
  try {
    await Promise.all([once(tv, 'connect'), once(first, 'connect'), once(second, 'connect')]);
    const room = await tv.emitWithAck('tv:create-room');
    assert.equal(room.ok, true);
    for (const [socket, name] of [[first, 'Ash'], [second, 'Bolt']] as const) {
      assert.equal((await socket.emitWithAck('player:join', { roomCode: room.data.code, name })).ok, true);
    }
    const racing = new Promise<RoomState>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Race did not start')), 6000);
      tv.on('room:state', (state: RoomState) => {
        if (state.gunrunners?.stage === 'racing') {
          clearTimeout(timeout);
          resolve(state);
        }
      });
    });
    tv.emit('tv:select-game', 'gunrunners');
    tv.emit('tv:start-game');
    const state = await racing;
    assert.equal(state.gunrunners?.racers.length, 2);
    first.emit('player:gunrunners-input', { steer: 1, accelerate: true, brake: false, drift: false });
    assert.equal((await first.emitWithAck('player:gunrunners-action', 'recover')).ok, true);
    const connected = once(first, 'connect');
    first.io.engine.close();
    await connected;
    assert.equal(first.recovered, true);
    assert.equal((await first.emitWithAck('player:gunrunners-action', 'recover')).ok, true);
    const lobby = once(tv, 'room:state');
    tv.emit('tv:back-to-lobby');
    assert.equal((await lobby)[0].phase, 'lobby');
  } finally {
    tv.disconnect();
    first.disconnect();
    second.disconnect();
    await new Promise<void>((resolve, reject) => httpServer.close((error) => error ? reject(error) : resolve()));
  }
});
