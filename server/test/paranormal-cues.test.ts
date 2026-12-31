import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ParanormalAnnouncement, ParanormalStage } from '../src/shared.js';
import { villageCue } from '../../client/src/games/paranormal-cues.js';

const loss: ParanormalAnnouncement = {
  kind: 'dawn', deathIds: ['p2', 'p1'], bearGrowl: false, tie: false, pardonedId: null, absorbedIds: [],
};

test('all private night steps use the same village cue even with a retained announcement', () => {
  const stages = [
    'night-cupid', 'night-actor', 'night-monkey', 'night-seer', 'night-spy',
    'night-wolves', 'night-mother', 'night-witch', 'night-colossus',
  ] satisfies ParanormalStage[];
  for (const stage of stages) {
    assert.deepEqual(villageCue({ stage, night: 2, announcement: loss }), { light: 'night', loss: null });
  }
});

test('a public loss gets one stable cue across day steps, but not across nights or results', () => {
  const dawn = villageCue({ stage: 'dawn', night: 1, announcement: loss });
  assert.ok(dawn.loss);
  assert.deepEqual(villageCue({ stage: 'debate', night: 1, announcement: { ...loss, deathIds: ['p1', 'p2'] } }), dawn);
  assert.notEqual(villageCue({ stage: 'dawn', night: 2, announcement: loss }).loss, dawn.loss);
  assert.equal(villageCue({ stage: 'dawn', night: 1, announcement: { ...loss, deathIds: [] } }).loss, null);
  assert.equal(villageCue({ stage: 'finished', night: 1, announcement: loss }).loss, null);
});
