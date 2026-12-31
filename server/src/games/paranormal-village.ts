import {
  PARANORMAL_SPECIALS,
  isWerewolfTeam,
  paranormalSetupError,
  paranormalWerewolfCount,
  type ParanormalAction,
  type ParanormalAnnouncement,
  type ParanormalPrivateView,
  type ParanormalReveal,
  type ParanormalRole,
  type ParanormalStage,
  type ParanormalView,
  type ParanormalWinner,
} from '../shared.js';
import { shuffle } from './random.js';

export const ROLES_MS = 40_000;
export const NIGHT_MS = 30_000;
export const DAWN_MS = 6_000;
export const DEBATE_MS = 120_000;
export const VOTE_MS = 45_000;
export const DEVOTED_MS = 20_000;
export const REVEAL_MS = 6_000;
export const HUNTER_MS = 20_000;
export const SCAPEGOAT_MS = 25_000;
/** Chance that a Little Girl caught spying is devoured by the werewolves instead of their victim. */
export const LITTLE_GIRL_CATCH_CHANCE = 0.5;
/** Emblems offered to the Actor each night. */
export const ACTOR_CHOICES = 3;
/** Roles the Actor may never borrow: night-1-only or lover/one-time roles, plus wolves and the Village Idiot. */
const ACTOR_EXCLUDED: ParanormalRole[] = [
  'cupid',
  'puppeteer',
  'devoted-servant',
  'village-idiot',
  'actor',
  'mighty-wolf-mother',
];
/** Default lobby setup: a classic mix of specials. */
export const PARANORMAL_DEFAULT_SPECIALS: ParanormalRole[] = ['seer', 'witch', 'little-girl', 'cupid', 'hunter'];

const NIGHT_ORDER: ParanormalStage[] = [
  'night-cupid',
  'night-actor',
  'night-monkey',
  'night-seer',
  'night-spy',
  'night-wolves',
  'night-mother',
  'night-witch',
  'night-colossus',
];

const topOf = (counts: Map<string, number>): string[] => {
  let max = 0;
  for (const n of counts.values()) max = Math.max(max, n);
  if (max === 0) return [];
  return [...counts].filter(([, n]) => n === max).map(([id]) => id);
};

const unique = <T>(items: T[]): T[] => [...new Set(items)];

/**
 * Paranormal Village: Werewolves of Miller's Hollow for 8-18 players.
 * Each round is a night (special roles act in order, wolves pick a victim) followed by a dawn,
 * a debate, and a village vote. Hunters shoot, Scapegoats pick abstainers, and the game ends
 * when the wolves or the villagers (or mixed lovers) win. Every stage has a timer so an idle phone can't stall the game.
 */
export class ParanormalVillage {
  private readonly seats: string[];
  private readonly roles = new Map<string, ParanormalRole>();
  private readonly alive = new Set<string>();
  private readonly left = new Set<string>();
  private readonly revealed = new Map<string, ParanormalRole>();
  private readonly actingAs = new Map<string, ParanormalRole>();
  private readonly reveals = new Map<string, ParanormalReveal[]>();
  /** Players who used a once-per-game power (the Wise Monkey). */
  private readonly spent = new Set<string>();
  private readonly muted = new Set<string>();
  private readonly spying = new Set<string>();
  /** Village Idiots who have already been pardoned. They lose their vote. */
  private readonly idiotPardoned = new Set<string>();

  private lovers: [string, string] | null = null;
  private night = 0;
  private stage: ParanormalStage = 'roles';
  private awaiting = new Set<string>();
  private acted = new Map<string, ParanormalAction>();
  private early = true;
  private onEnd: (() => void) | null = null;
  private endsAt = 0;
  private timer: NodeJS.Timeout | null = null;
  private paused = false;
  private pausedRemaining: number | null = null;

  private nightVictim: string | null = null;
  private nightKills: string[] = [];
  private absorbed: string[] = [];
  private actorOffer: ParanormalRole[] = [];
  private monkeyDecide = false;
  private healUsed = false;
  private poisonUsed = false;

  private hunterQueue: string[] = [];
  private pendingShot: string[] | null = null;
  private devotedRole: ParanormalRole | null = null;
  private voteRound = 0;
  private judgeCalled = false;
  private judgeUsed = false;
  private abstainIds: string[] = [];
  private nextAbstain: string[] = [];
  private lastTally: Record<string, number> = {};
  private announcement: ParanormalAnnouncement | null = null;
  private winner: ParanormalWinner | null = null;
  private winnerIds: string[] = [];

