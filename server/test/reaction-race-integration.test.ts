import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { io as connect, type Socket } from 'socket.io-client';
import { httpServer } from '../src/app.js';
import { SOCKET_IO_PATH, type RoomState } from '../src/shared.js';

function stateWhen(socket: Socket, matches: (state: RoomState) => boolean): Promise<RoomState> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.off('room:state', listener); reject(new Error('Timed out waiting for state')); }, 7000);
    const listener = (state: RoomState) => {
      if (!matches(state)) return;
      clearTimeout(timer);
      socket.off('room:state', listener);
      resolve(state);
    };
    socket.on('room:state', listener);
  });
}

test('remote starts and pauses a race; player actions and lobby cleanup work', async () => {
  httpServer.listen(0, '127.0.0.1');
  await once(httpServer, 'listening');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw new Error('No test port');
  const url = `http://127.0.0.1:${address.port}`;
  const sockets = Array.from({ length: 4 }, () => connect(url, { path: SOCKET_IO_PATH, transports: ['websocket'] }));
  const [tv, remote, a, b] = sockets;
  try {
    await Promise.all(sockets.map((socket) => once(socket, 'connect')));
    const created = await tv.emitWithAck('tv:create-room');
    const token = (await tv.emitWithAck('tv:remote-token')).data;
    assert.equal((await remote.emitWithAck('remote:join', { code: created.data.code, token })).ok, true);
    assert.equal((await a.emitWithAck('player:join', { roomCode: created.data.code, name: 'Ash' })).ok, true);
    assert.equal((await b.emitWithAck('player:join', { roomCode: created.data.code, name: 'Bolt' })).ok, true);
    assert.equal((await remote.emitWithAck('tv:set-language', 'pt')).ok, true);
    let next = stateWhen(tv, (state) => state.selectedGameId === 'reaction-race');
    remote.emit('tv:select-game', 'reaction-race');
    await next;
    next = stateWhen(tv, (state) => !!state.reactionRace);
    remote.emit('tv:start-game');
    const started = await next;
    assert.equal(started.language, 'pt');
    assert.equal(started.reactionRace?.stage, 'waiting');
    assert.equal((await remote.emitWithAck('tv:set-paused', true)).ok, true);
    assert.equal((await a.emitWithAck('player:reaction', { round: 1 })).error, 'Game is paused.');
    await delay(200);
    assert.equal((await remote.emitWithAck('tv:set-paused', false)).ok, true);
    next = stateWhen(tv, (state) => state.reactionRace?.racers[0].status === 'early');
    assert.equal((await a.emitWithAck('player:reaction', { round: 1 })).ok, true);
    await next;
    next = stateWhen(tv, (state) => state.reactionRace?.stage === 'signal');
    await next;
    assert.equal((await a.emitWithAck('player:reaction', { round: 1 })).ok, false);
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(await b.emitWithAck('player:clock-sync', performance.now()) - Date.now()) < 1000);
    next = stateWhen(tv, (state) => state.reactionRace?.stage === 'result');
    assert.equal((await b.emitWithAck('player:reaction', { round: 1, pressedAt: Date.now() })).ok, true);
    const result = await next;
    assert.equal(result.reactionRace?.racers[1].status, 'reacted');
    next = stateWhen(tv, (state) => state.phase === 'lobby');
    remote.emit('tv:back-to-lobby');
    assert.equal((await next).reactionRace, null);
  } finally {
    sockets.forEach((socket) => socket.disconnect());
    await new Promise<void>((resolve, reject) => httpServer.close((error) => error ? reject(error) : resolve()));
  }
});
