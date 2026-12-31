import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, CylinderGeometry, Group, MeshStandardMaterial, OrthographicCamera, Raycaster, SphereGeometry, Vector3 } from 'three';
import { DEADSHIFT_MAPS } from '../../shared/src/index.js';
import { fitArenaCamera } from '../../client/src/games/DeadshiftArena.js';
import { clearDistrict, createDistrict } from '../../client/src/games/deadshift-district.js';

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

test('district scenery removes a locked gate from the road when its neighboring section opens', () => {
  const ground = new Group();
  const box = new BoxGeometry();
  const sphere = new SphereGeometry();
  const cylinder = new CylinderGeometry();
  const material = new MeshStandardMaterial();
  const dress = createDistrict(box, sphere, cylinder, () => material);
  const map = DEADSHIFT_MAPS[0];
  const ray = new Raycaster(new Vector3(880, 22, 450), new Vector3(1, 0, 0), 0, 100);
  try {
    dress(ground, { map, openSections: ['yard'] });
    ground.updateMatrixWorld(true);
    assert.ok(ray.intersectObjects(ground.children).length > 0);

    clearDistrict(ground);
    dress(ground, { map, openSections: ['yard', 'clinic'] });
    ground.updateMatrixWorld(true);
    assert.equal(ray.intersectObjects(ground.children).length, 0);
  } finally {
    clearDistrict(ground);
    box.dispose();
    sphere.dispose();
    cylinder.dispose();
    material.dispose();
  }
});
