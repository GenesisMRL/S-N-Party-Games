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

test('the Doodle Duel vote tally only becomes public when the vote resolves', () => {
  const game = new DoodleDuel(['a', 'b', 'c'], 'en', () => {});
  try {
    game.start();
    Reflect.get(game, 'startPhase2').call(game);
    Reflect.get(game, 'startVote').call(game);
    assert.equal(game.act('b', { type: 'vote', targetId: 'a' }), null);
    assert.equal(game.act('c', { type: 'vote', targetId: 'a' }), null);
    assert.equal(game.view().tally, null);
    assert.equal(game.act('a', { type: 'vote', targetId: null }), null);
    const reveal = game.view();
    assert.equal(reveal.stage, 'p2-eject');
    assert.deepEqual(reveal.tally, { a: 2, b: 0, c: 0 });
    assert.equal(reveal.ejected?.playerId, 'a');
    assert.deepEqual(reveal.impostorIds, []);
  } finally { game.dispose(); }
});

test('Trivia Royale theme rounds contain six questions', () => {
  const game = new TriviaRoyale(['a', 'b'], 'en', () => {});
  try {
    game.start();
    assert.equal(game.continueRules(1), null);
    assert.equal(game.vote('a', 0), null);
    assert.equal(game.vote('b', 0), null);
    assert.equal(game.view().totalQuestions, 6);
    assert.equal(Reflect.get(game, 'roundQueue').length, 5);
  } finally { game.dispose(); }
});

test('all Trivia acts wait at untimed rules and the final act opens a ten-second question', () => {
  const game = new TriviaRoyale(['a', 'b'], 'en', () => {});
  const next = () => Reflect.get(game, 'afterReveal').call(game);
  const checkRules = (act: 1 | 2 | 3) => {
    const view = game.view();
    assert.equal(view.act, act);
    assert.equal(view.stage, 'rules');
    assert.equal(view.endsInMs, null);
    assert.equal(view.question, null);
    assert.equal(view.reveal, null);
    assert.ok(game.answer('a', 0));
    assert.equal(game.continueRules(act), null);
    assert.ok(game.continueRules(act));
  };
  try {
    game.start();
    checkRules(1);
    for (let round = 0; round < 3; round++) {
      game.vote('a', 0);
      game.vote('b', 0);
      for (let i = 0; i < 6; i++) next();
    }
    checkRules(2);
    assert.equal(game.view().stage, 'bet');
    for (let i = 0; i < 6; i++) next();
    checkRules(3);
    const question = game.view();
    assert.equal(question.stage, 'question');
    assert.ok(question.endsInMs !== null && question.endsInMs > 9900 && question.endsInMs <= 10_000);
    assert.equal(game.answer('a', 0), null);
    assert.equal(game.view().stage, 'question');
  } finally { game.dispose(); }
});

test('Trivia reveals the first correct player only after a question closes', () => {
  const game = new TriviaRoyale(['a', 'b', 'c'], 'en', () => {});
  try {
    game.start();
    game.continueRules(1);
    for (const id of ['a', 'b', 'c']) game.vote(id, 0);
    const correct = Reflect.get(game, 'question').correctIndex;
    game.answer('a', (correct + 1) % 4);
    game.answer('c', correct);
    assert.equal(game.view().reveal, null);
    game.answer('b', correct);
    assert.equal(game.view().reveal?.firstCorrectId, 'c');
  } finally { game.dispose(); }
});

test('Trivia Act 3 towers use fixed blocks so a tower can fall and the game ends', () => {
  const game = new TriviaRoyale(['a', 'b'], 'en', () => {});
  const scores = Reflect.get(game, 'scores') as Map<string, number>;
  try {
    game.start();
    scores.set('a', 300); scores.set('b', 0);
    Reflect.get(game, 'showRules').call(game, 3);
    assert.deepEqual(game.view().scores, { a: 100, b: 40 });
    game.continueRules(3);
    const view = game.view();
    assert.equal(view.stage, 'question');
    assert.equal(view.translations.en.question?.choices.length, 4);
    assert.equal(view.translations.pt.question?.choices.length, 4);
    const wrong = (Reflect.get(game, 'question').correctIndex + 1) % 4;
    scores.set('b', 5);
    game.answer('a', wrong);
    game.answer('b', wrong);
    assert.ok(scores.get('a')! <= 90 && scores.get('a')! > 85);
    assert.equal(scores.get('b'), 0);
    Reflect.get(game, 'afterReveal').call(game);
    assert.equal(game.view().stage, 'finished');
    assert.deepEqual(game.view().winnerIds, ['a']);
  } finally { game.dispose(); }
});
