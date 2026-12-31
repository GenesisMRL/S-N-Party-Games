/** Drawing coordinates are integers in 0..DOODLE_CANVAS_SIZE on both axes, so every screen scales the same way. */
export const DOODLE_CANVAS_SIZE = 1000;

/**
 * Doodle Duel stages.
 * Phase 1: the drawer picks a word, draws it, and the others guess it.
 * Phase 2: impostors and artists take turns adding one line each, then vote.
 */
export type DoodleStage =
  | 'p1-pick'
  | 'p1-draw'
  | 'p1-reveal'
  | 'p2-draw'
  | 'p2-discuss'
  | 'p2-vote'
  | 'p2-eject'
  | 'finished';

export interface DoodleStroke {
  playerId: string;
  tool: 'draw' | 'erase';
  /** Flat [x0, y0, x1, y1, ...] in 0..DOODLE_CANVAS_SIZE. */
  points: number[];
}

export interface DoodleGuess {
  playerId: string;
  /** Empty for the correct guess, so the answer isn't shown on the TV. */
  text: string;
  correct: boolean;
}

export type DoodleWinner = 'group' | 'impostors';

export interface DoodleDuelView {
  phase: 1 | 2;
  stage: DoodleStage;
  /** Milliseconds until the current stage ends. Relative, so client clocks don't matter. */
  endsInMs: number | null;
  /** Phase 1: the player drawing this round. */
  drawerId: string | null;
  /** Phase 1: which drawing this is (1-based) out of the total. */
  round: number;
  totalRounds: number;
  /** Phase 1: masked word for the guessers, e.g. "_ _ _ / _ _". */
  hint: string | null;
  /** Phase 2: the player whose turn it is to add a line. */
  turnPlayerId: string | null;
  /** Phase 2: the lap of the current drawing cycle (1-based). */
  lap: number;
  /** Phase 2: how many impostors are hiding among the players. */
  impostorCount: number;
  strokes: DoodleStroke[];
  /** Phase 1 guesses for the current drawing. */
  guesses: DoodleGuess[];
  firstCorrectId: string | null;
  /** Players still in the game (not left or voted out). */
  activeIds: string[];
  leftIds: string[];
  /** Players voted out in Phase 2. They can't draw, guess, or vote. */
  ejectedIds: string[];
  /** Phase 2: players who have cast a vote in the current vote. */
  votedIds: string[];
  /** Phase 2: who was voted out on the last vote. Null if nobody was. */
  ejected: { playerId: string; wasImpostor: boolean } | null;
  /** Phase 2: votes per player, shown once the vote resolves. */
  tally: Record<string, number> | null;
  /** The word, shown after the phase 1 drawing and at the end of the game. */
  revealedWord: string | null;
  scores: Record<string, number>;
  winner: DoodleWinner | null;
  winnerIds: string[];
  /** Impostors are revealed only once the game is over. */
  impostorIds: string[];
  championIds: string[];
}

/** Secret Doodle Duel state, sent only to the player it belongs to. */
export interface DoodlePrivateView {
  role: 'drawer' | 'guesser' | 'artist' | 'impostor' | 'spectator';
  /** The word to draw or know. Null for guessers and impostors. */
  word: string | null;
  /** Phase 1: word choices shown only to the drawer during the pick stage. */
  wordOptions: string[] | null;
  canDraw: boolean;
  canGuess: boolean;
  canVote: boolean;
  voteTargetIds: string[];
  hasVoted: boolean;
}

export type DoodleAction =
  | { type: 'pick-word'; index: number }
  /** Phase 1: a drawing stroke. Phase 2: the turn's line, which ends the turn. */
  | { type: 'stroke'; points: number[]; tool?: 'draw' | 'erase' }
  | { type: 'guess'; text: string }
  /** Phase 2: vote to eject a player, or null to skip. */
  | { type: 'vote'; targetId: string | null };
