import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { GAMES, REACTION_RACE_DISTANCE } from '../src/shared.js';
import {
  COMPENSATION_TOLERANCE_MS, FALSE_START_PENALTY, MAX_COMPENSATION_MS, REACTION_WINDOW_MS, ReactionClock, ReactionRace,
} from '../src/games/reaction-race.js';

const players = [{ id: 'a', name: 'Ash' }, { id: 'b', name: 'Bolt' }];
const call = (game: ReactionRace, method: 'showSignal' | 'beginRound') => Reflect.get(game, method).call(game);

test('faster reactions travel further and false starts lock the racer out', () => {
  let now = 1000;
  const game = new ReactionRace(players, () => {}, () => 0, () => now);
  try {
    game.start();
    call(game, 'showSignal');
    now += 100;
    assert.equal(game.press('a', 1), null);
    now += 1100;
    assert.equal(game.press('b', 1), null);
    const first = game.view();
    assert.equal(first.stage, 'result');
    assert.ok(first.racers[0].distance > first.racers[1].distance);
    assert.equal(first.racers[0].reactionMs, 100);
    call(game, 'beginRound');
    assert.equal(game.press('a', 2), null);
    const afterEarly = game.view().racers[0];
    assert.equal(afterEarly.status, 'early');
    assert.equal(afterEarly.distance, first.racers[0].distance - FALSE_START_PENALTY);
    assert.ok(game.press('a', 2));
    call(game, 'showSignal');
    assert.equal(game.press('b', 2), null);
    assert.equal(game.view().racers[1].status, 'reacted');
    assert.equal(game.view().stage, 'result');
    assert.ok(game.press('b', 1));
  } finally { game.dispose(); }
});

test('late reactions miss and scores never go below zero', () => {
  let now = 0;
  const game = new ReactionRace(players, () => {}, () => 0, () => now);
  try {
    game.start();
    game.press('a', 1);
    assert.equal(game.view().racers[0].distance, 0);
    call(game, 'showSignal');
    now += REACTION_WINDOW_MS;
    assert.equal(game.press('b', 1), 'Too late for this prompt.');
    assert.equal(game.view().racers[1].status, 'missed');
    assert.equal(game.view().stage, 'result');
  } finally { game.dispose(); }
});

test('four scenarios rotate and the first racer across the line wins', () => {
  const game = new ReactionRace(players, () => {}, () => 0, () => 0);
  try {
    game.start();
    const scenarios = new Set<string>();
    while (game.view().stage !== 'finished' && game.view().round <= 10) {
      const state = game.view();
      scenarios.add(state.scenario);
      assert.equal(game.press('b', state.round), null);
      call(game, 'showSignal');
      assert.equal(game.press('a', state.round), null);
      if (game.view().stage !== 'finished') call(game, 'beginRound');
    }
    assert.deepEqual([...scenarios], ['start', 'brake', 'shift', 'dodge']);
    assert.equal(game.view().winnerId, 'a');
    assert.equal(game.view().racers[0].distance, REACTION_RACE_DISTANCE);
    assert.ok(game.press('b', game.view().round));
  } finally { game.dispose(); }
});

test('pause excludes elapsed time from reactions and freezes the scheduled cue', async () => {
  let now = 1000;
  const game = new ReactionRace(players, () => {}, () => 0, () => now);
  let fired = false;
  try {
    game.start();
    Reflect.get(game, 'schedule').call(game, 80, () => { fired = true; });
    game.setPaused(true);
    await delay(120);
    assert.equal(fired, false);
    game.setPaused(false);
    await delay(120);
    assert.equal(fired, true);
    call(game, 'showSignal');
    now += 100;
    game.setPaused(true);
    now += 5000;
    assert.equal(game.press('a', 1), 'Game is paused.');
    game.setPaused(false);
    now += 150;
    assert.equal(game.press('a', 1), null);
    assert.equal(game.view().racers[0].reactionMs, 250);
  } finally { game.dispose(); }
});

test('disconnected racers no longer block a prompt or leave a race running empty', () => {
  const game = new ReactionRace(players, () => {}, () => 0, () => 0);
  try {
    game.start();
    game.press('b', 1);
    call(game, 'showSignal');
    game.removePlayer('a');
    assert.equal(game.view().stage, 'result');
    game.removePlayer('b');
    assert.equal(game.view().stage, 'finished');
    assert.equal(game.view().winnerId, null);
  } finally { game.dispose(); }
});

