export const REACTION_RACE_DISTANCE = 100;
export const REACTION_SCENARIOS = ['start', 'brake', 'shift', 'dodge'] as const;
export type ReactionScenario = (typeof REACTION_SCENARIOS)[number];
export type ReactionStatus = 'waiting' | 'early' | 'reacted' | 'missed';

export interface ReactionRacer {
  id: string;
  name: string;
  connected: boolean;
  distance: number;
  status: ReactionStatus;
  reactionMs: number | null;
  movement: number;
}

export interface ReactionRaceView {
  stage: 'waiting' | 'signal' | 'result' | 'finished';
  round: number;
  scenario: ReactionScenario;
  racers: ReactionRacer[];
  winnerId: string | null;
}
