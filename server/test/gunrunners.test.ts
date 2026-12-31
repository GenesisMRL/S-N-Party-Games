import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GUNRUNNERS_LAP_LENGTH, gunrunnersTrackBend, gunrunnersTrackTurn } from '../src/shared.js';
import { Gunrunners } from '../src/games/gunrunners.js';

const drivers = [{ id: 'a', name: 'Ash' }, { id: 'b', name: 'Bolt' }];
const neutral = { steer: 0, accelerate: false, brake: false, drift: false };

test('track bends repeat consistently on each lap', () => {
  for (const distance of [0, 500, 1770, 3599]) {
    assert.ok(Math.abs(gunrunnersTrackBend(distance) - gunrunnersTrackBend(distance + GUNRUNNERS_LAP_LENGTH)) < 1e-10);
    assert.ok(Math.abs(gunrunnersTrackTurn(distance) - gunrunnersTrackTurn(distance + GUNRUNNERS_LAP_LENGTH)) < 1e-10);
  }
});

test('countdown rewards a late launch, penalizes an early launch and expires stale input', () => {
  const game = new Gunrunners(drivers, () => {});
  for (let i = 0; i < 46; i++) {
    game.setInput('a', { ...neutral, accelerate: true });
    game.advance(50);
  }
  game.setInput('b', { ...neutral, accelerate: true });
  for (let i = 0; i < 14; i++) {
    game.setInput('a', { ...neutral, accelerate: true });
    game.setInput('b', { ...neutral, accelerate: true });
    game.advance(50);
  }
  assert.equal(game.view().racers[0].spinning, true);
  assert.equal(game.view().racers[1].boosting, true);
  game.advance(1000);
  const speed = game.view().racers[1].speed;
  game.advance(1000);
  assert.ok(game.view().racers[1].speed < speed);
});

test('drifting charges a boost on release, and recovery recenters without advancing', () => {
  const game = new Gunrunners(drivers, () => {});
  game.advance(3000);
  const [racer] = Reflect.get(game, 'racers');
  racer.speed = 130;
  for (let i = 0; i < 20; i++) {
    game.setInput('a', { steer: 1, accelerate: true, brake: false, drift: true });
    game.advance(50);
  }
  assert.ok(game.view().racers[0].driftCharge >= 700);
  game.setInput('a', { ...neutral, accelerate: true });
  game.advance(50);
  assert.equal(game.view().racers[0].boosting, true);
  const distance = racer.distance;
  assert.equal(game.act('a', 'recover'), null);
  assert.equal(racer.distance, distance);
  assert.equal(racer.lane, 0);
  assert.equal(racer.speed, 0);
});

test('pickups award one item and shields absorb a track hazard', () => {
  const game = new Gunrunners(drivers, () => {}, () => 0);
  game.advance(3000);
  const [racer] = Reflect.get(game, 'racers');
  racer.distance = 495;
  racer.lane = 0;
  racer.speed = 170;
  game.setInput('a', { ...neutral, accelerate: true });
  game.advance(50);
  assert.equal(game.view().racers[0].item, 'slick');
  assert.equal(game.view().pickups.find((pickup) => pickup.distance === 500 && pickup.lane === 0)?.available, false);
  racer.item = 'shield';
  assert.equal(game.act('a', 'item'), null);
  racer.distance = 935;
  racer.lane = -65;
  game.advance(50);
  assert.equal(game.view().racers[0].shielded, false);
  assert.equal(game.view().racers[0].spinning, false);
});

test('rockets hit opponents and invalid actions do not consume items', () => {
  const game = new Gunrunners(drivers, () => {});
  game.advance(3000);
  const [a, b] = Reflect.get(game, 'racers');
  a.item = 'rocket';
  a.distance = 200;
  b.distance = 250;
  a.lane = b.lane = 0;
  assert.equal(Reflect.apply(game.act, game, ['a', 'unknown']), 'Invalid action.');
  assert.equal(a.item, 'rocket');
  assert.equal(game.act('a', 'item'), null);
  game.advance(50);
  assert.equal(game.view().racers[1].spinning, true);
  assert.equal(game.view().rockets.length, 0);
  assert.equal(game.act('a', 'item'), 'No power-up available.');
});

test('braking from a stop reverses without advancing race progress', () => {
  const game = new Gunrunners(drivers, () => {});
  game.advance(3000);
  const [racer] = Reflect.get(game, 'racers');
  racer.distance = 100;
  for (let i = 0; i < 10; i++) {
    game.setInput('a', { ...neutral, brake: true });
    game.advance(50);
  }
  assert.ok(racer.speed < 0);
  assert.ok(racer.distance < 100);
});

test('collisions separate cars and trailing drivers receive catch-up items', () => {
  const game = new Gunrunners(drivers, () => {}, () => 0);
  game.advance(3000);
  const [a, b] = Reflect.get(game, 'racers');
  a.distance = 100;
  b.distance = 90;
  assert.equal(Reflect.apply(Reflect.get(game, 'drawItem'), game, [a]), 'slick');
  assert.equal(Reflect.apply(Reflect.get(game, 'drawItem'), game, [b]), 'nitro');
  a.lane = b.lane = 0;
  a.speed = b.speed = 100;
  game.advance(50);
  assert.ok(Math.abs(a.lane - b.lane) >= 28);
  assert.ok(a.speed < 100 && b.speed < 100);
});

test('cars can bump when they meet on opposite sides of the lap marker', () => {
  const game = new Gunrunners(drivers, () => {});
  game.advance(3000);
  const [a, b] = Reflect.get(game, 'racers');
  a.distance = GUNRUNNERS_LAP_LENGTH - 6;
  b.distance = 6;
  a.lane = b.lane = 0;
  a.speed = b.speed = 100;
  game.advance(50);
  assert.ok(a.lateralSpeed * b.lateralSpeed < 0);
  assert.ok(Math.abs(a.lane - b.lane) >= 28);
});

test('three laps finish in order and disconnected racers are marked DNF', () => {
  const game = new Gunrunners(drivers, () => {});
  game.advance(3000);
  const [a] = Reflect.get(game, 'racers');
  a.distance = GUNRUNNERS_LAP_LENGTH * 3 - 5;
  a.speed = 160;
  game.setInput('a', { ...neutral, accelerate: true });
  game.advance(50);
  assert.notEqual(game.view().racers[0].finishedAt, null);
  assert.equal(game.view().stage, 'racing');
  game.removePlayer('b');
  const view = game.view();
  assert.equal(view.stage, 'finished');
  assert.equal(view.racers[0].position, 1);
  assert.equal(view.racers[1].dnf, true);
});

test('unfinished racers are marked DNF after the finish grace period', () => {
  const game = new Gunrunners(drivers, () => {});
  game.advance(3000);
  const [a] = Reflect.get(game, 'racers');
  a.distance = GUNRUNNERS_LAP_LENGTH * 3 - 1;
  a.speed = 170;
  game.advance(50);
  game.advance(45_000);
  assert.equal(game.view().stage, 'finished');
  assert.equal(game.view().racers[1].dnf, true);
});
