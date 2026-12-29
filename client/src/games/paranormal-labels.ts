import { t, type Language, type ParanormalRole, type TranslationKey } from '@sn-party-games/shared';

export const ROLE_KEYS: Record<ParanormalRole, { name: TranslationKey; desc: TranslationKey }> = {
  werewolf: { name: 'pvRoleWerewolf', desc: 'pvRoleWerewolfDesc' },
  'mighty-wolf-mother': { name: 'pvRoleWolfMother', desc: 'pvRoleWolfMotherDesc' },
  'simple-villager': { name: 'pvRoleSimpleVillager', desc: 'pvRoleSimpleVillagerDesc' },
  'little-girl': { name: 'pvRoleLittleGirl', desc: 'pvRoleLittleGirlDesc' },
  seer: { name: 'pvRoleSeer', desc: 'pvRoleSeerDesc' },
  witch: { name: 'pvRoleWitch', desc: 'pvRoleWitchDesc' },
  cupid: { name: 'pvRoleCupid', desc: 'pvRoleCupidDesc' },
  hunter: { name: 'pvRoleHunter', desc: 'pvRoleHunterDesc' },
  'bear-tamer': { name: 'pvRoleBearTamer', desc: 'pvRoleBearTamerDesc' },
  'village-idiot': { name: 'pvRoleVillageIdiot', desc: 'pvRoleVillageIdiotDesc' },
  'wandering-judge': { name: 'pvRoleJudge', desc: 'pvRoleJudgeDesc' },
  actor: { name: 'pvRoleActor', desc: 'pvRoleActorDesc' },
  'devoted-servant': { name: 'pvRoleDevoted', desc: 'pvRoleDevotedDesc' },
  scapegoat: { name: 'pvRoleScapegoat', desc: 'pvRoleScapegoatDesc' },
  puppeteer: { name: 'pvRolePuppeteer', desc: 'pvRolePuppeteerDesc' },
  'wise-monkey': { name: 'pvRoleMonkey', desc: 'pvRoleMonkeyDesc' },
  colossus: { name: 'pvRoleColossus', desc: 'pvRoleColossusDesc' },
};

export function roleName(lang: Language, role: ParanormalRole): string {
  return t(lang, ROLE_KEYS[role].name);
}

export function roleDesc(lang: Language, role: ParanormalRole): string {
  return t(lang, ROLE_KEYS[role].desc);
}
