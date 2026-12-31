export const TOWER_WIDTH = 160;
export const TOWER_HEIGHT = 72;
export const TOWER_CELL = 10;
export const TOWER_TURN_MS = 20_000;
// Colour-blind-safe; team symbols back up the colours wherever teams are listed.
export const TOWER_TEAM_COLORS = ['#ff7a3d', '#56b4e9', '#f0e442', '#cc79a7'];
export const TOWER_TEAM_SYMBOLS = ['▲', '●', '■', '◆'];
export const TOWER_GRAVITY = 360;

export function towerShotSpeed(power: number): number {
  return 240 + Math.max(25, Math.min(100, power)) * 5.4;
}

export type TowerTeamCount = 0 | 2 | 3 | 4;
export type TowerWeapon = 'launcher' | 'grenade' | 'heavy';
export type TowerShopItem = 'grenade' | 'heavy' | 'heal' | 'shield';
export const TOWER_COSTS: Record<TowerShopItem, number> = { grenade: 20, heavy: 35, heal: 25, shield: 25 };

export interface TowerSetup {
  teamCount: TowerTeamCount;
  teams: Record<string, number>;
}

export function towerSetupValid(setup: TowerSetup, playerIds: string[]): boolean {
  if (setup.teamCount === 0) return true;
  return playerIds.every((id) => Number.isInteger(setup.teams[id]) && setup.teams[id] >= 0 && setup.teams[id] < setup.teamCount) &&
    Array.from({ length: setup.teamCount }, (_, team) => playerIds.some((id) => setup.teams[id] === team)).every(Boolean);
}

export interface TowerPlayer {
  id: string;
  name: string;
  team: number | null;
  x: number;
  y: number;
  health: number;
  alive: boolean;
  connected: boolean;
  coins: number;
  shield: boolean;
  inventory: { grenade: number; heavy: number };
}

export interface TowerView {
  stage: 'turn' | 'projectile' | 'settling' | 'finished';
  terrain: string;
  players: TowerPlayer[];
  coins: { id: number; x: number; y: number }[];
  projectile: { x: number; y: number; weapon: TowerWeapon } | null;
  explosion: { x: number; y: number; radius: number; remainingMs: number } | null;
  activeId: string | null;
  remainingMs: number;
  aim: { angle: number; power: number; weapon: TowerWeapon };
  winnerIds: string[];
  teamCount: TowerTeamCount;
}

export interface TowerInput {
  move: number;
  angle: number;
  power: number;
  weapon: TowerWeapon;
}
