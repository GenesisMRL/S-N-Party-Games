import { REACTION_RACE_DISTANCE, REACTION_SCENARIOS, type Player, type ReactionRacer, type ReactionRaceView } from '../shared.js';

const WAIT_MIN_MS = 2000;
const WAIT_RANGE_MS = 3000;
export const REACTION_WINDOW_MS = 2000;
const RESULT_MS = 1800;
export const FALSE_START_PENALTY = 6;
/** Hard ceiling on how far back a client-reported press time may move a reaction. */
export const MAX_COMPENSATION_MS = 200;
/** Slack added to the measured round trip before a press time claim is capped. */
export const COMPENSATION_TOLERANCE_MS = 30;
const RTT_SAMPLE_GAP_MS = 1000;
const RTT_SAMPLES = 8;

/**
 * Server-measured round-trip estimate for one socket. Clients send clock-sync pings
 * back to back; the gap between acknowledging one ping and receiving the next is a
 * round trip measured entirely on the server clock, so clients cannot shrink it.
 */
export class ReactionClock {
  private lastAckAt: number | null = null;
  private samples: number[] = [];

  constructor(private readonly now = Date.now) {}

  /** Records a ping and returns the server time to acknowledge it with. */
  sync(): number {
    const now = this.now();
    if (this.lastAckAt !== null) {
      const rtt = now - this.lastAckAt;
      if (rtt >= 0 && rtt <= RTT_SAMPLE_GAP_MS) {
        this.samples.push(rtt);
        if (this.samples.length > RTT_SAMPLES) this.samples.shift();
      }
    }
    this.lastAckAt = now;
    return now;
  }

  rttEstimate(): number | null {
    return this.samples.length ? Math.min(...this.samples) : null;
  }

  /** How far before arrival a press time claim may be trusted. */
  compensationMs(): number {
    const rtt = this.rttEstimate();
    return rtt === null ? 0 : Math.min(MAX_COMPENSATION_MS, rtt + COMPENSATION_TOLERANCE_MS);
  }
}

export const reactionClocks = new WeakMap<object, ReactionClock>();

export function reactionClockFor(socket: object): ReactionClock {
  let clock = reactionClocks.get(socket);
  if (!clock) reactionClocks.set(socket, clock = new ReactionClock());
  return clock;
}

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
  private resumedAt = -Infinity;

  constructor(
    players: Pick<Player, 'id' | 'name'>[],
    private readonly onChange: () => void,
    private readonly random = Math.random,
    private readonly now = Date.now,
  ) {
    this.racers = players.map(({ id, name }) => ({
      id, name, connected: true, distance: 0, status: 'waiting', reactionMs: null, movement: 0,
    }));
  }

  start(): void {
    if (this.round === 0) this.beginRound();
  }

  /**
   * `pressedAt` is the client's press time already converted to server time. It is
   * trusted only within `compensationMs` (capped at MAX_COMPENSATION_MS) before arrival.
   */
  press(playerId: string, round: number, pressedAt?: number, compensationMs = 0): string | null {
    if (this.paused) return 'Game is paused.';
    if (round !== this.round) return 'That prompt has already ended.';
    if (this.stage !== 'waiting' && this.stage !== 'signal') return 'Wait for the next prompt.';
    const racer = this.racers.find((entry) => entry.id === playerId && entry.connected);
    if (!racer) return 'You are not in the race.';
    if (racer.status !== 'waiting') return 'You already reacted to this prompt.';

    const pressTime = this.effectiveTime(pressedAt, compensationMs);
    if (this.stage === 'waiting' || pressTime < this.signalAt) {
      racer.status = 'early';
      racer.reactionMs = null;
      racer.movement = -Math.min(FALSE_START_PENALTY, racer.distance);
      racer.distance += racer.movement;
    } else {
      const elapsed = pressTime - this.signalAt;
      if (elapsed >= REACTION_WINDOW_MS) {
        racer.status = 'missed';
        if (this.allDone()) this.finishRound();
        else this.onChange();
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
      this.resumedAt = this.now();
      if (this.stage === 'signal') this.signalAt += this.resumedAt - this.pausedAt;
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
    // Keep the prompt open briefly so compensated presses still in flight can land.
    this.schedule(REACTION_WINDOW_MS + MAX_COMPENSATION_MS, () => this.finishRound());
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

  private effectiveTime(pressedAt: number | undefined, compensationMs: number): number {
    const arrival = this.now();
    if (typeof pressedAt !== 'number' || !Number.isFinite(pressedAt)) return arrival;
    const allowance = Number.isFinite(compensationMs) ? Math.min(MAX_COMPENSATION_MS, Math.max(0, compensationMs)) : 0;
    const claimed = Math.min(arrival, Math.max(arrival - allowance, Math.round(pressedAt)));
    // Time spent paused never counts, so claims cannot reach back across a pause.
    return Math.max(claimed, Math.min(arrival, this.resumedAt));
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
