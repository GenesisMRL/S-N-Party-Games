import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OrthographicCamera, Vector3 } from 'three';
import { fitArenaCamera } from '../../client/src/games/DeadshiftArena.js';

test('the arena camera keeps spread-out players and their labels in view at different aspect ratios', () => {
  const positions = [{ x: -850, y: 450 }, { x: 1750, y: 450 }, { x: 450, y: -850 }, { x: 450, y: 1750 }];
  for (const aspect of [0.25, 0.5625, 1, 16 / 9, 4]) {
    const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 10000);
    fitArenaCamera(camera, positions, { x: 450, y: 450 }, aspect);
    for (const player of positions) for (const height of [0, 79]) {
      const point = new Vector3(player.x, height, player.y).project(camera);
      assert.ok(Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && Math.abs(point.z) <= 1, `player outside view at aspect ${aspect}`);
    }
  }
});
