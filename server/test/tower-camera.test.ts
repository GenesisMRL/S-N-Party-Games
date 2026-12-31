import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { TOWER_CELL, TOWER_HEIGHT, TOWER_WIDTH } from '../src/shared.js';
import { fitTowerCamera } from '../../client/src/games/tower-camera.js';
import { buildTerrainRelief } from '../../client/src/games/tower-diorama.js';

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

test('rock relief removes a destroyed cell without shifting the collision face', () => {
  const cells = Buffer.alloc(TOWER_WIDTH * TOWER_HEIGHT / 8);
  const first = 30 * TOWER_WIDTH + 20;
  cells[first >> 3] = 3 << (first & 7);
  const material = new MeshBasicMaterial({ side: DoubleSide });
  const terrain = new Mesh(buildTerrainRelief(cells.toString('latin1'), false), material);
  function faceDepth(column: number) {
    const ray = new Raycaster(new Vector3((column + .5) * TOWER_CELL, -30.5 * TOWER_CELL, 100), new Vector3(0, 0, -1));
    return ray.intersectObject(terrain)[0]?.point.z;
  }
  try {
    assert.equal(faceDepth(20), 0);
    cells[first >> 3] &= ~(1 << (first & 7));
    terrain.geometry.dispose();
    terrain.geometry = buildTerrainRelief(cells.toString('latin1'), false);
    assert.equal(faceDepth(20), undefined);
    assert.equal(faceDepth(21), 0);
  } finally {
    terrain.geometry.dispose();
    material.dispose();
  }
});
