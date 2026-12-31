import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { GAMES, REACTION_RACE_DISTANCE } from '../src/shared.js';
import { FALSE_START_PENALTY, REACTION_WINDOW_MS, ReactionRace } from '../src/games/reaction-race.js';

const players = [{ id: 'a', name: 'Ash' }, { id: 'b', name: 'Bolt' }];
const call = (game: ReactionRace, method: 'showSignal' | 'beginRound') => Reflect.get(game, method).call(game);

test('faster reactions travel further and false starts lock the racer out', () => {
  let now = 1000;
  const game = new ReactionRace(players, () => {}, () => 0, () => now);
  try {
    game.start();
    call(game, 'showSignal');
    now += 100;
    assert.equal(game.press('a', 1, true), null);
    now += 1100;
    assert.equal(game.press('b', 1, true), null);
    const first = game.view();
    assert.equal(first.stage, 'result');
    assert.ok(first.racers[0].distance > first.racers[1].distance);
    assert.equal(first.racers[0].reactionMs, 100);
    call(game, 'beginRound');
    assert.equal(game.press('a', 2, true), null);
    const afterEarly = game.view().racers[0];
    assert.equal(afterEarly.status, 'early');
    assert.equal(afterEarly.distance, first.racers[0].distance - FALSE_START_PENALTY);
    assert.ok(game.press('a', 2, true));
    call(game, 'showSignal');
    assert.equal(game.press('b', 2, false), null);
    assert.equal(game.view().racers[1].status, 'early');
    assert.equal(game.view().stage, 'result');
    assert.ok(game.press('b', 1, true));
  } finally { game.dispose(); }
});

test('late reactions miss and scores never go below zero', () => {
  let now = 0;
  const game = new ReactionRace(players, () => {}, () => 0, () => now);
  try {
    game.start();
    game.press('a', 1, false);
    assert.equal(game.view().racers[0].distance, 0);
    call(game, 'showSignal');
    now += REACTION_WINDOW_MS;
    assert.equal(game.press('b', 1, true), 'Too late for this prompt.');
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
      assert.equal(game.press('b', state.round, false), null);
      call(game, 'showSignal');
      assert.equal(game.press('a', state.round, true), null);
      if (game.view().stage !== 'finished') call(game, 'beginRound');
    }
    assert.deepEqual([...scenarios], ['start', 'brake', 'shift', 'dodge']);
    assert.equal(game.view().winnerId, 'a');
    assert.equal(game.view().racers[0].distance, REACTION_RACE_DISTANCE);
    assert.ok(game.press('b', game.view().round, true));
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
    assert.equal(game.press('a', 1, true), 'Game is paused.');
    game.setPaused(false);
    now += 150;
    assert.equal(game.press('a', 1, true), null);
    assert.equal(game.view().racers[0].reactionMs, 250);
  } finally { game.dispose(); }
});

test('disconnected racers no longer block a prompt or leave a race running empty', () => {
  const game = new ReactionRace(players, () => {}, () => 0, () => 0);
  try {
    game.start();
    game.press('b', 1, false);
    call(game, 'showSignal');
    game.removePlayer('a');
    assert.equal(game.view().stage, 'result');
    game.removePlayer('b');
    assert.equal(game.view().stage, 'finished');
    assert.equal(game.view().winnerId, null);
  } finally { game.dispose(); }
});

test('every game description has a Portuguese translation', () => {
  for (const game of GAMES) {
    assert.ok(game.description.pt.trim(), game.id);
    assert.notEqual(game.description.pt, game.description.en, game.id);
  }
});
