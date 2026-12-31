import type { TriviaAct, TriviaRoyaleView, TriviaStage } from '../shared.js';
import { shuffle } from './random.js';
import { buildTriviaBank, type TriviaLanguage, type TriviaQuestion } from './trivia-questions.js';

export const THEME_VOTE_MS = 10_000;
export const BET_MS = 15_000;
export const QUESTION_MS = 15_000;
/** Act 3: fixed answer window. The question closes early only once every tower has answered. */
export const ACT3_QUESTION_MS = 10_000;
export const REVEAL_MS = 5_000;
export const TARGET_MS = 10_000;
/** Act 3 tower decay is applied on this interval, compounding to DECAY_PER_SECOND. */
export const DECAY_TICK_MS = 250;
export const DECAY_PER_SECOND = 0.03;
/** Act 3: a wrong answer multiplies the tower height by this. */
export const WRONG_MULTIPLIER = 0.9;
/** Act 3: a successful target multiplies the toppled tower's height by this. */
export const TARGET_MULTIPLIER = 0.85;
/** Act 3: a tower below this height falls and its owner is out. */
export const ELIMINATION_POINTS = 1;

const ROUNDS = 3;
const THEME_OPTIONS = 3;
const ACT1_QUESTIONS = 6;
const ACT2_QUESTIONS = 6;
/** Act 1 correct answers score between these, scaled by time remaining. */
const MIN_POINTS = 500;
const MAX_POINTS = 1000;

const DECAY_TICK_FACTOR = Math.pow(1 - DECAY_PER_SECOND, DECAY_TICK_MS / 1000);

type Reveal = NonNullable<TriviaRoyaleView['reveal']>;

interface Answer {
  choice: number;
  correct: boolean;
  points: number;
}

const roundScore = (value: number) => Math.round(value);

/**
 * Trivia Royale, in three acts:
 * 1. Three rounds of six questions. Each round starts with a theme vote. Wrong answers score 0.
 * 2. Six random questions. Players bet points on each one before seeing it. Right doubles the bet, wrong loses it.
 * 3. Towers whose height equals points. Towers decay until the player answers, and wrong answers
 *    shorten them further. The first correct answerer may topple another tower. Towers that fall
 *    below ELIMINATION_POINTS are out, and the game ends when one tower is left.
 */
export class TriviaRoyale {
  private readonly order: string[];
  private readonly left = new Set<string>();
  private readonly eliminated = new Set<string>();
  private readonly scores = new Map<string, number>();
  private readonly used = new Set<TriviaQuestion>();
  private readonly playedThemes = new Set<string>();
  private readonly questions: TriviaQuestion[];
  private readonly themes: string[];

  private act: TriviaAct = 1;
  private stage: TriviaStage = 'rules';
  private started = false;
  private round = 0;
  private questionNumber = 0;
  private themeOptions: string[] | null = null;
  private votes = new Map<string, number>();
  private roundQueue: TriviaQuestion[] = [];
  private question: TriviaQuestion | null = null;
  private bets = new Map<string, number>();
  private answers = new Map<string, Answer>();
  private snapshot = new Map<string, number>();
  private firstCorrectId: string | null = null;
  private targetPickerId: string | null = null;
  private targetedId: string | null = null;
  private reveal: Reveal | null = null;
  private winnerIds: string[] = [];
  private endsAt = 0;
  private timer: NodeJS.Timeout | null = null;
  private decay: NodeJS.Timeout | null = null;
  private paused = false;
  private pausedRemaining: number | null = null;
  private scheduled: (() => void) | null = null;

  constructor(
    playerIds: string[],
    language: TriviaLanguage,
    private readonly onChange: () => void,
  ) {
    this.order = [...playerIds];
    for (const id of this.order) this.scores.set(id, 0);
    const bank = buildTriviaBank(language);
    this.questions = bank.questions;
    this.themes = bank.themes;
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    this.showRules(1);
  }

  continueRules(act: TriviaAct): string | null {
    if (this.paused) return 'Game is paused.';
    if (!this.started || this.stage !== 'rules' || act !== this.act) return 'Those rules are no longer active.';
    if (act === 1) this.beginRound();
    else this.nextQuestion();
    return null;
  }

  private showRules(act: TriviaAct): void {
    this.clearTimers();
    this.act = act;
    this.stage = 'rules';
    this.questionNumber = 0;
    this.question = null;
    this.reveal = null;
    this.answers.clear();
    this.bets.clear();
    this.votes.clear();
    this.onChange();
  }

