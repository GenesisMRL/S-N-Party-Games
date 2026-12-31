import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { io as connect, type Socket } from 'socket.io-client';
import { httpServer } from '../src/app.js';
import { SOCKET_IO_PATH, type RoomState } from '../src/shared.js';
import { DoodleDuel } from '../src/games/doodle-duel.js';
import { ParanormalVillage, PARANORMAL_DEFAULT_SPECIALS } from '../src/games/paranormal-village.js';
import { TriviaRoyale } from '../src/games/trivia-royale.js';
import { Gunrunners } from '../src/games/gunrunners.js';
import { TowerBlasters } from '../src/games/tower-blasters.js';

function nextState(socket: Socket, matches: (state: RoomState) => boolean): Promise<RoomState> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.off('room:state', listener); reject(new Error('Timed out waiting for room state')); }, 4000);
    const listener = (state: RoomState) => {
      if (!matches(state)) return;
      clearTimeout(timer);
      socket.off('room:state', listener);
      resolve(state);
    };
    socket.on('room:state', listener);
  });
}

test('QR remote is separate from players and controls paused games', async () => {
  httpServer.listen(0, '127.0.0.1');
  await once(httpServer, 'listening');
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw new Error('No test port');
  const url = `http://127.0.0.1:${address.port}`;
  const sockets = Array.from({ length: 5 }, () => connect(url, { path: SOCKET_IO_PATH, transports: ['websocket'] }));
  const [tv, remote, intruder, a, b] = sockets;
  try {
    await Promise.all(sockets.map((socket) => once(socket, 'connect')));
    const created = await tv.emitWithAck('tv:create-room');
    const code = created.data.code;
    assert.equal(created.data.theme, 'day');
    const token = (await tv.emitWithAck('tv:remote-token')).data;
    assert.ok(token.length >= 40);
    assert.equal('remoteToken' in created.data, false);
    assert.equal((await intruder.emitWithAck('tv:remote-token')).ok, false);
    assert.equal((await intruder.emitWithAck('remote:join', { code, token: 'wrong' })).ok, false);
    assert.equal((await intruder.emitWithAck('tv:set-paused', true)).ok, false);
    assert.equal((await intruder.emitWithAck('tv:set-theme', 'night')).ok, false);
    assert.equal((await tv.emitWithAck('tv:set-theme', 'dusk')).ok, false);
    assert.equal((await tv.emitWithAck('tv:set-theme', 'night')).ok, true);
    for (const [socket, name] of [[a, 'Ash'], [b, 'Bolt']] as const) {
      const player = await socket.emitWithAck('player:join', { roomCode: code, name });
      assert.equal(player.ok, true);
      assert.equal(player.data.state.theme, 'night');
    }
    const joined = await remote.emitWithAck('remote:join', { code, token });
    assert.equal(joined.ok, true);
    assert.equal(joined.data.players.length, 2);
    const characters = joined.data.players.map(({ character }) => character);
    assert.ok(characters.every((character) => Number.isInteger(character) && character >= 0));
    assert.equal(joined.data.theme, 'night');
    assert.equal((await a.emitWithAck('tv:set-theme', 'day')).ok, false);
    assert.equal((await remote.emitWithAck('player:join', { roomCode: code, name: 'Remote' })).ok, false);
    assert.equal((await a.emitWithAck('remote:join', { code, token })).ok, false);
    assert.equal((await remote.emitWithAck('tv:set-language', 'pt')).ok, true);
    let state = nextState(tv, (value) => value.selectedGameId === 'trivia-royale');
    remote.emit('tv:select-game', 'trivia-royale');
    await state;
    state = nextState(tv, (value) => value.phase === 'playing' && !!value.game);
    remote.emit('tv:start-game');
    await state;
    const themed = nextState(a, (value) => value.phase === 'playing' && value.theme === 'day');
    assert.equal((await remote.emitWithAck('tv:set-theme', 'day')).ok, true);
    const briefing = await themed;
    assert.equal(briefing.game?.stage, 'rules');
    assert.deepEqual(briefing.players.map(({ character }) => character), characters);
    assert.equal((await a.emitWithAck('tv:trivia-continue', 1)).ok, false);
    assert.equal((await remote.emitWithAck('tv:set-paused', true)).ok, true);
    assert.equal((await a.emitWithAck('player:vote', { index: 0 })).error, 'Game is paused.');
    assert.equal((await remote.emitWithAck('tv:trivia-continue', 1)).error, 'Game is paused.');
    const reconnected = once(remote, 'connect');
    remote.io.engine.close();
    await reconnected;
    assert.equal(remote.recovered, true);
    assert.equal((await remote.emitWithAck('tv:set-paused', false)).ok, true);
    assert.equal((await remote.emitWithAck('tv:trivia-continue', 1)).ok, true);
    assert.equal((await a.emitWithAck('player:vote', { index: 0 })).ok, true);
    state = nextState(tv, (value) => value.phase === 'lobby');
    remote.emit('tv:back-to-lobby');
    assert.equal((await state).paused, false);

    state = nextState(tv, (value) => value.selectedGameId === 'deadshift');
    remote.emit('tv:select-game', 'deadshift');
    await state;
    assert.equal((await remote.emitWithAck('tv:set-deadshift-team', 'Survivors')).ok, true);
    state = nextState(tv, (value) => !!value.deadshift);
    remote.emit('tv:start-game');
    await state;
    a.emit('player:deadshift-input', { moveX: 1, moveY: 0, aimX: 0, aimY: 0 });
    await delay(120);
    state = nextState(tv, (value) => value.paused);
    assert.equal((await remote.emitWithAck('tv:set-paused', true)).ok, true);
    const paused = await state;
    assert.ok(paused.deadshift);
    const x = paused.deadshift.players.find((player) => player.id === a.id)?.x;
    assert.equal((await a.emitWithAck('player:deadshift', { type: 'grenade' })).error, 'Game is paused.');
    a.emit('player:deadshift-input', { moveX: 1, moveY: 0, aimX: 1, aimY: 0 });
    await delay(200);
    state = nextState(tv, (value) => !value.paused && !!value.deadshift);
    assert.equal((await remote.emitWithAck('tv:set-paused', false)).ok, true);
    const resumed = await state;
    assert.equal(resumed.deadshift?.players.find((player) => player.id === a.id)?.x, x);
    state = nextState(tv, (value) => !!value.deadshift && value.deadshift.enemies.length > 0);
    const after = await state;
    assert.equal(after.deadshift?.players.find((player) => player.id === a.id)?.x, x);
    remote.disconnect();
    state = nextState(tv, (value) => value.phase === 'lobby');
    tv.emit('tv:back-to-lobby');
    const lobby = await state;

    const boltId = lobby.players.find(({ name }) => name === 'Bolt')!.id;
    assert.equal((await a.emitWithAck('tv:kick-player', boltId)).ok, false);
    const kicked = once(b, 'player:kicked');
    state = nextState(tv, (value) => value.players.length === 1);
    assert.equal((await tv.emitWithAck('tv:kick-player', boltId)).ok, true);
    await kicked;
    assert.deepEqual((await state).players.map(({ name }) => name), ['Ash']);
    assert.equal((await tv.emitWithAck('tv:kick-player', boltId)).ok, false);
    const rejoined = await b.emitWithAck('player:join', { roomCode: code, name: 'Bolt' });
    assert.equal(rejoined.ok, true, rejoined.error);
  } finally {
    sockets.forEach((socket) => socket.disconnect());
    await new Promise<void>((resolve, reject) => httpServer.close((error) => error ? reject(error) : resolve()));
  }
});

