import {
  DOODLE_CANVAS_SIZE,
  type DoodleAction,
  type DoodleDuelView,
  type DoodleGuess,
  type DoodlePrivateView,
  type DoodleStage,
  type DoodleStroke,
  type DoodleWinner,
  type Language,
} from '../shared.js';
import { shuffle } from './random.js';
import { DOODLE_WORDS } from './doodle-words.js';

export const DOODLE_PICK_MS = 20_000;
export const DOODLE_DRAW_MS = 180_000;
export const DOODLE_REVEAL_MS = 6_000;
export const DOODLE_TURN_MS = 30_000;
export const DOODLE_DISCUSS_MS = 60_000;
export const DOODLE_VOTE_MS = 45_000;
export const DOODLE_EJECT_MS = 6_000;
export const DOODLE_WORD_CHOICES = 3;
/** Phase 2 laps before the first vote, and laps between votes after an innocent is ejected. */
export const DOODLE_FIRST_CYCLE_LAPS = 3;
export const DOODLE_REPEAT_CYCLE_LAPS = 1;
export const FIRST_GUESS_POINTS = 1;
export const DOODLE_WINNER_POINTS = 2;
const MAX_LINE_COORDS = 400;
const MAX_GUESS_LENGTH = 40;

/** Impostors scale with the table: 1 for 3-7 players, 2 for 8-14, 3 for 15-20. */
export function doodleImpostorCount(players: number): number {
  if (players >= 15) return 3;
  if (players >= 8) return 2;
  return 1;
}

