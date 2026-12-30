export const GUNRUNNERS_LAPS = 3;
export const GUNRUNNERS_LAP_LENGTH = 3600;
export const GUNRUNNERS_ROAD_HALF_WIDTH = 115;

export function gunrunnersTrackBend(distance: number): number {
  return Math.sin(distance * Math.PI * 2 / GUNRUNNERS_LAP_LENGTH);
}

export function gunrunnersTrackTurn(distance: number): number {
  return Math.cos(distance * Math.PI * 2 / GUNRUNNERS_LAP_LENGTH);
}

export type GunrunnersItem = 'nitro' | 'rocket' | 'slick' | 'shield' | 'pulse';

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
  laps: number;
  racers: GunrunnersRacer[];
  pickups: { id: number; distance: number; lane: number; available: boolean }[];
  hazards: { id: number; distance: number; lane: number; type: 'wreck' | 'slick' }[];
  rockets: { id: number; distance: number; lane: number }[];
}