  vote(playerId: string, index: number): string | null {
    if (this.stage !== 'theme-vote') return 'Voting is closed.';
    if (!this.activeIds().includes(playerId)) return "You're not in the game.";
    if (this.votes.has(playerId)) return 'You already voted.';
    if (!this.themeOptions || !Number.isInteger(index) || index < 0 || index >= this.themeOptions.length) {
      return 'Invalid theme.';
    }

    this.votes.set(playerId, index);
    if (this.allActiveHaveActed(this.votes)) this.resolveVote();
    else this.onChange();
    return null;
  }

  bet(playerId: string, amount: number): string | null {
    if (this.stage !== 'bet') return 'Betting is closed.';
    if (!this.activeIds().includes(playerId)) return "You're not in the game.";
    if (this.bets.has(playerId)) return 'You already placed a bet.';
    if (!Number.isFinite(amount)) return 'Invalid bet.';

    const limit = Math.floor(this.scores.get(playerId) ?? 0);
    this.bets.set(playerId, Math.max(0, Math.min(Math.floor(amount), limit)));
    if (this.allActiveHaveActed(this.bets)) this.openQuestion();
    else this.onChange();
    return null;
  }

  answer(playerId: string, choice: number): string | null {
    if (this.stage !== 'question') return 'Too late, the question has closed.';
    if (!this.activeIds().includes(playerId)) return "You're not in the game.";
    if (this.answers.has(playerId)) return 'You already answered this question.';

    const question = this.question;
    if (!question || !Number.isInteger(choice) || choice < 0 || choice >= question.choices.length) {
      return 'Invalid choice.';
    }

    const correct = choice === question.correctIndex;
    const remainingFraction = Math.max(0, (this.endsAt - Date.now()) / QUESTION_MS);
    const points = correct && this.act === 1 ? Math.round(MIN_POINTS + (MAX_POINTS - MIN_POINTS) * remainingFraction) : 0;
    this.answers.set(playerId, { choice, correct, points });

    if (this.act === 3) {
      if (!correct) {
        this.scores.set(playerId, (this.scores.get(playerId) ?? 0) * WRONG_MULTIPLIER);
      } else if (this.firstCorrectId === null) {
        // The fastest correct answer earns the target, but the question stays open until the window closes.
        this.firstCorrectId = playerId;
      }
    }

    if (this.allActiveHaveActed(this.answers)) this.resolveQuestion();
    else this.onChange();
    return null;
  }

  target(playerId: string, targetId: string): string | null {
    if (this.stage !== 'target') return 'No tower can be targeted right now.';
    if (playerId !== this.targetPickerId) return 'Only the first correct answerer can target.';
    if (targetId === playerId || !this.activeIds().includes(targetId)) return 'Pick another player still in the game.';

    this.scores.set(targetId, (this.scores.get(targetId) ?? 0) * TARGET_MULTIPLIER);
    this.targetedId = targetId;
    this.closeTarget();
    return null;
  }

  /** A player left the room mid-game. They stop playing but keep their score. */
  removePlayer(playerId: string): void {
    if (this.stage === 'finished' || this.left.has(playerId) || !this.order.includes(playerId)) return;
    this.left.add(playerId);

    if (this.activeIds().length === 0 || (this.act === 3 && this.activeIds().length <= 1)) {
      this.finish();
      return;
    }
    switch (this.stage) {
      case 'theme-vote':
        if (this.allActiveHaveActed(this.votes)) this.resolveVote();
        else this.onChange();
        break;
      case 'bet':
        if (this.allActiveHaveActed(this.bets)) this.openQuestion();
        else this.onChange();
        break;
      case 'question':
        if (this.allActiveHaveActed(this.answers)) this.resolveQuestion();
        else this.onChange();
        break;
      case 'target':
        if (playerId === this.targetPickerId) this.closeTarget();
        else this.onChange();
        break;
      default:
        this.onChange();
    }
  }

  dispose(): void {
    this.clearTimers();
    this.stopDecay();
  }

  setPaused(paused: boolean): void {
    if (paused === this.paused) return;
    this.paused = paused;
    if (paused) {
      this.pausedRemaining = this.timer ? Math.max(0, this.endsAt - Date.now()) : null;
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      this.stopDecay();
    } else {
      if (this.pausedRemaining !== null && this.scheduled) {
        const remaining = this.pausedRemaining;
        this.pausedRemaining = null;
        this.endsAt = Date.now() + remaining;
        this.timer = setTimeout(this.scheduled, remaining);
      }
      if (this.act === 3 && this.stage === 'question') this.startDecay();
    }
  }

