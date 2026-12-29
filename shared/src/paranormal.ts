/** Paranormal Village: a Werewolves of Miller's Hollow style game for 8-18 players. */

export const PARANORMAL_ROLES = [
  'werewolf',
  'mighty-wolf-mother',
  'simple-villager',
  'little-girl',
  'seer',
  'witch',
  'cupid',
  'hunter',
  'bear-tamer',
  'village-idiot',
  'wandering-judge',
  'actor',
  'devoted-servant',
  'scapegoat',
  'puppeteer',
  'wise-monkey',
  'colossus',
] as const;

export type ParanormalRole = (typeof PARANORMAL_ROLES)[number];

/** Roles the host can switch on in the lobby. Werewolves and Simple Villagers fill the remaining seats. */
export const PARANORMAL_SPECIALS: readonly ParanormalRole[] = PARANORMAL_ROLES.filter(
  (role) => role !== 'werewolf' && role !== 'simple-villager',
);

export const PARANORMAL_MIN_PLAYERS = 8;
export const PARANORMAL_MAX_PLAYERS = 18;

/** Werewolves (including the Mighty Wolf-Mother) per player count, from the rulebook's role table. */
const WEREWOLF_COUNT: Record<number, number> = {
  8: 2,
  9: 3,
  10: 3,
  11: 3,
  12: 4,
  13: 4,
  14: 4,
  15: 4,
  16: 5,
  17: 5,
  18: 5,
};

export function paranormalWerewolfCount(players: number): number | null {
  return WEREWOLF_COUNT[players] ?? null;
}

export function isWerewolfTeam(role: ParanormalRole): boolean {
  return role === 'werewolf' || role === 'mighty-wolf-mother';
}

/**
 * Checks a custom role setup. The Mighty Wolf-Mother takes one werewolf seat, so every
 * other special must fit in the villager seats. Returns the most villager specials allowed, or null if valid.
 */
export function paranormalSetupError(players: number, specials: readonly ParanormalRole[]): { max: number } | null {
  const werewolves = paranormalWerewolfCount(players);
  if (werewolves === null) return null;
  const villagerSeats = players - werewolves;
  const villagerSpecials = specials.filter((role) => role !== 'mighty-wolf-mother').length;
  return villagerSpecials > villagerSeats ? { max: villagerSeats } : null;
}

export type ParanormalStage =
  /** Everyone acknowledges their role before night 1. */
  | 'roles'
  | 'night-cupid'
  | 'night-actor'
  | 'night-monkey'
  | 'night-seer'
  | 'night-spy'
  | 'night-wolves'
  | 'night-mother'
  | 'night-witch'
  | 'night-colossus'
  /** Morning: victims are announced and the Bear Tamer may growl. */
  | 'dawn'
  | 'debate'
  | 'vote'
  /** Devoted Servant decides whether to take the role of the player the village voted out. */
  | 'devoted'
  /** Short pause showing who left the game. */
  | 'reveal'
  | 'hunter'
  | 'scapegoat'
  | 'finished';

export type ParanormalWinner = 'villagers' | 'werewolves' | 'lovers';

export interface ParanormalReveal {
  id: string;
  role: ParanormalRole;
}

export interface ParanormalAnnouncement {
  kind: 'dawn' | 'vote' | 'hunter';
  /** Players who died in this announcement. Their roles are in revealedRoles. */
  deathIds: string[];
  bearGrowl: boolean;
  tie: boolean;
  /** Village Idiot who was pardoned instead of eliminated. */
  pardonedId: string | null;
  /** Puppeteers whose puppet took the werewolves' hit instead. */
  absorbedIds: string[];
}

/** Public state shown on the TV and to every phone. Secret roles never appear here. */
export interface ParanormalView {
  stage: ParanormalStage;
  /** Current night number (0 before the first night). */
  night: number;
  endsInMs: number | null;
  /** Seat order, used for the Bear Tamer's neighbours. */
  playerIds: string[];
  aliveIds: string[];
  /** Roles of players who are out. Revealed on death. */
  revealedRoles: Record<string, ParanormalRole>;
  /** Players the current debate or vote is waiting on. Empty during night stages so no role is leaked. */
  awaitingIds: string[];
  doneIds: string[];
  /** Players who tapped Ready to vote during the debate. */
  readyIds: string[];
  voteRound: number;
  voteCounts: Record<string, number>;
  /** Players abstaining from the current vote, chosen by the Scapegoat. */
  abstainIds: string[];
  announcement: ParanormalAnnouncement | null;
  winner: ParanormalWinner | null;
  winnerIds: string[];
}

/** Secret view for one player, sent only to that player's phone. */
export interface ParanormalPrivateView {
  role: ParanormalRole;
  /** Emblem the Actor is borrowing this night, or null. */
  actingAs: ParanormalRole | null;
  team: 'werewolves' | 'villagers';
  alive: boolean;
  /** Werewolf team members, shown only to werewolves. */
  allyIds: string[];
  loverId: string | null;
  /** Roles this player has discovered (Seer, Wise Monkey, borrowed Seer). */
  reveals: ParanormalReveal[];
  /** Whether this player must act in the current stage. */
  canAct: boolean;
  targetIds: string[];
  /** How many targets this player must pick (2 for Cupid, the Scapegoat's cap otherwise). */
  pickCount: number;
  /** Emblems the Actor can borrow tonight. */
  actorChoices: ParanormalRole[];
  /** The wolves' victim, shown to the Witch during the Witch stage. */
  victimId: string | null;
  healAvailable: boolean;
  poisonAvailable: boolean;
  /** Wise Monkey has found a villager and is choosing whether to keep going. */
  monkeyDecide: boolean;
  /** Role of the player the village just voted out, shown to the Devoted Servant. */
  devotedRole: ParanormalRole | null;
  /** Puppeteer whose puppet took a hit. Cannot speak, can still vote. */
  muted: boolean;
  canVote: boolean;
  judgeAvailable: boolean;
  spying: boolean;
}

export type ParanormalAction =
  | { type: 'ready' }
  | { type: 'cupid'; lovers: [string, string] }
  | { type: 'actor'; role: ParanormalRole | null }
  | { type: 'monkey'; targetId: string }
  | { type: 'monkey-continue'; keepGoing: boolean }
  | { type: 'seer'; targetId: string }
  | { type: 'spy'; spy: boolean }
  | { type: 'wolf-vote'; targetId: string }
  | { type: 'mother'; targetId: string }
  | { type: 'witch'; heal: boolean; poisonId: string | null }
  | { type: 'colossus'; targetId: string }
  | { type: 'vote'; targetId: string | null }
  | { type: 'judge' }
  | { type: 'devoted'; take: boolean }
  | { type: 'hunter'; targetId: string }
  | { type: 'scapegoat'; abstainIds: string[] };
