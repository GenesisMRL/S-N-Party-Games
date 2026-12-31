import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOWER_CELL, TOWER_HEIGHT, TOWER_WIDTH } from '../src/shared.js';
import { fitTowerCamera } from '../../client/src/games/tower-camera.js';

test('the Tower Blasters camera zooms in for a close shot and keeps distant or high targets in frame', () => {
  const pairs = [
    [{ x: 45, y: 432 }, { x: 252, y: 440 }],
    [{ x: 45, y: 432 }, { x: 1500, y: 306 }],
    [{ x: 1555, y: 550 }, { x: 1550, y: -290 }],
  ];
  assert.ok(fitTowerCamera(pairs[0]).scale > 1);
  for (const pair of pairs) {
    const camera = fitTowerCamera(pair);
    for (const point of pair) {
      const x = (point.x - camera.x) * camera.scale;
      const y = (point.y - camera.y) * camera.scale;
      assert.ok(x >= 0 && x <= TOWER_WIDTH * TOWER_CELL);
      assert.ok(y >= 0 && y <= TOWER_HEIGHT * TOWER_CELL);
    }
  }
});