test('timed games preserve their remaining time while paused and resume the timer', async () => {
  const trivia = new TriviaRoyale(['a', 'b'], 'en', () => {});
  const games = [
    new DoodleDuel(['a', 'b', 'c'], 'en', () => {}),
    trivia,
    new ParanormalVillage(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], PARANORMAL_DEFAULT_SPECIALS, () => {}),
  ];
  try {
    for (const game of games) game.start();
    assert.equal(trivia.continueRules(1), null);
    for (const game of games) game.setPaused(true);
    const remaining = games.map((game) => game.view().endsInMs);
    await delay(180);
    assert.deepEqual(games.map((game) => game.view().endsInMs), remaining);
    for (const game of games) game.setPaused(false);
    await delay(120);
    for (let i = 0; i < games.length; i++) {
      const current = games[i].view().endsInMs;
      assert.ok(current !== null && remaining[i] !== null && current < remaining[i]);
    }
  } finally { games.forEach((game) => game.dispose()); }
});

test('a paused stage executes its original timeout only after resuming', async () => {
  const game = new DoodleDuel(['a', 'b', 'c'], 'en', () => {});
  let expired = false;
  try {
    game.start();
    Reflect.get(game, 'beginStage').call(game, 'p1-pick', 80, () => { expired = true; });
    game.setPaused(true);
    await delay(120);
    assert.equal(expired, false);
    game.setPaused(false);
    await delay(120);
    assert.equal(expired, true);
  } finally { game.dispose(); }
});

test('real-time race and turn clocks freeze without retaining movement input', async () => {
  const players = [{ id: 'a', name: 'Ash' }, { id: 'b', name: 'Bolt' }];
  const race = new Gunrunners(players, () => {});
  const tower = new TowerBlasters(players, { teamCount: 0, teams: {} }, () => {});
  try {
    race.start(); tower.start();
    race.setInput('a', { steer: 0, accelerate: true, brake: false, drift: false });
    tower.setInput('a', { move: 1, angle: 45, power: 50, weapon: 'launcher' });
    await delay(120);
    race.setPaused(true); tower.setPaused(true);
    const raceBefore = race.view();
    const towerBefore = tower.view();
    await delay(180);
    assert.equal(race.view().countdownMs, raceBefore.countdownMs);
    assert.equal(tower.view().remainingMs, towerBefore.remainingMs);
    assert.equal(tower.view().players[0].x, towerBefore.players[0].x);
    race.setPaused(false); tower.setPaused(false);
    await delay(120);
    assert.ok(race.view().countdownMs < raceBefore.countdownMs);
    assert.ok(tower.view().remainingMs < towerBefore.remainingMs);
    assert.equal(tower.view().players[0].x, towerBefore.players[0].x);
  } finally { race.dispose(); tower.dispose(); }
});

test('Trivia tower decay stops during pause and restarts on resume', async () => {
  const game = new TriviaRoyale(['a', 'b'], 'en', () => {});
  try {
    game.start();
    Reflect.set(game, 'act', 3);
    const scores = Reflect.get(game, 'scores') as Map<string, number>;
    scores.set('a', 1000); scores.set('b', 1000);
    Reflect.get(game, 'nextQuestion').call(game);
    game.setPaused(true);
    const score = scores.get('a')!;
    await delay(350);
    assert.equal(scores.get('a'), score);
    game.setPaused(false);
    await delay(320);
    assert.ok(scores.get('a')! < score);
  } finally { game.dispose(); }
});
