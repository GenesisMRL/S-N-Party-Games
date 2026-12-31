import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOWER_CELL, TOWER_GRAVITY, TOWER_HEIGHT, TOWER_TURN_MS, TOWER_WIDTH, towerSetupValid, towerShotSpeed } from '../src/shared.js';
import { TowerBlasters } from '../src/games/tower-blasters.js';

const players = [{ id: 'a', name: 'Ash' }, { id: 'b', name: 'Bolt' }, { id: 'c', name: 'Cinder' }];
const shot = { move: 0, angle: 45, power: 70, weapon: 'launcher' as const };

test('a full-power shot can cross the two-player spawn distance on flat ground', () => {
  const maximumRange = towerShotSpeed(100) ** 2 / TOWER_GRAVITY;
  assert.ok(maximumRange >= (TOWER_WIDTH - 9) * TOWER_CELL);
});

test('a generated map accommodates twenty players with distinct spawn positions', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, name: `Player ${i}` }));
  const game = new TowerBlasters(many, { teamCount: 0, teams: {} }, () => {});
  const view = game.view();
  assert.equal(new Set(view.players.map((player) => player.x)).size, 20);
  assert.equal(view.players.filter((player) => player.alive).length, 20);
  assert.equal(view.coins.length, 16);
});

test('team setup requires all players assigned and every team occupied', () => {
  assert.equal(towerSetupValid({ teamCount: 0, teams: {} }, ['a', 'b']), true);
  assert.equal(towerSetupValid({ teamCount: 2, teams: { a: 0, b: 0 } }, ['a', 'b']), false);
  assert.equal(towerSetupValid({ teamCount: 2, teams: { a: 0, b: 1 } }, ['a', 'b']), true);
  assert.equal(towerSetupValid({ teamCount: 2, teams: { a: 0, b: 2 } }, ['a', 'b']), false);
});

test('turns time out and only the active player can move or shoot', () => {
  const game = new TowerBlasters(players, { teamCount: 0, teams: {} }, () => {}, () => .5);
  assert.equal(game.view().activeId, 'a');
  assert.equal(game.fire('b', shot), 'It is not your turn.');
  const x = game.view().players[1].x;
  game.setInput('b', { ...shot, move: 1 });
  game.advance(500);
  assert.equal(game.view().players[1].x, x);
  game.advance(19_499);
  assert.equal(game.view().activeId, 'a');
  assert.equal(game.view().remainingMs, 1);
  game.advance(1);
  assert.equal(game.view().activeId, 'b');
  assert.equal(game.view().remainingMs, TOWER_TURN_MS);
});

test('each fighter regains their own angle and power on their next turn', () => {
  const game = new TowerBlasters(players.slice(0, 2), { teamCount: 0, teams: {} }, () => {}, () => .5);
  game.setInput('a', { ...shot, angle: 126, power: 88 });
  game.advance(TOWER_TURN_MS);
  assert.deepEqual(game.view().aim, { angle: 45, power: 70, weapon: 'launcher' });
  game.setInput('b', { ...shot, angle: 32, power: 57 });
  game.advance(TOWER_TURN_MS);
  assert.deepEqual(game.view().aim, { angle: 126, power: 88, weapon: 'launcher' });
});