  constructor(
    playerIds: string[],
    specials: ParanormalRole[],
    private readonly onChange: () => void,
  ) {
    const count = playerIds.length;
    const wolves = paranormalWerewolfCount(count);
    if (wolves === null || paranormalSetupError(count, specials)) {
      throw new Error('Invalid Paranormal Village setup');
    }
    this.seats = [...playerIds];
    const hasMother = specials.includes('mighty-wolf-mother');
    const assigned: ParanormalRole[] = [];
    for (let i = 0; i < wolves; i += 1) assigned.push(hasMother && i === 0 ? 'mighty-wolf-mother' : 'werewolf');
    const villagerSpecials = specials.filter((role) => role !== 'mighty-wolf-mother');
    for (let i = 0; i < count - wolves; i += 1) {
      assigned.push(i < villagerSpecials.length ? villagerSpecials[i] : 'simple-villager');
    }
    shuffle(assigned).forEach((role, i) => this.roles.set(this.seats[i], role));
    this.seats.forEach((id) => this.alive.add(id));
  }

  start(): void {
    this.beginStage('roles', [...this.seats], ROLES_MS, () => this.startNight());
  }

  /** Acts on behalf of a player. Returns an error message, or null on success. */
  act(playerId: string, action: ParanormalAction): string | null {
    const error = this.dispatch(playerId, action);
    if (error) return error;
    this.onChange();
    return null;
  }

