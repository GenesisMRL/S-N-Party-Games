export const GUNRUNNERS_LAPS = 3;
export const GUNRUNNERS_LAP_LENGTH = 4800;
export const GUNRUNNERS_ROAD_HALF_WIDTH = 115;

export function gunrunnersTrackBend(distance: number): number {
  const phase = distance * Math.PI * 2 / GUNRUNNERS_LAP_LENGTH;
  return Math.sin(phase) * .63 + Math.sin(2 * phase + .6) * .29 + Math.sin(4 * phase - .4) * .12;
}

export function gunrunnersTrackTurn(distance: number): number {
  const phase = distance * Math.PI * 2 / GUNRUNNERS_LAP_LENGTH;
  return Math.cos(phase) * .63 + Math.cos(2 * phase + .6) * .58 + Math.cos(4 * phase - .4) * .48;
}

export type GunrunnersItem = 'nitro' | 'rocket' | 'slick' | 'shield' | 'pulse';
export type GunrunnersHazard = 'wreck' | 'slick' | 'barricade' | 'tires' | 'gravel';

export interface GunrunnersInput {
  steer: number;
  accelerate: boolean;
  brake: boolean;
  drift: boolean;
}

export interface GunrunnersRacer {
  id: string;
  name: string;
  distance: number;
  lane: number;
  speed: number;
  lateralSpeed: number;
  position: number;
  lap: number;
  connected: boolean;
  finishedAt: number | null;
  dnf: boolean;
  item: GunrunnersItem | null;
  boosting: boolean;
  shielded: boolean;
  spinning: boolean;
  drifting: boolean;
  driftCharge: number;
}

export interface GunrunnersView {
  stage: 'countdown' | 'racing' | 'finished';
  countdownMs: number;
  raceMs: number;
  collisionCount: number;
  laps: number;
  racers: GunrunnersRacer[];
  pickups: { id: number; distance: number; lane: number; available: boolean }[];
  hazards: { id: number; distance: number; lane: number; type: GunrunnersHazard }[];
  rockets: { id: number; distance: number; lane: number }[];
}