test('generated caves have air between solid roof and floor cells, and fighters spawn in air', () => {
  const game = new TowerBlasters(players, { teamCount: 0, teams: {} }, () => {}, () => .5);
  const view = game.view();
  const bytes = Buffer.from(view.terrain, 'base64');
  const solid = (x: number, y: number) => {
    const index = y * TOWER_WIDTH + x;
    return !!(bytes[index >> 3] & (1 << (index & 7)));
  };
  assert.ok(Array.from({ length: TOWER_WIDTH }, (_, x) =>
    Array.from({ length: TOWER_HEIGHT }, (_, y) => solid(x, y) ? '#' : '.').join('')
  ).some((column) => /#\.{3,}#/.test(column)));
  for (const { x, y } of view.players) {
    assert.equal(solid(Math.floor(x / TOWER_CELL), Math.floor(y / TOWER_CELL)), false);
  }
});

test('shots destroy terrain and progress to the next turn after resolving', () => {
  const game = new TowerBlasters(players, { teamCount: 0, teams: {} }, () => {}, () => .5);
  const before = game.view().terrain;
  assert.equal(game.fire('a', { ...shot, angle: 0 }), null);
  assert.equal(game.fire('a', shot), 'It is not your turn.');
  game.advance(10_000);
  assert.notEqual(game.view().terrain, before);
  assert.equal(game.view().stage, 'turn');
  assert.equal(game.view().activeId, 'b');
});

test('team members share coins and purchases are validated', () => {
  const setup = { teamCount: 2 as const, teams: { a: 0, b: 0, c: 1 } };
  const game = new TowerBlasters(players, setup, () => {}, () => .5);
  assert.equal(game.buy('b', 'grenade'), null);
  assert.equal(game.view().players[0].coins, 10);
  assert.equal(game.view().players[1].coins, 10);
  assert.equal(game.view().players[2].coins, 30);
  assert.equal(game.view().players[1].inventory.grenade, 1);
  assert.equal(game.buy('a', 'heavy'), 'Not enough coins.');
  assert.equal(game.buy('c', 'heal'), 'Health is already full.');
  assert.equal(Reflect.apply(game.buy, game, ['c', 'invalid']), 'Invalid item.');
});

test('kills reward the attacker and only the last team wins', () => {
  const setup = { teamCount: 2 as const, teams: { a: 0, b: 0, c: 1 } };
  const game = new TowerBlasters(players, setup, () => {}, () => .5);
  const fighters = Reflect.get(game, 'players');
  Reflect.apply(Reflect.get(game, 'damage'), game, [fighters[2], 100, 'a']);
  assert.equal(game.view().players[0].coins, 60);
  assert.equal(game.view().players[1].coins, 60);
  game.advance(50);
  assert.equal(game.view().stage, 'finished');
  assert.deepEqual(game.view().winnerIds, ['a', 'b']);
});

test('simultaneous elimination resolves as a draw after terrain settles', () => {
  const game = new TowerBlasters(players.slice(0, 2), { teamCount: 0, teams: {} }, () => {}, () => .5);
  const fighters = Reflect.get(game, 'players');
  fighters[0].health = 1;
  fighters[1].health = 1;
  fighters[1].x = fighters[0].x + 5;
  fighters[1].y = fighters[0].y;
  Reflect.apply(Reflect.get(game, 'explode'), game, [{ x: fighters[0].x, y: fighters[0].y, weapon: 'heavy', owner: 'a' }]);
  game.advance(1000);
  assert.equal(game.view().stage, 'finished');
  assert.deepEqual(game.view().winnerIds, []);
});

test('jumping is limited to the active grounded player', () => {
  const game = new TowerBlasters(players, { teamCount: 0, teams: {} }, () => {}, () => .5);
  assert.equal(game.jump('b'), 'It is not your turn.');
  assert.equal(game.jump('a'), null);
  assert.equal(game.jump('a'), 'You cannot jump in midair.');
  const initialY = game.view().players[0].y;
  const initialX = game.view().players[0].x;
  game.setInput('a', { ...shot, move: 1 });
  game.advance(100);
  assert.ok(game.view().players[0].y < initialY);
  assert.ok(game.view().players[0].x > initialX);
});

test('explosions knock nearby survivors away from the blast', () => {
  const game = new TowerBlasters(players, { teamCount: 0, teams: {} }, () => {}, () => .5);
  const [fighter] = Reflect.get(game, 'players');
  const initialX = fighter.x;
  Reflect.apply(Reflect.get(game, 'explode'), game, [{ x: fighter.x - 20, y: fighter.y, weapon: 'launcher', owner: 'b' }]);
  game.advance(300);
  assert.ok(fighter.x > initialX);
  assert.ok(fighter.health < 100);
});