  view(): TriviaRoyaleView {
    const showQuestion = this.question !== null && this.stage !== 'bet' && this.stage !== 'theme-vote' && this.stage !== 'finished';
    const themeVotes = this.themeOptions
      ? this.themeOptions.map((_, index) => [...this.votes.values()].filter((vote) => vote === index).length)
      : null;

    return {
      act: this.act,
      stage: this.stage,
      round: this.act === 1 && this.round > 0 ? this.round : null,
      totalRounds: ROUNDS,
      questionNumber: this.questionNumber,
      totalQuestions: this.totalQuestions(),
      theme: this.stage === 'theme-vote' || this.stage === 'finished' ? null : this.question?.theme ?? null,
      themeOptions: this.stage === 'theme-vote' ? this.themeOptions : null,
      themeVotes: this.stage === 'theme-vote' ? themeVotes : null,
      votedIds: [...this.votes.keys()],
      betIds: [...this.bets.keys()],
      question: showQuestion && this.question ? { text: this.question.text, choices: this.question.choices } : null,
      endsInMs: this.paused ? this.pausedRemaining : this.endsAt ? Math.max(0, this.endsAt - Date.now()) : null,
      answeredIds: [...this.answers.keys()],
      activeIds: this.activeIds(),
      leftIds: [...this.left],
      eliminatedIds: [...this.eliminated],
      scores: Object.fromEntries(this.order.map((id) => [id, roundScore(this.scores.get(id) ?? 0)])),
      reveal: this.reveal,
      targetPickerId: this.stage === 'target' ? this.targetPickerId : null,
      winnerIds: this.winnerIds,
    };
  }

  /** Players still in the game: not left and not eliminated. */
  private activeIds(): string[] {
    return this.order.filter((id) => !this.left.has(id) && !this.eliminated.has(id));
  }

  private allActiveHaveActed(acted: Map<string, unknown>): boolean {
    return this.activeIds().every((id) => acted.has(id));
  }

  /** Act 3 has no fixed length. It ends when one tower is left. Null means "no total". */
  private totalQuestions(): number | null {
    if (this.act === 1) return ACT1_QUESTIONS;
    if (this.act === 2) return ACT2_QUESTIONS;
    return null;
  }

  private beginRound(): void {
    this.round += 1;
    this.stage = 'theme-vote';
    this.votes = new Map();
    this.themeOptions = this.pickThemeOptions();
    this.schedule(THEME_VOTE_MS, () => this.resolveVote());
    this.onChange();
  }

  private pickThemeOptions(): string[] {
    const playable = this.themes.filter((theme) => this.unused(theme).length >= ACT1_QUESTIONS);
    const pool = playable.length >= THEME_OPTIONS ? playable : this.themes.filter((theme) => this.unused(theme).length > 0);
    // Unplayed themes first, so the vote keeps offering something new.
    const fresh = shuffle(pool.filter((theme) => !this.playedThemes.has(theme)));
    const played = shuffle(pool.filter((theme) => this.playedThemes.has(theme)));
    return [...fresh, ...played].slice(0, THEME_OPTIONS);
  }

  private resolveVote(): void {
    this.clearTimers();
    const options = this.themeOptions ?? [];
    const tallies = options.map((_, index) => [...this.votes.values()].filter((vote) => vote === index).length);
    const top = Math.max(0, ...tallies);
    const winners = options.map((_, index) => index).filter((index) => tallies[index] === top);
    const theme = options[shuffle(winners)[0]];

    this.playedThemes.add(theme);
    const themed = shuffle(this.unused(theme));
    const others = shuffle(this.unused().filter((question) => question.theme !== theme));
    this.roundQueue = [...themed, ...others].slice(0, ACT1_QUESTIONS);
    this.questionNumber = 0;
    this.themeOptions = null;
    this.nextQuestion();
  }

  private nextQuestion(): void {
    const next = this.act === 1 ? this.roundQueue.shift() : shuffle(this.unused())[0];
    if (!next) {
      this.finish();
      return;
    }

    this.questionNumber += 1;
    this.used.add(next);
    this.question = next;
    this.answers = new Map();
    this.bets = new Map();
    this.reveal = null;
    this.firstCorrectId = null;
    this.targetPickerId = null;
    this.targetedId = null;
    this.snapshot = new Map(this.scores);

    if (this.act === 2) this.openBets();
    else this.openQuestion();
  }

  private openBets(): void {
    this.stage = 'bet';
    this.schedule(BET_MS, () => this.openQuestion());
    this.onChange();
  }

  private openQuestion(): void {
    this.stage = 'question';
    this.schedule(this.act === 3 ? ACT3_QUESTION_MS : QUESTION_MS, () => this.resolveQuestion());
    if (this.act === 3) this.startDecay();
    this.onChange();
  }