test('latency compensation ranks a faster tap on a slower network ahead', () => {
  let now = 1000;
  const game = new ReactionRace(players, () => {}, () => 0, () => now);
  try {
    game.start();
    call(game, 'showSignal');
    const signalAt = now;
    // Bolt taps at +200ms on a fast link and arrives at +210ms.
    now = signalAt + 210;
    assert.equal(game.press('b', 1, signalAt + 200, 50), null);
    // Ash tapped first at +100ms but a 170ms uplink delivers it at +270ms.
    now = signalAt + 270;
    assert.equal(game.press('a', 1, signalAt + 100, 180), null);
    const [ash, bolt] = game.view().racers;
    assert.equal(ash.reactionMs, 100);
    assert.equal(bolt.reactionMs, 200);
    assert.ok(ash.movement > bolt.movement);
  } finally { game.dispose(); }
});

test('press time claims are clamped to the allowance and the hard cap; missing claims use arrival', () => {
  let now = 1000;
  const game = new ReactionRace([...players, { id: 'c', name: 'Cruz' }, { id: 'd', name: 'Dash' }], () => {}, () => 0, () => now);
  try {
    game.start();
    call(game, 'showSignal');
    const signalAt = now;
    now = signalAt + 500;
    assert.equal(game.press('a', 1, signalAt + 10, 60), null);
    assert.equal(game.press('b', 1, signalAt + 10, 10_000), null);
    assert.equal(game.press('c', 1, undefined, 150), null);
    assert.equal(game.press('d', 1, signalAt + 900, 150), null);
    assert.deepEqual(game.view().racers.map((racer) => racer.reactionMs), [440, 500 - MAX_COMPENSATION_MS, 500, 500]);
  } finally { game.dispose(); }
});

test('false starts use the compensated press time', () => {
  let now = 1000;
  const game = new ReactionRace(players, () => {}, () => 0, () => now);
  try {
    game.start();
    call(game, 'showSignal');
    const signalAt = now;
    now = signalAt + 40;
    // Arrived after the cue opened, but the tap happened before it.
    assert.equal(game.press('a', 1, signalAt - 30, 100), null);
    assert.equal(game.view().racers[0].status, 'early');
    assert.equal(game.view().racers[0].reactionMs, null);
    // Without a claim, the same arrival counts as a reaction.
    assert.equal(game.press('b', 1), null);
    assert.equal(game.view().racers[1].reactionMs, 40);
  } finally { game.dispose(); }
});

test('compensated presses arriving just after the window still count', () => {
  let now = 1000;
  const game = new ReactionRace(players, () => {}, () => 0, () => now);
  try {
    game.start();
    call(game, 'showSignal');
    const signalAt = now;
    now = signalAt + REACTION_WINDOW_MS + 50;
    assert.equal(game.press('a', 1, signalAt + REACTION_WINDOW_MS - 80, 150), null);
    assert.equal(game.view().racers[0].reactionMs, REACTION_WINDOW_MS - 80);
    assert.equal(game.press('b', 1, signalAt + REACTION_WINDOW_MS - 80, 0), 'Too late for this prompt.');
    assert.equal(game.view().stage, 'result');
  } finally { game.dispose(); }
});

test('clock sync measures round trips on the server between back-to-back pings', () => {
  let now = 0;
  const clock = new ReactionClock(() => now);
  assert.equal(clock.sync(), 0);
  assert.equal(clock.compensationMs(), 0);
  now = 80; clock.sync();
  now = 140; clock.sync();
  assert.equal(clock.rttEstimate(), 60);
  assert.equal(clock.compensationMs(), 60 + COMPENSATION_TOLERANCE_MS);
  now = 10_000; clock.sync();
  assert.equal(clock.rttEstimate(), 60);
  now = 10_900; clock.sync();
  now = 11_800; clock.sync();
  const slow = new ReactionClock(() => now);
  slow.sync(); now += 900; slow.sync();
  assert.equal(slow.compensationMs(), MAX_COMPENSATION_MS);
});

test('every game description has a Portuguese translation', () => {
  for (const game of GAMES) {
    assert.ok(game.description.pt.trim(), game.id);
    assert.notEqual(game.description.pt, game.description.en, game.id);
  }
});
