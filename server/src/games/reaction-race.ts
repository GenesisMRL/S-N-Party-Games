import { REACTION_RACE_DISTANCE, REACTION_SCENARIOS, type Player, type ReactionRacer, type ReactionRaceView } from '../shared.js';

const WAIT_MIN_MS = 2000;
const WAIT_RANGE_MS = 3000;
export const REACTION_WINDOW_MS = 2000;
const RESULT_MS = 1800;
export const FALSE_START_PENALTY = 6;

export class ReactionRace {
  private racers: ReactionRacer[];
  private stage: ReactionRaceView['stage'] = 'waiting';
  private round = 0;
  private winnerId: string | null = null;
  private signalAt = 0;
  private timer: NodeJS.Timeout | null = null;
  private deadline = 0;
  private scheduled: (() => void) | null = null;
  private paused = false;
  private pausedAt = 0;
  private remaining: number | null = null;

  constructor(
    players: Player[],
    private readonly onChange: () => void,
    private readonly random = Math.random,
    private readonly now = Date.now,
  ) {
    this.racers = players.map((player) => ({
      ...player, connected: true, distance: 0, status: 'waiting', reactionMs: null, movement: 0,
    }));
  }

  start(): void {
    if (this.round === 0) this.beginRound();
  }

  press(playerId: string, round: number, sawSignal: boolean): string | null {
    if (this.paused) return 'Game is paused.';
    if (round !== this.round || typeof sawSignal !== 'boolean') return 'That prompt has already ended.';
    if (this.stage !== 'waiting' && this.stage !== 'signal') return 'Wait for the next prompt.';
    const racer = this.racers.find((entry) => entry.id === playerId && entry.connected);
    if (!racer) return 'You are not in the race.';
    if (racer.status !== 'waiting') return 'You already reacted to this prompt.';

    if (this.stage === 'waiting' || !sawSignal) {
      racer.status = 'early';
      racer.movement = -Math.min(FALSE_START_PENALTY, racer.distance);
      racer.distance += racer.movement;
    } else {
      const elapsed = Math.max(0, this.now() - this.signalAt);
      if (elapsed >= REACTION_WINDOW_MS) {
        this.finishRound();
        return 'Too late for this prompt.';
      }
      racer.status = 'reacted';
      racer.reactionMs = elapsed;
      racer.movement = Math.min(REACTION_RACE_DISTANCE - racer.distance, Math.max(1, Math.ceil(16 * (1 - elapsed / REACTION_WINDOW_MS))));
      racer.distance += racer.movement;
      if (racer.distance >= REACTION_RACE_DISTANCE) {
        this.winnerId = racer.id;
        this.finish();
        return null;
      }
    }

    if (this.stage === 'signal' && this.allDone()) this.finishRound();
    else this.onChange();
    return null;
  }

  removePlayer(playerId: string): void {
    const racer = this.racers.find((entry) => entry.id === playerId && entry.connected);
    if (!racer) return;
    racer.connected = false;
    if (!this.racers.some((entry) => entry.connected)) this.finish();
    else if (this.stage === 'signal' && this.allDone()) this.finishRound();
    else this.onChange();
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      this.pausedAt = this.now();
      this.remaining = this.timer ? Math.max(0, this.deadline - this.pausedAt) : null;
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
    } else {
      if (this.stage === 'signal') this.signalAt += this.now() - this.pausedAt;
      if (this.remaining !== null && this.scheduled) {
        const remaining = this.remaining;
        const callback = this.scheduled;
        this.schedule(remaining, callback);
      }
    }
  }

  dispose(): void {
    this.clearTimer();
  }

  view(): ReactionRaceView {
    return {
      stage: this.stage,
      round: this.round,
      scenario: REACTION_SCENARIOS[(Math.max(1, this.round) - 1) % REACTION_SCENARIOS.length],
      racers: this.racers.map((racer) => ({ ...racer })),
      winnerId: this.winnerId,
    };
  }

  private beginRound(): void {
    this.round++;
    this.stage = 'waiting';
    for (const racer of this.racers) {
      racer.status = 'waiting';
      racer.reactionMs = null;
      racer.movement = 0;
    }
    this.schedule(WAIT_MIN_MS + Math.floor(this.random() * WAIT_RANGE_MS), () => this.showSignal());
    this.onChange();
  }

  private showSignal(): void {
    this.stage = 'signal';
    this.signalAt = this.now();
    this.schedule(REACTION_WINDOW_MS, () => this.finishRound());
    this.onChange();
  }

  private finishRound(): void {
    if (this.stage !== 'signal') return;
    for (const racer of this.racers) if (racer.connected && racer.status === 'waiting') racer.status = 'missed';
    this.stage = 'result';
    this.schedule(RESULT_MS, () => this.beginRound());
    this.onChange();
  }

  private finish(): void {
    this.clearTimer();
    this.stage = 'finished';
    this.onChange();
  }

  private allDone(): boolean {
    return this.racers.filter((racer) => racer.connected).every((racer) => racer.status !== 'waiting');
  }

  private schedule(ms: number, callback: () => void): void {
    this.clearTimer();
    this.scheduled = callback;
    this.deadline = this.now() + ms;
    if (this.paused) this.remaining = ms;
    else this.timer = setTimeout(callback, ms);
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.scheduled = null;
    this.remaining = null;
  }
}
