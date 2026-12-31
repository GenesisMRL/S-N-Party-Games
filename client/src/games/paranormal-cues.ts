import type { ParanormalView } from '@sn-party-games/shared';

export type VillageLight = 'dusk' | 'night' | 'morning';

export function villageCue({ stage, night, announcement }: Pick<ParanormalView, 'stage' | 'night' | 'announcement'>) {
  const light: VillageLight = stage === 'roles' ? 'dusk' : stage.startsWith('night') ? 'night' : 'morning';
  const loss = light === 'morning' && stage !== 'finished' && announcement?.deathIds.length
    ? JSON.stringify([night, announcement.kind, [...announcement.deathIds].sort()])
    : null;
  return { light, loss };
}