  private resolveQuestion(): void {
    this.clearTimers();
    this.stopDecay();
    const correct = this.activeIds().filter((id) => this.answers.get(id)?.correct);
    const wrong = this.activeIds().filter((id) => !this.answers.get(id)?.correct);

    for (const id of correct) {
      if (this.act === 1) {
        this.scores.set(id, (this.scores.get(id) ?? 0) + (this.answers.get(id)?.points ?? 0));
      } else if (this.act === 2) {
        this.scores.set(id, (this.scores.get(id) ?? 0) + (this.bets.get(id) ?? 0));
      }
    }
    if (this.act === 2) {
      for (const id of wrong) {
        this.scores.set(id, (this.scores.get(id) ?? 0) - (this.bets.get(id) ?? 0));
      }
    }

    const question = this.question as TriviaQuestion;
    const choiceCounts = question.choices.map(
      (_, choice) => [...this.answers.values()].filter((answer) => answer.choice === choice).length,
    );
    this.reveal = {
      correctIndex: question.correctIndex,
      choiceCounts,
      correctIds: correct,
      wrongIds: wrong,
      deltas: this.deltas(),
      firstCorrectId: this.firstCorrectId,
      targetedId: null,
    };

    const picker = this.firstCorrectId;
    if (this.act === 3 && picker && this.activeIds().length > 1) {
      this.stage = 'target';
      this.targetPickerId = picker;
      this.schedule(TARGET_MS, () => this.closeTarget());
      this.onChange();
      return;
    }
    this.enterReveal();
  }

  private closeTarget(): void {
    this.clearTimers();
    if (this.reveal) {
      this.reveal = { ...this.reveal, targetedId: this.targetedId, deltas: this.deltas() };
    }
    this.enterReveal();
  }

  private enterReveal(): void {
    this.stage = 'reveal';
    this.schedule(REVEAL_MS, () => this.afterReveal());
    this.onChange();
  }

  private afterReveal(): void {
    if (this.act === 1) {
      if (this.roundQueue.length > 0) return this.nextQuestion();
      if (this.round < ROUNDS) return this.beginRound();
      return this.showRules(2);
    }
    if (this.act === 2) {
      if (this.questionNumber < ACT2_QUESTIONS) return this.nextQuestion();
      return this.showRules(3);
    }
    this.eliminateFallenTowers();
    if (this.activeIds().length <= 1) return this.finish();
    return this.nextQuestion();
  }

  /**
   * Towers below ELIMINATION_POINTS fall. If every remaining tower fell on the same question,
   * the tallest tower before that question survives (random tie-break).
   */
  private eliminateFallenTowers(): void {
    const active = this.activeIds();
    const fallen = active.filter((id) => (this.scores.get(id) ?? 0) < ELIMINATION_POINTS);
    if (fallen.length === 0) return;

    if (fallen.length < active.length) {
      for (const id of fallen) this.eliminated.add(id);
      return;
    }
    const [survivor] = shuffle(fallen).sort((a, b) => (this.snapshot.get(b) ?? 0) - (this.snapshot.get(a) ?? 0));
    for (const id of fallen) {
      if (id !== survivor) this.eliminated.add(id);
    }
  }

  /** Towers lose height each tick until their owner answers. */
  private startDecay(): void {
    this.stopDecay();
    if (this.paused) return;
    this.decay = setInterval(() => {
      for (const id of this.activeIds()) {
        if (this.answers.has(id)) continue;
        this.scores.set(id, (this.scores.get(id) ?? 0) * DECAY_TICK_FACTOR);
      }
      this.onChange();
    }, DECAY_TICK_MS);
  }

  private stopDecay(): void {
    if (this.decay) clearInterval(this.decay);
    this.decay = null;
  }

  private deltas(): Record<string, number> {
    return Object.fromEntries(
      this.order.map((id) => [
        id,
        roundScore(this.scores.get(id) ?? 0) - roundScore(this.snapshot.get(id) ?? 0),
      ]),
    );
  }

  private finish(): void {
    this.clearTimers();
    this.stopDecay();
    this.stage = 'finished';
    this.endsAt = 0;
    this.reveal = null;
    this.themeOptions = null;
    const active = this.activeIds();
    const top = Math.max(-Infinity, ...active.map((id) => roundScore(this.scores.get(id) ?? 0)));
    this.winnerIds = active.filter((id) => roundScore(this.scores.get(id) ?? 0) === top);
    this.onChange();
  }

  private unused(theme?: string): TriviaQuestion[] {
    return this.questions.filter((question) => !this.used.has(question) && (!theme || question.theme === theme));
  }

  private schedule(ms: number, fn: () => void): void {
    this.clearTimers();
    this.endsAt = Date.now() + ms;
    this.scheduled = fn;
    if (this.paused) this.pausedRemaining = ms;
    else this.timer = setTimeout(fn, ms);
  }

  private clearTimers(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.scheduled = null;
    this.pausedRemaining = null;
    this.endsAt = 0;
  }
}
