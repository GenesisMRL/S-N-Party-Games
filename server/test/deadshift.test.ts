import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

const directory = mkdtempSync(path.join(os.tmpdir(), 'deadshift-test-'));
const leaderboardPath = path.join(directory, 'leaderboard.json');
process.env.DEADSHIFT_LEADERBOARD_PATH = leaderboardPath;
const { DeadShift } = await import('../src/games/deadshift.js');
const { readDeadshiftLeaderboard, saveDeadshiftScore } = await import('../src/games/deadshift-leaderboard.js');

after(() => rmSync(directory, { recursive: true, force: true }));

test('controls expire and movement cannot cross locked map boundaries', () => {
  const game = new DeadShift(['p1', 'p2'], 'Test', () => {});
  const initialX = game.view().players[0].x;
  game.setInput('p1', { moveX: 1, moveY: 0, aimX: 0, aimY: 0 });
  game.advance(100);
  const moved = game.view().players[0].x;
  assert.ok(moved > initialX);
  game.advance(501);
  assert.equal(game.view().players[0].x, moved);
  for (let i = 0; i < 80; i++) {
    game.setInput('p1', { moveX: 1, moveY: 0, aimX: 0, aimY: 0 });
    game.advance(50);
  }
  assert.ok(game.view().players[0].x <= 886);
  game.dispose();
});

test('purchases validate ownership, costs, and map sections', () => {
  const game = new DeadShift(['p1', 'p2'], 'Test', () => {});
  assert.equal(game.act('p1', { type: 'buy-weapon', weapon: 'shotgun' }), 'Not enough money.');
  assert.equal(game.act('p1', { type: 'equip', weapon: 'shotgun' }), 'You do not own this weapon.');
  assert.equal(game.act('p1', { type: 'open', sectionId: 'depot' }), 'Move closer to the gate.');
  assert.equal(game.act('p1', { type: 'open', sectionId: 'yard' }), 'Section cannot be opened.');
  const players = Reflect.get(game, 'players');
  players[0].x = 44;
  assert.equal(game.act('p1', { type: 'open', sectionId: 'depot' }), 'Not enough money.');
  players[0].money = 3000;
  assert.equal(game.act('p1', { type: 'open', sectionId: 'depot' }), null);
  assert.ok(game.view().openSections.includes('depot'));
  assert.equal(game.act('p1', { type: 'buy-weapon', weapon: 'shotgun' }), null);
  assert.equal(game.act('p1', { type: 'upgrade', upgrade: 'damage' }), null);
  assert.equal(game.view().players[0].upgrades.shotgun.damage, 1);
  assert.equal(game.act('p1', { type: 'buy-weapon', weapon: 'shotgun' }), 'You already own this weapon.');
  assert.equal(game.act('p1', { type: 'equip', weapon: 'pistol' }), null);
  assert.equal(game.view().players[0].reloading, true);
  assert.equal(game.act('p1', { type: 'equip', weapon: 'shotgun' }), null);
  assert.equal(game.view().players[0].reloading, true);
  game.dispose();
});

test('a cleared wave respawns downed players without their weapons or upgrades after a 30-second break', () => {
  const game = new DeadShift(['p1', 'p2'], 'Test', () => {});
  const players = Reflect.get(game, 'players');
  players[0].money = 3000;
  game.act('p1', { type: 'buy-weapon', weapon: 'shotgun' });
  game.act('p1', { type: 'upgrade', upgrade: 'damage' });
  players[0].health = 0;
  players[0].alive = false;
  Reflect.set(game, 'remaining', 0);
  Reflect.get(game, 'enemies').push({ id: 100, type: 'walker', x: players[1].x + 80, y: players[1].y, health: 1, maxHealth: 65, nextAttack: 0 });
  assert.equal(game.act('p2', { type: 'grenade' }), null);
  game.advance(50);
  const cleared = game.view();
  assert.equal(cleared.stage, 'break');
  assert.equal(cleared.roundsSurvived, 1);
  assert.equal(cleared.breakMs, 30_000);
  assert.equal(cleared.players[0].alive, true);
  assert.deepEqual(cleared.players[0].weapons, ['pistol']);
  assert.equal(cleared.players[0].upgrades.shotgun.damage, 0);
  game.advance(29_999);
  assert.equal(game.view().stage, 'break');
  game.advance(1);
  assert.equal(game.view().stage, 'wave');
  assert.equal(game.view().round, 2);
  game.dispose();
});