/** Case-, accent-, and punctuation-insensitive comparison for guesses. */
export function normalizeGuess(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Each letter becomes an underscore, and words are separated so the length is visible. */
function maskWord(word: string): string {
  return word
    .split(' ')
    .map((part) => Array.from(part, () => '_').join(' '))
    .join('   ');
}

function isValidLine(points: unknown): points is number[] {
  if (!Array.isArray(points) || points.length < 2 || points.length > MAX_LINE_COORDS || points.length % 2 !== 0) {
    return false;
  }
  return points.every((value) => Number.isInteger(value) && value >= 0 && value <= DOODLE_CANVAS_SIZE);
}

/**
 * Doodle Duel. Phase 1: each player draws a word while the others guess it; the first correct guess scores.
 * Phase 2: most players receive a word and add one line per turn to a shared drawing, while impostors who
 * don't know the word try to blend in. Then the group votes someone out. The group wins by ejecting an impostor,
 * and the impostors win by guessing the word or by outnumbering the innocents.
 * Every stage has a timer, so a silent phone can't stall the game.
 */
export class DoodleDuel {
  private readonly seats: string[];
  private readonly words: string[];
  private readonly alive = new Set<string>();
  private readonly left = new Set<string>();
  private readonly ejected = new Set<string>();
  private readonly scores = new Map<string, number>();
  private readonly impostors = new Set<string>();
  private readonly usedWords = new Set<string>();
  private readonly guessedIds = new Set<string>();
  private readonly votes = new Map<string, string | null>();

  private phase: 1 | 2 = 1;
  private stage: DoodleStage = 'p1-pick';
  private drawOrder: string[] = [];
  private drawIndex = -1;
  private drawerId: string | null = null;
  private word: string | null = null;
  private wordOptions: string[] | null = null;
  private revealedWord: string | null = null;
  private strokes: DoodleStroke[] = [];
  private guesses: DoodleGuess[] = [];
  private firstCorrectId: string | null = null;
  private queue: string[] = [];
  private queueIndex = 0;
  private cycleSize = 0;
  private cycleLaps = 0;
  private turnPlayerId: string | null = null;
  private tally: Record<string, number> | null = null;
  private ejection: { playerId: string; wasImpostor: boolean } | null = null;
  private winner: DoodleWinner | null = null;
  private winnerIds: string[] = [];

  private endsAt = 0;
  private timer: NodeJS.Timeout | null = null;
  private onEnd: (() => void) | null = null;
  private paused = false;
  private pausedRemaining: number | null = null;

  constructor(
    playerIds: string[],
    language: Language,
    private readonly onChange: () => void,
  ) {
    this.seats = [...playerIds];
    this.words = DOODLE_WORDS[language];
    this.seats.forEach((id) => {
      this.alive.add(id);
      this.scores.set(id, 0);
    });
  }

  start(): void {
    this.drawOrder = shuffle(this.seats);
    this.startPhase1Round();
  }

  /** Acts on behalf of a player. Returns an error message, or null on success. */
  act(playerId: string, action: DoodleAction): string | null {
    const error = this.dispatch(playerId, action);
    if (error) return error;
    this.onChange();
    return null;
  }

  removePlayer(playerId: string): void {
    if (this.stage === 'finished' || !this.alive.has(playerId)) return;
    this.alive.delete(playerId);
    this.left.add(playerId);

    if (this.phase === 1 && this.alive.size < 2) return this.finishGame(null);
    if (this.phase === 2 && this.checkPhase2Win()) return;

    if (this.phase === 1 && this.stage === 'p1-pick' && playerId === this.drawerId) {
      this.onEnd = () => this.startPhase1Round();
      this.finishStage();
    } else if (this.stage === 'p1-draw' && (playerId === this.drawerId || this.allGuessersDone())) {
      this.finishStage();
    } else if (this.stage === 'p2-draw' && playerId === this.turnPlayerId) {
      this.finishStage();
    } else if (this.stage === 'p2-vote' && this.allVoted()) {
      this.finishStage();
    }
    this.onChange();
  }

  dispose(): void {
    this.clearTimers();
  }

  setPaused(paused: boolean): void {
    if (paused === this.paused) return;
    this.paused = paused;
    if (paused) {
      this.pausedRemaining = this.timer ? Math.max(0, this.endsAt - Date.now()) : null;
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
    } else if (this.pausedRemaining !== null) {
      const remaining = this.pausedRemaining;
      this.pausedRemaining = null;
      this.endsAt = Date.now() + remaining;
      this.timer = setTimeout(() => this.finishStage(), remaining);
    }
  }

  view(): DoodleDuelView {
    const scores = Object.fromEntries(this.seats.map((id) => [id, this.scores.get(id) ?? 0]));
    const top = Math.max(0, ...Object.values(scores));
    const isPhase1Draw = this.stage === 'p1-draw';
    return {
      phase: this.phase,
      stage: this.stage,
      endsInMs: this.paused ? this.pausedRemaining : this.timer ? Math.max(0, this.endsAt - Date.now()) : null,
      drawerId: this.drawerId,
      round: this.drawIndex + 1,
      totalRounds: this.seats.length,
      hint: isPhase1Draw && this.word ? maskWord(this.word) : null,
      turnPlayerId: this.turnPlayerId,
      lap: this.cycleSize > 0 ? Math.min(this.cycleLaps, Math.floor(this.queueIndex / this.cycleSize) + 1) : 1,
      impostorCount: this.impostors.size,
      strokes: [...this.strokes],
      guesses: [...this.guesses],
      firstCorrectId: this.firstCorrectId,
      activeIds: this.activeIds(),
      leftIds: [...this.left],
      ejectedIds: [...this.ejected],
      votedIds: this.stage === 'p2-vote' ? [...this.votes.keys()] : [],
      ejected: this.ejection,
      tally: this.tally,
      revealedWord: this.revealedWord,
      scores,
      winner: this.winner,
      winnerIds: [...this.winnerIds],
      impostorIds: this.stage === 'finished' ? [...this.impostors] : [],
      championIds: top > 0 ? this.seats.filter((id) => scores[id] === top) : [],
    };
  }

  /** Secret state for one player: their role, the word if they know it, and their available actions. */
  privateView(playerId: string): DoodlePrivateView | null {
    if (!this.seats.includes(playerId)) return null;
    const base: DoodlePrivateView = {
      role: 'spectator',
      word: null,
      wordOptions: null,
      canDraw: false,
      canGuess: false,
      canVote: false,
      voteTargetIds: [],
      hasVoted: false,
    };
    if (!this.alive.has(playerId)) return base;

    if (this.phase === 1) {
      if (playerId === this.drawerId) {
        return {
          ...base,
          role: 'drawer',
          word: this.word,
          wordOptions: this.stage === 'p1-pick' ? this.wordOptions : null,
          canDraw: this.stage === 'p1-draw',
        };
      }
      return {
        ...base,
        role: 'guesser',
        canGuess: this.stage === 'p1-draw' && !this.guessedIds.has(playerId),
      };
    }

    const isImpostor = this.impostors.has(playerId);
    const hasVoted = this.votes.has(playerId);
    const voting = this.stage === 'p2-vote';
    return {
      ...base,
      role: isImpostor ? 'impostor' : 'artist',
      word: isImpostor ? null : this.word,
      canDraw: this.stage === 'p2-draw' && playerId === this.turnPlayerId,
      canGuess: isImpostor && this.stage !== 'finished',
      canVote: voting && !hasVoted,
      voteTargetIds: voting ? this.activeIds().filter((id) => id !== playerId) : [],
      hasVoted,
    };
  }

  private dispatch(playerId: string, action: DoodleAction): string | null {
    if (this.stage === 'finished' || !this.alive.has(playerId)) return 'You are not in this game.';

    switch (action.type) {
      case 'pick-word': {
        if (this.stage !== 'p1-pick' || playerId !== this.drawerId) return 'Only the drawer can pick a word now.';
        if (!Number.isInteger(action.index) || action.index < 0 || action.index >= (this.wordOptions?.length ?? 0)) {
          return 'Pick one of the words.';
        }
        this.chooseWord(action.index);
        return null;
      }
      case 'stroke': {
        if (!isValidLine(action.points)) return 'That line is not valid.';
        if (action.tool !== undefined && action.tool !== 'draw' && action.tool !== 'erase') return 'Invalid drawing tool.';
        if (this.stage === 'p1-draw' && playerId === this.drawerId) {
          this.strokes.push({ playerId, points: action.points, tool: action.tool ?? 'draw' });
          return null;
        }
        if (this.stage === 'p2-draw' && playerId === this.turnPlayerId) {
          if (action.tool === 'erase') return 'Eraser is only available in Quick Draw.';
          this.strokes.push({ playerId, points: action.points, tool: 'draw' });
          this.finishStage();
          return null;
        }
        return 'It is not your turn to draw.';
      }
      case 'guess': {
        const text = typeof action.text === 'string' ? action.text.trim() : '';
        if (text.length === 0 || text.length > MAX_GUESS_LENGTH) return `Guess must be 1-${MAX_GUESS_LENGTH} characters.`;
        return this.guess(playerId, text);
      }
      case 'vote': {
        if (this.stage !== 'p2-vote') return 'Voting is not open.';
        const target = action.targetId;
        if (target !== null && (!this.alive.has(target) || target === playerId)) return 'Pick a player still in the game.';
        this.votes.set(playerId, target);
        if (this.allVoted()) this.finishStage();
        return null;
      }
      default:
        return 'Unknown action.';
    }
  }

  private guess(playerId: string, text: string): string | null {
    const correct = normalizeGuess(text) === normalizeGuess(this.word ?? '');

    if (this.phase === 1) {
      if (this.stage !== 'p1-draw' || playerId === this.drawerId) return 'You cannot guess right now.';
      if (this.guessedIds.has(playerId)) return 'You already got it.';
      if (correct) {
        this.guessedIds.add(playerId);
        this.guesses.push({ playerId, text: '', correct: true });
        if (!this.firstCorrectId) {
          this.firstCorrectId = playerId;
          this.addScore(playerId, FIRST_GUESS_POINTS);
        }
        this.finishStage();
      } else {
        this.guesses.push({ playerId, text, correct: false });
      }
      return null;
    }

    if (!this.impostors.has(playerId)) return 'Only impostors can guess the word.';
    if (!correct) return 'Not the word.';
    this.finishGame('impostors');
    return null;
  }

  private startPhase1Round(): void {
    let next = this.drawIndex + 1;
    while (next < this.drawOrder.length && !this.alive.has(this.drawOrder[next])) next += 1;
    if (next >= this.drawOrder.length) return this.startPhase2();

    this.drawIndex = next;
    this.drawerId = this.drawOrder[next];
    this.word = null;
    this.revealedWord = null;
    this.strokes = [];
    this.guesses = [];
    this.guessedIds.clear();
    this.firstCorrectId = null;
    this.wordOptions = this.pickWordOptions();
    this.beginStage('p1-pick', DOODLE_PICK_MS, () => this.chooseWord(0));
  }

  private chooseWord(index: number): void {
    const options = this.wordOptions ?? [];
    const word = options[index] ?? options[0];
    this.word = word;
    this.usedWords.add(word);
    this.wordOptions = null;
    this.beginStage('p1-draw', DOODLE_DRAW_MS, () => this.revealPhase1());
  }

  private revealPhase1(): void {
    this.revealedWord = this.word;
    this.beginStage('p1-reveal', DOODLE_REVEAL_MS, () => this.startPhase1Round());
  }

  private startPhase2(): void {
    this.phase = 2;
    this.drawerId = null;
    this.revealedWord = null;
    this.strokes = [];
    this.guesses = [];
    this.guessedIds.clear();
    this.firstCorrectId = null;

    const active = this.activeIds();
    const count = Math.min(doodleImpostorCount(this.seats.length), active.length - 1);
    this.impostors.clear();
    shuffle(active)
      .slice(0, count)
      .forEach((id) => this.impostors.add(id));

    this.word = this.pickWordOptions()[0];
    this.usedWords.add(this.word);
    this.startCycle(DOODLE_FIRST_CYCLE_LAPS);
  }

  /** One drawing cycle: every active player takes a turn per lap, in a shuffled order. */
  private startCycle(laps: number): void {
    const order = shuffle(this.activeIds());
    this.queue = Array.from({ length: laps }, () => order).flat();
    this.queueIndex = 0;
    this.cycleSize = order.length;
    this.cycleLaps = laps;
    this.nextTurn();
  }

  private nextTurn(): void {
    while (this.queueIndex < this.queue.length && !this.alive.has(this.queue[this.queueIndex])) {
      this.queueIndex += 1;
    }
    if (this.queueIndex >= this.queue.length) return this.startDiscussion();

    this.turnPlayerId = this.queue[this.queueIndex];
    this.beginStage('p2-draw', DOODLE_TURN_MS, () => this.advanceTurn());
  }

  private advanceTurn(): void {
    this.queueIndex += 1;
    this.nextTurn();
  }

  private startDiscussion(): void {
    this.turnPlayerId = null;
    this.beginStage('p2-discuss', DOODLE_DISCUSS_MS, () => this.startVote());
  }

  private startVote(): void {
    this.votes.clear();
    this.tally = null;
    this.ejection = null;
    this.beginStage('p2-vote', DOODLE_VOTE_MS, () => this.resolveVote());
  }

  /** The player with the most votes is ejected. A tie, or no votes, ejects nobody. */
  private resolveVote(): void {
    const tally: Record<string, number> = Object.fromEntries(this.activeIds().map((id) => [id, 0]));
    for (const target of this.votes.values()) {
      if (target && target in tally) tally[target] += 1;
    }
    this.tally = tally;

    const max = Math.max(0, ...Object.values(tally));
    const top = Object.keys(tally).filter((id) => tally[id] === max);
    if (max > 0 && top.length === 1) {
      const playerId = top[0];
      this.ejection = { playerId, wasImpostor: this.impostors.has(playerId) };
      this.alive.delete(playerId);
      this.ejected.add(playerId);
    }
    this.beginStage('p2-eject', DOODLE_EJECT_MS, () => this.afterEject());
  }

  private afterEject(): void {
    if (this.ejection?.wasImpostor) return this.finishGame('group');
    if (this.checkPhase2Win()) return;
    this.startCycle(DOODLE_REPEAT_CYCLE_LAPS);
  }

  /** Ends Phase 2 if one side can no longer lose. Returns true when the game finished. */
  private checkPhase2Win(): boolean {
    const active = this.activeIds();
    const impostorsAlive = active.filter((id) => this.impostors.has(id)).length;
    const innocentsAlive = active.length - impostorsAlive;
    if (impostorsAlive === 0) {
      this.finishGame('group');
      return true;
    }
    if (innocentsAlive === 0 || impostorsAlive >= innocentsAlive) {
      this.finishGame('impostors');
      return true;
    }
    return false;
  }

  private finishGame(winner: DoodleWinner | null): void {
    this.clearTimers();
    this.onEnd = null;
    this.stage = 'finished';
    this.turnPlayerId = null;
    this.winner = winner;
    this.revealedWord = this.phase === 2 ? this.word : this.revealedWord;
    this.winnerIds = winner
      ? this.seats.filter((id) => this.impostors.has(id) === (winner === 'impostors'))
      : [];
    if (this.phase === 2) this.winnerIds.forEach((id) => this.addScore(id, DOODLE_WINNER_POINTS));
    this.onChange();
  }

  private pickWordOptions(): string[] {
    const pool = this.words.filter((word) => !this.usedWords.has(word));
    return shuffle(pool).slice(0, DOODLE_WORD_CHOICES);
  }

  private activeIds(): string[] {
    return this.seats.filter((id) => this.alive.has(id));
  }

  private addScore(playerId: string, points: number): void {
    this.scores.set(playerId, (this.scores.get(playerId) ?? 0) + points);
  }

  private allGuessersDone(): boolean {
    return this.activeIds()
      .filter((id) => id !== this.drawerId)
      .every((id) => this.guessedIds.has(id));
  }

  private allVoted(): boolean {
    return this.activeIds().every((id) => this.votes.has(id));
  }

  private beginStage(stage: DoodleStage, ms: number, onEnd: () => void): void {
    this.clearTimers();
    this.stage = stage;
    this.onEnd = onEnd;
    this.endsAt = Date.now() + ms;
    if (this.paused) this.pausedRemaining = ms;
    else this.timer = setTimeout(() => this.finishStage(), ms);
    this.onChange();
  }

  private finishStage(): void {
    this.clearTimers();
    const next = this.onEnd;
    this.onEnd = null;
    next?.();
  }

  private clearTimers(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.pausedRemaining = null;
  }
}
