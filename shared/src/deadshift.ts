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
  obstacles?: DeadshiftObstacle[];
}

export interface DeadshiftObstacle {
  sectionId: string;
  type: 'car' | 'crate' | 'bin' | 'lamp' | 'signal' | 'building' | 'planter';
  x: number;
  y: number;
  width: number;
  height: number;
}

export const DEADSHIFT_GATE_REACH = 96;

export function deadshiftGate(a: DeadshiftSection, b: DeadshiftSection) {
  const left = Math.max(a.x, b.x), right = Math.min(a.x + a.width, b.x + b.width);
  const top = Math.max(a.y, b.y), bottom = Math.min(a.y + a.height, b.y + b.height);
  return { x: (left + right) / 2, y: (top + bottom) / 2 };
}

export function nearDeadshiftGate(point: { x: number; y: number }, a: DeadshiftSection, b: DeadshiftSection) {
  const gate = deadshiftGate(a, b);
  return Math.hypot(point.x - gate.x, point.y - gate.y) <= DEADSHIFT_GATE_REACH;
}

export const DEADSHIFT_MAPS: DeadshiftMap[] = [{
  id: 'quarantine',
  name: 'Quarantine District',
  startSection: 'yard',
  spawn: { x: 450, y: 450 },
  obstacles: [
    { sectionId: 'yard', type: 'building', x: 220, y: 215, width: 140, height: 185 },
    { sectionId: 'yard', type: 'building', x: 685, y: 244, width: 190, height: 128 },
    { sectionId: 'yard', type: 'planter', x: 653, y: 670, width: 170, height: 112 },
    { sectionId: 'yard', type: 'car', x: 320, y: 358, width: 74, height: 31 },
    { sectionId: 'yard', type: 'car', x: 553, y: 584, width: 32, height: 76 },
    { sectionId: 'yard', type: 'bin', x: 298, y: 240, width: 21, height: 26 },
    { sectionId: 'yard', type: 'lamp', x: 535, y: 352, width: 13, height: 13 },
    { sectionId: 'yard', type: 'signal', x: 366, y: 547, width: 14, height: 14 },
    { sectionId: 'yard', type: 'crate', x: 230, y: 646, width: 52, height: 47 },
    { sectionId: 'depot', type: 'building', x: -670, y: 210, width: 242, height: 188 },
    { sectionId: 'depot', type: 'crate', x: -303, y: 373, width: 95, height: 46 },
    { sectionId: 'depot', type: 'crate', x: -635, y: 632, width: 114, height: 90 },
    { sectionId: 'clinic', type: 'building', x: 1190, y: 227, width: 270, height: 190 },
    { sectionId: 'clinic', type: 'car', x: 1125, y: 370, width: 76, height: 31 },
    { sectionId: 'clinic', type: 'planter', x: 1450, y: 622, width: 185, height: 130 },
    { sectionId: 'streets', type: 'building', x: 246, y: -486, width: 186, height: 285 },
    { sectionId: 'streets', type: 'building', x: 649, y: -384, width: 185, height: 338 },
    { sectionId: 'streets', type: 'car', x: 363, y: -258, width: 33, height: 82 },
    { sectionId: 'streets', type: 'signal', x: 526, y: -195, width: 14, height: 14 },
    { sectionId: 'docks', type: 'crate', x: 218, y: 1250, width: 72, height: 220 },
    { sectionId: 'docks', type: 'crate', x: 640, y: 1340, width: 230, height: 68 },
    { sectionId: 'docks', type: 'lamp', x: 510, y: 1177, width: 13, height: 13 },
  ],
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
  shotCount: number;
  openSections: string[];
  players: DeadshiftPlayer[];
  enemies: { id: number; type: DeadshiftEnemyType; x: number; y: number; health: number; maxHealth: number }[];
  bullets: { id: number; x: number; y: number; angle: number }[];
  impacts: { id: number; x: number; y: number; kind: 'blood' | 'spark'; remainingMs: number }[];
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