test('a team wipe ends the game and writes its score', async () => {
  const game = new DeadShift(['p1', 'p2'], 'Fallen', () => {});
  const players = Reflect.get(game, 'players');
  for (const player of players) player.health = 1;
  const enemies = Reflect.get(game, 'enemies');
  enemies.push(
    { id: 100, type: 'walker', x: players[0].x, y: players[0].y, health: 65, maxHealth: 65, nextAttack: 0 },
    { id: 101, type: 'walker', x: players[1].x, y: players[1].y, health: 65, maxHealth: 65, nextAttack: 0 },
  );
  game.advance(50);
  assert.equal(game.view().stage, 'finished');
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal((await readDeadshiftLeaderboard())[0].team, 'Fallen');
  game.dispose();
});

test('enemies navigate between opened sections through the connecting area', () => {
  const game = new DeadShift(['p1', 'p2'], 'Test', () => {});
  const players = Reflect.get(game, 'players');
  for (const player of players) { player.x = 450; player.y = -450; }
  const open = Reflect.get(game, 'open');
  open.add('depot');
  open.add('streets');
  Reflect.set(game, 'nextSpawn', Infinity);
  Reflect.get(game, 'enemies').push({ id: 100, type: 'walker', x: -450, y: 450, health: 65, maxHealth: 65, nextAttack: 0 });
  for (let i = 0; i < 1200 && game.view().players[0].health === 100; i++) game.advance(50);
  assert.ok(game.view().players[0].health < 100);
  game.dispose();
});

test('fast bullets hit enemies along their path', () => {
  const game = new DeadShift(['p1', 'p2'], 'Test', () => {});
  Reflect.set(game, 'nextSpawn', Infinity);
  Reflect.get(game, 'enemies').push({ id: 100, type: 'runner', x: 135, y: 100, health: 10, maxHealth: 48, nextAttack: 0 });
  Reflect.get(game, 'bullets').push({ id: 101, x: 100, y: 100, dx: 720, dy: 0, damage: 20, owner: 'p1', life: 1000 });
  game.advance(100);
  assert.equal(game.view().kills, 1);
  assert.equal(game.view().players[0].money, 270);
  assert.equal(game.view().impacts[0].kind, 'blood');
  game.dispose();
});

test('street cover blocks movement and fast shots, and causes a spark instead of damaging an enemy behind it', () => {
  const game = new DeadShift(['p1', 'p2'], 'Cover', () => {});
  Reflect.set(game, 'nextSpawn', Infinity);
  const players = Reflect.get(game, 'players');
  players[0].x = 132;
  players[0].y = 215;
  game.setInput('p1', { moveX: 1, moveY: 0, aimX: 1, aimY: 0 });
  Reflect.get(game, 'enemies').push({ id: 100, type: 'walker', x: 310, y: 215, health: 65, maxHealth: 65, nextAttack: 0 });
  for (let i = 0; i < 4; i++) game.advance(50);
  const view = game.view();
  assert.ok(view.players[0].x <= 136);
  assert.equal(view.enemies[0].health, 65);
  assert.ok(view.impacts.some(({ kind }) => kind === 'spark'));
  game.dispose();
});

test('leaderboard persists and ranks by rounds then kills; corrupt files are not overwritten', async () => {
  writeFileSync(leaderboardPath, '[]');
  await Promise.all([
    saveDeadshiftScore({ team: 'Alpha', map: 'Quarantine District', rounds: 3, kills: 12 }),
    saveDeadshiftScore({ team: 'Bravo', map: 'Quarantine District', rounds: 3, kills: 15 }),
    saveDeadshiftScore({ team: 'Charlie', map: 'Quarantine District', rounds: 4, kills: 2 }),
  ]);
  assert.deepEqual((await readDeadshiftLeaderboard()).map((entry) => entry.team), ['Charlie', 'Bravo', 'Alpha']);
  writeFileSync(leaderboardPath, '{invalid');
  await assert.rejects(saveDeadshiftScore({ team: 'Test', map: 'Map', rounds: 1, kills: 1 }));
  assert.equal(readFileSync(leaderboardPath, 'utf8'), '{invalid');
});
