import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DoodleDuel } from '../src/games/doodle-duel.js';
import { TriviaRoyale } from '../src/games/trivia-royale.js';

test('the first correct Quick Draw guess ends the round and earns one point', () => {
  const game = new DoodleDuel(['a', 'b', 'c'], 'en', () => {});
  try {
    game.start();
    const drawer = game.view().drawerId;
    assert.ok(drawer);
    assert.equal(game.act(drawer, { type: 'pick-word', index: 0 }), null);
    const word = game.privateView(drawer)?.word;
    assert.ok(word);
    const guesser = ['a', 'b', 'c'].find((id) => id !== drawer);
    assert.ok(guesser);
    assert.equal(game.act(guesser, { type: 'guess', text: 'wrong answer' }), null);
    assert.equal(game.view().stage, 'p1-draw');
    assert.equal(game.act(guesser, { type: 'guess', text: word }), null);
    assert.equal(game.view().stage, 'p1-reveal');
    assert.equal(game.view().firstCorrectId, guesser);
    assert.equal(game.view().scores[guesser], 1);
  } finally { game.dispose(); }
});

test('only the drawer may erase in Quick Draw and eraser strokes are retained', () => {
  const game = new DoodleDuel(['a', 'b', 'c'], 'en', () => {});
  try {
    game.start();
    const drawer = game.view().drawerId;
    assert.ok(drawer);
    game.act(drawer, { type: 'pick-word', index: 0 });
    const guesser = ['a', 'b', 'c'].find((id) => id !== drawer);
    assert.ok(guesser);
    assert.ok(game.act(guesser, { type: 'stroke', points: [5, 5, 10, 10], tool: 'erase' }));
    assert.equal(game.act(drawer, { type: 'stroke', points: [5, 5, 10, 10], tool: 'erase' }), null);
    assert.equal(game.view().strokes[0].tool, 'erase');
    Reflect.get(game, 'startPhase2').call(game);
    const active = game.view().turnPlayerId;
    assert.ok(active);
    assert.equal(game.act(active, { type: 'stroke', points: [5, 5, 10, 10], tool: 'erase' }), 'Eraser is only available in Quick Draw.');
    assert.equal(game.view().stage, 'p2-draw');
  } finally { game.dispose(); }
});

test('Trivia Royale theme rounds contain six questions', () => {
  const game = new TriviaRoyale(['a', 'b'], 'en', () => {});
  try {
    game.start();
    assert.equal(game.vote('a', 0), null);
    assert.equal(game.vote('b', 0), null);
    assert.equal(game.view().totalQuestions, 6);
    assert.equal(Reflect.get(game, 'roundQueue').length, 5);
  } finally { game.dispose(); }
});