  removePlayer(playerId: string): void {
    if (this.stage === 'finished' || !this.alive.has(playerId)) return;
    this.left.add(playerId);
    this.kill(playerId);
    if (this.checkWin()) return;
    if (this.isStageComplete()) this.finishStage();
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

  view(): ParanormalView {
    const publicAwaiting = !this.stage.startsWith('night') && this.stage !== 'dawn' && this.stage !== 'reveal' && this.stage !== 'finished';
    const inDay = this.stage === 'debate' || this.stage === 'vote';
    return {
      stage: this.stage,
      night: this.night,
      endsInMs: this.paused ? this.pausedRemaining : this.endsAt ? Math.max(0, this.endsAt - Date.now()) : null,
      playerIds: [...this.seats],
      aliveIds: this.living(() => true),
      revealedRoles: Object.fromEntries(this.revealed),
      awaitingIds: publicAwaiting ? [...this.awaiting] : [],
      doneIds: publicAwaiting ? [...this.acted.keys()] : [],
      readyIds: this.stage === 'debate' ? [...this.acted.keys()] : [],
      voteRound: this.voteRound,
      voteCounts: this.stage === 'reveal' ? { ...this.lastTally } : {},
      abstainIds: inDay ? [...this.abstainIds] : [],
      announcement: this.announcement,
      winner: this.winner,
      winnerIds: [...this.winnerIds],
    };
  }

  privateView(playerId: string): ParanormalPrivateView | null {
    const base = this.roles.get(playerId);
    if (!base) return null;
    const effective = this.roleOf(playerId);
    const alive = this.alive.has(playerId);
    const wolf = isWerewolfTeam(effective);
    const canAct =
      this.stage !== 'finished' &&
      this.awaiting.has(playerId) &&
      !this.acted.has(playerId) &&
      (alive || this.stage === 'hunter' || this.stage === 'scapegoat');
    return {
      role: base,
      actingAs: this.actingAs.get(playerId) ?? null,
      team: wolf ? 'werewolves' : 'villagers',
      alive,
      allyIds: wolf ? this.living((p) => p !== playerId && isWerewolfTeam(this.roleOf(p))) : [],
      loverId: this.partnerOf(playerId),
      reveals: this.reveals.get(playerId) ?? [],
      canAct,
      targetIds: canAct ? this.targetsFor(playerId) : [],
      pickCount: canAct ? this.pickCount() : 0,
      actorChoices: canAct && this.stage === 'night-actor' ? [...this.actorOffer] : [],
      victimId: canAct && this.stage === 'night-witch' ? this.nightVictim : null,
      healAvailable: effective === 'witch' && !this.healUsed,
      poisonAvailable: effective === 'witch' && !this.poisonUsed,
      monkeyDecide: canAct && this.stage === 'night-monkey' && this.monkeyDecide,
      devotedRole: canAct && this.stage === 'devoted' ? this.devotedRole : null,
      muted: this.muted.has(playerId),
      canVote: canAct && this.stage === 'vote',
      judgeAvailable:
        effective === 'wandering-judge' &&
        alive &&
        this.stage === 'vote' &&
        this.voteRound === 1 &&
        !this.judgeUsed &&
        this.awaiting.has(playerId),
      spying: this.spying.has(playerId),
    };
  }

  private dispatch(playerId: string, action: ParanormalAction): string | null {
    switch (action.type) {
      case 'ready':
        if (this.stage !== 'roles' && this.stage !== 'debate') return 'Not now.';
        return this.guard(playerId, this.stage) ?? this.submit(playerId, action);
      case 'cupid':
        return this.guard(playerId, 'night-cupid') ?? this.cupid(playerId, action);
      case 'actor':
        return this.guard(playerId, 'night-actor') ?? this.actor(playerId, action);
      case 'monkey':
        return this.guard(playerId, 'night-monkey', true, true) ?? this.monkeyPick(playerId, action.targetId);
      case 'monkey-continue':
        return this.guard(playerId, 'night-monkey', true, true) ?? this.monkeyContinue(playerId, action.keepGoing);
      case 'seer':
        return this.guard(playerId, 'night-seer') ?? this.seer(playerId, action);
      case 'spy':
        return this.guard(playerId, 'night-spy') ?? this.spy(playerId, action.spy);
      case 'wolf-vote':
        return this.guard(playerId, 'night-wolves') ?? this.wolfVote(playerId, action);
      case 'mother':
        return this.guard(playerId, 'night-mother') ?? this.mother(playerId, action.targetId);
      case 'witch':
        return this.guard(playerId, 'night-witch') ?? this.witch(playerId, action);
      case 'colossus':
        return this.guard(playerId, 'night-colossus') ?? this.colossus(playerId, action.targetId);
      case 'vote':
        return this.guard(playerId, 'vote') ?? this.vote(playerId, action);
      case 'judge':
        return this.judge(playerId);
      case 'devoted':
        return this.guard(playerId, 'devoted') ?? this.devoted(playerId, action.take);
      case 'hunter':
        return this.guard(playerId, 'hunter', false) ?? this.hunter(playerId, action.targetId);
      case 'scapegoat':
        return this.guard(playerId, 'scapegoat', false) ?? this.scapegoat(playerId, action.abstainIds);
    }
  }

  private guard(playerId: string, stage: ParanormalStage, needAlive = true, allowRepeat = false): string | null {
    if (this.stage !== stage || !this.awaiting.has(playerId)) return 'It is not your turn.';
    if (!allowRepeat && this.acted.has(playerId)) return 'You already acted this turn.';
    if (needAlive && !this.alive.has(playerId)) return 'You are out of the game.';
    return null;
  }

  private cupid(playerId: string, action: Extract<ParanormalAction, { type: 'cupid' }>): string | null {
    const [a, b] = action.lovers;
    if (a === b || !this.alive.has(a) || !this.alive.has(b)) return 'Choose two different living players.';
    this.lovers = [a, b];
    return this.submit(playerId, action);
  }

  private actor(playerId: string, action: Extract<ParanormalAction, { type: 'actor' }>): string | null {
    if (action.role !== null) {
      if (!this.actorOffer.includes(action.role)) return 'That emblem is not on offer.';
      this.actingAs.set(playerId, action.role);
    }
    return this.submit(playerId, action);
  }

  private monkeyPick(playerId: string, targetId: string): string | null {
    if (this.monkeyDecide) return 'Decide whether to keep going first.';
    if (!this.monkeyCandidates(playerId).includes(targetId)) return 'Choose a living player you have not revealed.';
    this.spent.add(playerId);
    this.addReveal(playerId, targetId);
    if (isWerewolfTeam(this.roleOf(targetId))) {
      this.nightKills.push(playerId);
      return this.submit(playerId, { type: 'monkey', targetId }, true);
    }
    this.monkeyDecide = true;
    if (this.monkeyCandidates(playerId).length === 0) {
      return this.submit(playerId, { type: 'monkey-continue', keepGoing: false }, true);
    }
    this.onChange();
    return null;
  }

  private monkeyContinue(playerId: string, keepGoing: boolean): string | null {
    if (!this.monkeyDecide) return 'Pick a player first.';
    if (keepGoing && this.monkeyCandidates(playerId).length > 0) {
      this.monkeyDecide = false;
      return null;
    }
    return this.submit(playerId, { type: 'monkey-continue', keepGoing: false }, true);
  }

  private seer(playerId: string, action: Extract<ParanormalAction, { type: 'seer' }>): string | null {
    if (!this.isLivingOther(playerId, action.targetId)) return 'Choose a living player.';
    this.addReveal(playerId, action.targetId);
    return this.submit(playerId, action);
  }

  private spy(playerId: string, spy: boolean): string | null {
    if (spy) this.spying.add(playerId);
    else this.spying.delete(playerId);
    return this.submit(playerId, { type: 'spy', spy });
  }

  private wolfVote(playerId: string, action: Extract<ParanormalAction, { type: 'wolf-vote' }>): string | null {
    const target = action.targetId;
    if (!this.alive.has(target) || isWerewolfTeam(this.roleOf(target))) return 'Choose a living villager.';
    return this.submit(playerId, action);
  }

  private mother(playerId: string, targetId: string): string | null {
    if (!this.alive.has(targetId)) return 'Choose a living player.';
    // A Villager with a power loses it and becomes a Simple Villager. Wolves are unaffected.
    const base = this.roles.get(targetId);
    if (base && !isWerewolfTeam(this.roleOf(targetId)) && base !== 'simple-villager') {
      this.roles.set(targetId, 'simple-villager');
      this.actingAs.delete(targetId);
      this.spying.delete(targetId);
    }
    return this.submit(playerId, { type: 'mother', targetId });
  }

  private witch(playerId: string, action: Extract<ParanormalAction, { type: 'witch' }>): string | null {
    if (action.heal && (this.healUsed || this.nightVictim === null)) return 'There is no one to heal.';
    if (action.poisonId !== null) {
      if (this.poisonUsed) return 'You have already used the poison.';
      if (!this.isLivingOther(playerId, action.poisonId)) return 'Choose a living player.';
    }
    if (action.heal) {
      this.healUsed = true;
      this.nightVictim = null;
    }
    if (action.poisonId !== null) {
      this.poisonUsed = true;
      this.nightKills.push(action.poisonId);
    }
    return this.submit(playerId, action);
  }

  private colossus(playerId: string, targetId: string): string | null {
    if (!this.alive.has(targetId) || !isWerewolfTeam(this.roleOf(targetId))) return 'Choose a living werewolf.';
    this.nightKills.push(targetId);
    return this.submit(playerId, { type: 'colossus', targetId });
  }

  private vote(playerId: string, action: Extract<ParanormalAction, { type: 'vote' }>): string | null {
    if (action.targetId !== null && !this.isLivingOther(playerId, action.targetId)) return 'Choose a living player.';
    return this.submit(playerId, action);
  }

  private judge(playerId: string): string | null {
    if (this.stage !== 'vote' || this.voteRound !== 1) return 'Not now.';
    if (this.roleOf(playerId) !== 'wandering-judge' || this.judgeUsed) return 'You cannot call a second vote.';
    if (!this.guardVoter(playerId)) return 'You cannot call a second vote.';
    this.judgeUsed = true;
    this.judgeCalled = true;
    return null;
  }

  private devoted(playerId: string, take: boolean): string | null {
    if (take) {
      if (!this.devotedRole) return 'Nothing to take.';
      this.roles.set(playerId, this.devotedRole);
      this.actingAs.delete(playerId);
      this.spent.delete(playerId);
    }
    return this.submit(playerId, { type: 'devoted', take }, true);
  }

  private hunter(playerId: string, targetId: string): string | null {
    if (!this.alive.has(targetId) || targetId === playerId) return 'Choose a living player.';
    this.pendingShot = this.kill(targetId);
    return this.submit(playerId, { type: 'hunter', targetId }, true);
  }

  private scapegoat(playerId: string, abstainIds: string[]): string | null {
    const cap = Math.floor(this.living(() => true).length / 2);
    const ids = unique(abstainIds);
    if (ids.length > cap || ids.some((id) => !this.alive.has(id))) return `Choose up to ${cap} living players.`;
    this.nextAbstain = ids;
    return this.submit(playerId, { type: 'scapegoat', abstainIds: ids }, true);
  }

  private guardVoter(playerId: string): boolean {
    return this.awaiting.has(playerId) && this.alive.has(playerId);
  }

  private isLivingOther(self: string, target: string): boolean {
    return target !== self && this.alive.has(target);
  }

  private submit(playerId: string, action: ParanormalAction, finishNow = false): null {
    this.acted.set(playerId, action);
    if (finishNow || this.isStageComplete()) this.finishStage();
    return null;
  }

  private isStageComplete(): boolean {
    if (!this.early || this.awaiting.size === 0) return false;
    for (const id of this.awaiting) {
      if (this.alive.has(id) && !this.acted.has(id)) return false;
    }
    return true;
  }

  private beginStage(
    stage: ParanormalStage,
    ids: string[],
    ms: number,
    onEnd: () => void,
    early = true,
  ): void {
    this.clearTimers();
    this.stage = stage;
    this.awaiting = new Set(ids);
    this.acted = new Map();
    this.early = early;
    this.onEnd = onEnd;
    this.monkeyDecide = false;
    this.endsAt = Date.now() + ms;
    if (this.paused) this.pausedRemaining = ms;
    else this.timer = setTimeout(() => this.finishStage(), ms);
    if (stage !== 'dawn' && stage !== 'reveal') this.announcement = null;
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

  private startNight(): void {
    this.night += 1;
    this.actingAs.clear();
    this.spying.clear();
    this.nightVictim = null;
    this.nightKills = [];
    this.absorbed = [];
    this.runNight(0);
  }

  private runNight(from: number): void {
    for (let i = from; i < NIGHT_ORDER.length; i += 1) {
      const stage = NIGHT_ORDER[i];
      if (stage === 'night-actor') this.actorOffer = this.rollActorOffer();
      const actors = this.nightActors(stage);
      if (actors.length === 0) continue;
      this.beginStage(stage, actors, NIGHT_MS, () => {
        if (stage === 'night-wolves') this.resolveWolves();
        this.runNight(i + 1);
      });
      return;
    }
    this.dawn();
  }

  private nightActors(stage: ParanormalStage): string[] {
    const pick = (predicate: (id: string) => boolean) => this.living(predicate);
    switch (stage) {
      case 'night-cupid':
        return this.night === 1 && !this.lovers ? pick((id) => this.roleOf(id) === 'cupid') : [];
      case 'night-actor':
        return pick((id) => this.roleOf(id) === 'actor');
      case 'night-monkey':
        return pick((id) => this.roleOf(id) === 'wise-monkey' && !this.spent.has(id));
      case 'night-seer':
        return pick((id) => this.roleOf(id) === 'seer');
      case 'night-spy':
        return pick((id) => this.roleOf(id) === 'little-girl');
      case 'night-wolves':
        return pick((id) => isWerewolfTeam(this.roleOf(id)));
      case 'night-mother':
        return this.night <= 2 ? pick((id) => this.roleOf(id) === 'mighty-wolf-mother') : [];
      case 'night-witch':
        return !this.healUsed || !this.poisonUsed ? pick((id) => this.roleOf(id) === 'witch') : [];
      case 'night-colossus':
        return this.nightVictim && this.alive.has(this.nightVictim) && this.roleOf(this.nightVictim) === 'colossus'
          ? [this.nightVictim]
          : [];
      default:
        return [];
    }
  }

  private resolveWolves(): void {
    const counts = new Map<string, number>();
    for (const action of this.acted.values()) {
      if (action.type === 'wolf-vote') counts.set(action.targetId, (counts.get(action.targetId) ?? 0) + 1);
    }
    const tops = topOf(counts);
    let victim: string | null = tops.length ? shuffle(tops)[0] : null;
    const girl = this.living((id) => this.roleOf(id) === 'little-girl' && this.spying.has(id))[0];
    if (girl && Math.random() < LITTLE_GIRL_CATCH_CHANCE) victim = girl;
    if (victim && this.roleOf(victim) === 'puppeteer' && !this.muted.has(victim)) {
      // The puppet takes the hit: the Puppeteer survives but is muted.
      this.muted.add(victim);
      this.absorbed.push(victim);
      victim = null;
    }
    this.nightVictim = victim;
  }

  private rollActorOffer(): ParanormalRole[] {
    const inPlay = unique(this.living(() => true).map((id) => this.roles.get(id)!));
    const pool = inPlay.filter((role) => PARANORMAL_SPECIALS.includes(role) && !ACTOR_EXCLUDED.includes(role));
    return shuffle(pool).slice(0, ACTOR_CHOICES);
  }

  private dawn(): void {
    const died: string[] = [];
    const victims = this.nightVictim ? [this.nightVictim, ...this.nightKills] : this.nightKills;
    for (const id of victims) died.push(...this.kill(id));
    this.announcement = {
      kind: 'dawn',
      deathIds: unique(died),
      bearGrowl: this.bearGrowl(),
      tie: false,
      pardonedId: null,
      absorbedIds: [...this.absorbed],
    };
    this.beginStage('dawn', [], DAWN_MS, () => {
      this.drainHunters(() => {
        if (!this.checkWin()) this.startDebate();
      });
    });
  }

  private bearGrowl(): boolean {
    const n = this.seats.length;
    return this.seats.some((id, i) => {
      if (!this.alive.has(id) || this.roleOf(id) !== 'bear-tamer') return false;
      return [this.seats[(i + n - 1) % n], this.seats[(i + 1) % n]].some(
        (p) => this.alive.has(p) && isWerewolfTeam(this.roleOf(p)),
      );
    });
  }

  private drainHunters(then: () => void): void {
    const hunter = this.hunterQueue.shift();
    if (!hunter) {
      then();
      return;
    }
    this.beginStage(
      'hunter',
      [hunter],
      HUNTER_MS,
      () => {
        const shot = this.pendingShot;
        this.pendingShot = null;
        if (!shot) {
          this.drainHunters(then);
          return;
        }
        this.announcement = {
          kind: 'hunter',
          deathIds: unique(shot),
          bearGrowl: false,
          tie: false,
          pardonedId: null,
          absorbedIds: [],
        };
        this.beginStage('reveal', [], REVEAL_MS, () => {
          if (!this.checkWin()) this.drainHunters(then);
        });
      },
      false,
    );
  }

  private startDebate(): void {
    this.abstainIds = this.nextAbstain;
    this.nextAbstain = [];
    this.beginStage('debate', this.living(() => true), DEBATE_MS, () => this.startVote(1));
  }

  private startVote(round: number): void {
    this.voteRound = round;
    const voters = this.living((id) => !this.abstainIds.includes(id) && !this.idiotPardoned.has(id));
    this.beginStage('vote', voters, VOTE_MS, () => this.resolveVote());
  }

  private resolveVote(): void {
    if (this.judgeCalled && this.voteRound === 1) {
      this.judgeCalled = false;
      this.startVote(2);
      return;
    }
    const counts = new Map<string, number>();
    for (const [voter, action] of this.acted) {
      if (action.type !== 'vote' || action.targetId === null || this.idiotPardoned.has(voter)) continue;
      counts.set(action.targetId, (counts.get(action.targetId) ?? 0) + 1);
    }
    this.lastTally = Object.fromEntries(counts);

    const tops = topOf(counts);
    let victim: string | null = null;
    let tie = false;
    let pardoned: string | null = null;
    if (tops.length > 1) {
      tie = true;
      const scapegoat = this.living((id) => this.roleOf(id) === 'scapegoat')[0];
      if (scapegoat) victim = scapegoat;
      else if (this.voteRound === 1) {
        this.startVote(2);
        return;
      }
    } else if (tops.length === 1) {
      const [target] = tops;
      if (this.roleOf(target) === 'village-idiot' && !this.idiotPardoned.has(target)) {
        this.idiotPardoned.add(target);
        pardoned = target;
      } else {
        victim = target;
      }
    }
    this.resolveVictim(victim, tie, pardoned);
  }

  private resolveVictim(victim: string | null, tie: boolean, pardoned: string | null): void {
    const devoted = victim ? this.living((id) => id !== victim && this.roleOf(id) === 'devoted-servant')[0] : undefined;
    if (victim && devoted && !['village-idiot', 'puppeteer'].includes(this.roleOf(victim))) {
      this.devotedRole = this.roleOf(victim);
      this.beginStage('devoted', [devoted], DEVOTED_MS, () => {
        this.devotedRole = null;
        this.finishVote(victim, tie, pardoned);
      });
      return;
    }
    this.finishVote(victim, tie, pardoned);
  }

  private finishVote(victim: string | null, tie: boolean, pardoned: string | null): void {
    const scapegoatDied = victim !== null && this.roleOf(victim) === 'scapegoat';
    const died = victim ? this.kill(victim) : [];
    this.announcement = {
      kind: 'vote',
      deathIds: unique(died),
      bearGrowl: false,
      tie,
      pardonedId: pardoned,
      absorbedIds: [],
    };
    this.beginStage('reveal', [], REVEAL_MS, () => {
      this.drainHunters(() => {
        if (this.checkWin()) return;
        if (scapegoatDied && victim) {
          this.beginStage('scapegoat', [victim], SCAPEGOAT_MS, () => this.endDay(), false);
          return;
        }
        this.endDay();
      });
    });
  }

  private endDay(): void {
    if (!this.checkWin()) this.startNight();
  }

  /** Marks a player dead, cascading heartbreak to a lover and queuing a Hunter's shot. */
  private kill(id: string): string[] {
    if (!this.alive.has(id)) return [];
    this.alive.delete(id);
    this.revealed.set(id, this.roles.get(id)!);
    const died = [id];
    const partner = this.partnerOf(id);
    if (partner && this.alive.has(partner)) died.push(...this.kill(partner));
    if (this.roleOf(id) === 'hunter' && !this.left.has(id)) this.hunterQueue.push(id);
    return died;
  }

  private checkWin(): boolean {
    const alive = this.living(() => true);
    const wolves = alive.filter((id) => isWerewolfTeam(this.roleOf(id)));
    const villagers = alive.filter((id) => !wolves.includes(id));
    if (this.lovers && alive.length === 2 && alive.includes(this.lovers[0]) && alive.includes(this.lovers[1]) && wolves.length === 1) {
      return this.finish('lovers', alive);
    }
    if (wolves.length === 0) return this.finish('villagers', villagers);
    if (wolves.length >= villagers.length) return this.finish('werewolves', wolves);
    return false;
  }

  private finish(winner: ParanormalWinner, winnerIds: string[]): true {
    this.clearTimers();
    this.onEnd = null;
    this.stage = 'finished';
    this.winner = winner;
    this.winnerIds = winnerIds;
    this.onChange();
    return true;
  }

  private targetsFor(playerId: string): string[] {
    const others = (predicate: (id: string) => boolean = () => true) =>
      this.living((id) => id !== playerId && predicate(id));
    switch (this.stage) {
      case 'night-cupid':
        return this.living(() => true);
      case 'night-monkey':
        return others((id) => !(this.reveals.get(playerId) ?? []).some((r) => r.id === id));
      case 'night-seer':
        return others();
      case 'night-wolves':
        return this.living((id) => !isWerewolfTeam(this.roleOf(id)));
      case 'night-mother':
        return this.living(() => true);
      case 'night-witch':
        return others();
      case 'night-colossus':
        return this.living((id) => isWerewolfTeam(this.roleOf(id)));
      case 'vote':
        return others();
      case 'hunter':
        return others();
      case 'scapegoat':
        return this.living(() => true);
      default:
        return [];
    }
  }

  private pickCount(): number {
    if (this.stage === 'night-cupid') return 2;
    if (this.stage === 'scapegoat') return Math.floor(this.living(() => true).length / 2);
    return 1;
  }

  private monkeyCandidates(playerId: string): string[] {
    const seen = this.reveals.get(playerId) ?? [];
    return this.living((id) => id !== playerId && !seen.some((r) => r.id === id));
  }

  private addReveal(viewer: string, target: string): void {
    const list = this.reveals.get(viewer) ?? [];
    list.push({ id: target, role: this.roleOf(target) });
    this.reveals.set(viewer, list);
  }

  private roleOf(id: string): ParanormalRole {
    return this.actingAs.get(id) ?? this.roles.get(id)!;
  }

  private partnerOf(id: string): string | null {
    if (!this.lovers) return null;
    if (this.lovers[0] === id) return this.lovers[1];
    if (this.lovers[1] === id) return this.lovers[0];
    return null;
  }

  private living(predicate: (id: string) => boolean): string[] {
    return this.seats.filter((id) => this.alive.has(id) && predicate(id));
  }
}
