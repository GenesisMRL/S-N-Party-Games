export type DeadshiftWeapon = 'pistol' | 'shotgun' | 'rifle' | 'smg';
export type DeadshiftUpgrade = 'damage' | 'fireRate' | 'reload' | 'magazine';
export type DeadshiftEnemyType = 'walker' | 'runner' | 'brute';

export interface DeadshiftSection {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  cost: number;
  neighbors: string[];
}

export interface DeadshiftMap {
  id: string;
  name: string;
  sections: DeadshiftSection[];
  startSection: string;
  spawn: { x: number; y: number };
}

export const DEADSHIFT_MAPS: DeadshiftMap[] = [{
  id: 'quarantine',
  name: 'Quarantine District',
  startSection: 'yard',
  spawn: { x: 450, y: 450 },
  sections: [
    { id: 'yard', name: 'Yard', x: 0, y: 0, width: 900, height: 900, cost: 0, neighbors: ['depot', 'clinic', 'streets', 'docks'] },
    { id: 'depot', name: 'Depot', x: -900, y: 0, width: 900, height: 900, cost: 600, neighbors: ['yard'] },
    { id: 'clinic', name: 'Clinic', x: 900, y: 0, width: 900, height: 900, cost: 600, neighbors: ['yard'] },
    { id: 'streets', name: 'Streets', x: 0, y: -900, width: 900, height: 900, cost: 900, neighbors: ['yard'] },
    { id: 'docks', name: 'Docks', x: 0, y: 900, width: 900, height: 900, cost: 900, neighbors: ['yard'] },
  ],
}];

export const DEADSHIFT_WEAPONS: Record<DeadshiftWeapon, {
  name: string; cost: number; damage: number; fireMs: number; reloadMs: number; magazine: number; pellets: number; spread: number;
}> = {
  pistol: { name: 'Pistol', cost: 0, damage: 24, fireMs: 260, reloadMs: 1200, magazine: 12, pellets: 1, spread: 0 },
  shotgun: { name: 'Shotgun', cost: 700, damage: 15, fireMs: 700, reloadMs: 1800, magazine: 6, pellets: 5, spread: 0.18 },
  rifle: { name: 'Rifle', cost: 1100, damage: 35, fireMs: 220, reloadMs: 1700, magazine: 24, pellets: 1, spread: 0.025 },
  smg: { name: 'SMG', cost: 900, damage: 17, fireMs: 100, reloadMs: 1500, magazine: 32, pellets: 1, spread: 0.08 },
};

export const DEADSHIFT_COSTS = { grenade: 150, medkit: 200, armor: 250, turret: 700, upgrade: 300 } as const;
export const DEADSHIFT_MAX_UPGRADE = 4;
export const DEADSHIFT_TEAM_NAME_LENGTH = 24;

export interface DeadshiftLeaderboardEntry {
  team: string;
  map: string;
  rounds: number;
  kills: number;
}

export interface DeadshiftPlayer {
  id: string;
  x: number;
  y: number;
  angle: number;
  health: number;
  armor: number;
  money: number;
  kills: number;
  alive: boolean;
  connected: boolean;
  weapon: DeadshiftWeapon;
  weapons: DeadshiftWeapon[];
  ammo: number;
  reloading: boolean;
  grenades: number;
  medkits: number;
  upgrades: Record<DeadshiftWeapon, Record<DeadshiftUpgrade, number>>;
}

export interface DeadshiftView {
  stage: 'wave' | 'break' | 'finished';
  round: number;
  roundsSurvived: number;
  breakMs: number;
  kills: number;
  team: string;
  map: DeadshiftMap;
  openSections: string[];
  players: DeadshiftPlayer[];
  enemies: { id: number; type: DeadshiftEnemyType; x: number; y: number; health: number; maxHealth: number }[];
  bullets: { id: number; x: number; y: number }[];
  explosions: { id: number; x: number; y: number; remainingMs: number }[];
  turrets: { id: number; x: number; y: number }[];
  leaderboard: DeadshiftLeaderboardEntry[];
  leaderboardError: string | null;
}

export type DeadshiftAction =
  | { type: 'grenade' }
  | { type: 'heal' }
  | { type: 'buy'; item: 'grenade' | 'medkit' | 'armor' | 'turret' }
  | { type: 'buy-weapon'; weapon: DeadshiftWeapon }
  | { type: 'equip'; weapon: DeadshiftWeapon }
  | { type: 'upgrade'; upgrade: DeadshiftUpgrade }
  | { type: 'open'; sectionId: string };

export interface DeadshiftInput {
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
}
