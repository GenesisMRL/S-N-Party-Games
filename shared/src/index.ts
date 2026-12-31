import type { Language } from './i18n.js';
import type { DoodleAction, DoodleDuelView, DoodlePrivateView } from './doodle.js';
import type { ParanormalAction, ParanormalPrivateView, ParanormalRole, ParanormalView } from './paranormal.js';
import type { DeadshiftAction, DeadshiftInput, DeadshiftView } from './deadshift.js';
import type { GunrunnersInput, GunrunnersView } from './gunrunners.js';
import type { TowerInput, TowerSetup, TowerShopItem, TowerTeamCount, TowerView } from './tower-blasters.js';
import type { ReactionRaceView } from './reaction-race.js';

export const ROOM_CODE_LENGTH = 4;
export const MAX_NAME_LENGTH = 16;
// Netlify's /socket.io/* route needs a non-empty path segment.
export const SOCKET_IO_PATH = '/socket.io/connect';
export const ROOM_THEMES = ['day', 'night'] as const;
export type RoomTheme = (typeof ROOM_THEMES)[number];

export interface GameInfo {
  id: string;
  name: string;
  description: Record<Language, string>;
  minPlayers: number;
  maxPlayers: number;
}

/** Registry of mini-games. Only games with an implementation show live game views. */
export const GAMES: GameInfo[] = [
  {
    id: 'trivia-royale',
    name: 'Trivia Royale',
    description: { en: 'Vote on themes, bet your points, then hold your tower. Only one survives.', pt: 'Vote nos temas, aposte os seus pontos e defenda a sua torre. Só um sobrevive.' },
    minPlayers: 2,
    maxPlayers: 20,
  },
  {
    id: 'paranormal-village',
    name: 'Paranormal Village',
    description: { en: 'Werewolves of Miller\'s Hollow: hunt the wolves by night, hang suspects by day.', pt: 'Descubra os lobisomens durante a noite e vote nos suspeitos durante o dia.' },
    minPlayers: 8,
    maxPlayers: 18,
  },
  {
    id: 'deadshift',
    name: 'DeadShift',
    description: { en: 'Fight together through endless waves of the undead.', pt: 'Lutem juntos contra vagas intermináveis de mortos-vivos.' },
    minPlayers: 2,
    maxPlayers: 8,
  },
  {
    id: 'gunrunners',
    name: 'Gunrunners',
    description: { en: 'Race through the wasteland and fight for the finish.', pt: 'Corra pelo deserto e lute até à meta.' },
    minPlayers: 2,
    maxPlayers: 8,
  },
  {
    id: 'tower-blasters',
    name: 'Tower Blasters',
    description: { en: 'Take turns blasting rivals across a destructible battlefield.', pt: 'Revezem-se a disparar contra os rivais num campo de batalha destrutível.' },
    minPlayers: 2,
    maxPlayers: 20,
  },
  {
    id: 'reaction-race',
    name: 'Reaction Race',
    description: { en: 'React to racing challenges and be first across the finish line.', pt: 'Reaja aos desafios da corrida e seja o primeiro a chegar à meta.' },
    minPlayers: 2,
    maxPlayers: 20,
  },
  {
    id: 'doodle-duel',
    name: 'Doodle Duel',
    description: { en: 'Draw on your phone, guess on the TV.', pt: 'Desenhe no telemóvel e adivinhe o que aparece na TV.' },
    minPlayers: 3,
    maxPlayers: 20,
  },
];

/** Colour-blind-safe player colours (Okabe–Ito based). Every player also gets a shape so colour is never the only cue. */
export const PLAYER_COLORS = ['#e69f00', '#56b4e9', '#009e73', '#f0e442', '#0072b2', '#d55e00', '#cc79a7', '#f4f4f4'] as const;
export const PLAYER_MARKS = ['circle', 'triangle', 'square', 'diamond', 'star', 'plus', 'hexagon', 'ring'] as const;
export type PlayerMark = (typeof PLAYER_MARKS)[number];
export const playerColorIndex = (character: number) => character % PLAYER_COLORS.length;
export const playerMarkIndex = (character: number) => (character >>> 16) % PLAYER_MARKS.length;

export interface Player {
  id: string;
  name: string;
  character: number;
}

/** Acts of Trivia Royale: theme rounds, high-stakes bets, then the tower climb. */
export type TriviaAct = 1 | 2 | 3;

export type TriviaStage =
  | 'rules'
  /** Act 1: players vote on the theme for the next 6 questions. */
  | 'theme-vote'
  /** Act 2: the theme is shown and players lock a bet before the question. */
  | 'bet'
  | 'question'
  /** Answer revealed. Act 3 may follow with a target stage. */
  | 'reveal'
  /** Act 3: the first correct answerer picks a tower to topple. */
  | 'target'
  | 'finished';

export interface TriviaRoyaleView {
  act: TriviaAct;
  stage: TriviaStage;
  /** Act 1 round (1-3). Null outside act 1. */
  round: number | null;
  totalRounds: number;
  /** Question number within the current act (1-based). */
  questionNumber: number;
  /** Null in act 3, which has no question cap. */
  totalQuestions: number | null;
  theme: string | null;
  /** Theme options during a vote. */
  themeOptions: string[] | null;
  /** Vote counts per theme option, in the same order as themeOptions. */
  themeVotes: number[] | null;
  votedIds: string[];
  /** Players who have locked a bet this question (amounts stay private until the reveal). */
  betIds: string[];
  question: { text: string; choices: string[] } | null;
  /** Milliseconds until the current stage ends. Relative, so client clocks don't matter. */
  endsInMs: number | null;
  answeredIds: string[];
  /** Players who are still in the game. */
  activeIds: string[];
  /** Players who left the room mid-game. */
  leftIds: string[];
  /** Act 3 players whose towers fell too low to keep playing. */
  eliminatedIds: string[];
  /** Points for each player. In act 3 these are tower heights in blocks (0 to TRIVIA_TOWER_MAX). */
  scores: Record<string, number>;
  reveal: {
    correctIndex: number;
    choiceCounts: number[];
    correctIds: string[];
    /** Players who answered wrong or not at all. */
    wrongIds: string[];
    /** Score change for each player on this question. */
    deltas: Record<string, number>;
    /** First player to answer correctly in act 3. */
    firstCorrectId: string | null;
    /** Tower toppled by the first correct answerer in act 3. */
    targetedId: string | null;
  } | null;
  /** Player picking a tower to topple during the target stage. */
  targetPickerId: string | null;
  winnerIds: string[];
  /** Theme names and the current question in every language, so each phone can use its own. */
  translations: Record<Language, TriviaLocalized>;
}

export interface TriviaLocalized {
  theme: string | null;
  themeOptions: string[] | null;
  question: { text: string; choices: string[] } | null;
}

/** Act 3 towers start between these heights (blocks), scaled by each player's act 2 score. */
export const TRIVIA_TOWER_MIN_START = 40;
export const TRIVIA_TOWER_MAX = 100;

export * from './i18n.js';
export * from './paranormal.js';
export * from './doodle.js';
export * from './deadshift.js';
export * from './gunrunners.js';
export * from './tower-blasters.js';
export * from './reaction-race.js';

/** Party-night points across games played in this room. Keyed by player ID. */
export interface SessionStandings {
  scores: Record<string, number>;
  gamesPlayed: number;
  /** Points awarded by the most recently finished game. */
  lastAwards: Record<string, number> | null;
  lastGameId: string | null;
}

export interface RoomState {
  code: string;
  session: SessionStandings;
  players: Player[];
  phase: 'lobby' | 'playing';
  paused: boolean;
  /** Language for the TV, phones, and question text. Changed from the lobby only. */
  language: Language;
  theme: RoomTheme;
  selectedGameId: string | null;
  /** Live Trivia Royale state while that game runs; null otherwise. */
  game: TriviaRoyaleView | null;
  /** Public Paranormal Village state while that game runs; null otherwise. */
  paranormal: ParanormalView | null;
  /** Lobby role setup for Paranormal Village. Werewolves and Simple Villagers fill the other seats. */
  paranormalSpecials: ParanormalRole[];
  /** Live Doodle Duel state while that game runs; null otherwise. */
  doodle: DoodleDuelView | null;
  deadshift: DeadshiftView | null;
  deadshiftTeam: string;
  gunrunners: GunrunnersView | null;
  towerSetup: TowerSetup;
  tower: TowerView | null;
  reactionRace: ReactionRaceView | null;
}

export interface RoomPreview {
  code: string;
  phase: RoomState['phase'];
  language: Language;
  theme: RoomTheme;
  selectedGameId: string | null;
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export interface ClientToServerEvents {
  'tv:create-room': (ack: (result: Result<RoomState & { hostResumeToken: string }>) => void) => void;
  'tv:resume-room': (token: string, ack: (result: Result<RoomState>) => void) => void;
  'tv:remote-token': (ack: (result: Result<string>) => void) => void;
  'remote:join': (payload: { code: string; token: string }, ack: (result: Result<RoomState>) => void) => void;
  'tv:set-paused': (paused: boolean, ack: (result: Result<null>) => void) => void;
  'tv:select-game': (gameId: string) => void;
  'tv:set-language': (language: Language, ack: (result: Result<null>) => void) => void;
  'tv:set-theme': (theme: RoomTheme, ack: (result: Result<null>) => void) => void;
  'tv:start-game': () => void;
  'tv:trivia-continue': (act: TriviaAct, ack: (result: Result<null>) => void) => void;
  'tv:back-to-lobby': () => void;
  'tv:reset-session': (ack: (result: Result<null>) => void) => void;
  /** TV or paired remote removes a player from the room. They may join again. */
  'tv:kick-player': (playerId: string, ack: (result: Result<null>) => void) => void;
  'player:join': (
    payload: { roomCode: string; name: string; resumeToken?: string },
    ack: (result: Result<{ playerId: string; resumeToken: string; state: RoomState }>) => void,
  ) => void;
  'player:preview-room': (roomCode: string, ack: (result: Result<RoomPreview>) => void) => void;
  'player:answer': (payload: { choice: number }, ack: (result: Result<null>) => void) => void;
  'player:vote': (payload: { index: number }, ack: (result: Result<null>) => void) => void;
  'player:bet': (payload: { amount: number }, ack: (result: Result<null>) => void) => void;
  'player:target': (payload: { playerId: string }, ack: (result: Result<null>) => void) => void;
  'tv:set-paranormal-specials': (specials: ParanormalRole[], ack: (result: Result<null>) => void) => void;
  'player:paranormal': (action: ParanormalAction, ack: (result: Result<null>) => void) => void;
  'player:doodle': (action: DoodleAction, ack: (result: Result<null>) => void) => void;
  'tv:set-deadshift-team': (team: string, ack: (result: Result<null>) => void) => void;
  'player:deadshift-input': (input: DeadshiftInput) => void;
  'player:deadshift': (action: DeadshiftAction, ack: (result: Result<null>) => void) => void;
  'player:gunrunners-input': (input: GunrunnersInput) => void;
  'player:gunrunners-action': (action: 'item' | 'recover', ack: (result: Result<null>) => void) => void;
  'tv:set-tower-mode': (teamCount: TowerTeamCount, ack: (result: Result<null>) => void) => void;
  'player:tower-team': (team: number, ack: (result: Result<null>) => void) => void;
  'player:tower-input': (input: TowerInput) => void;
  'player:tower-fire': (input: TowerInput, ack: (result: Result<null>) => void) => void;
  'player:tower-jump': (ack: (result: Result<null>) => void) => void;
  'player:tower-buy': (item: TowerShopItem, ack: (result: Result<null>) => void) => void;
  /** `pressedAt` is the phone's tap time converted to server `Date.now()` time via clock sync. */
  'player:reaction': (payload: { round: number; pressedAt?: number }, ack: (result: Result<null>) => void) => void;
  /** Clock-sync ping; acknowledged with the server's `Date.now()`. */
  'player:clock-sync': (clientSentAt: number, ack: (serverNow: number) => void) => void;
}

export interface ServerToClientEvents {
  'session:heartbeat': () => void;
  'room:state': (state: RoomState) => void;
  'room:closed': (reason: string) => void;
  /** Sent to a player's phone after the TV removed them from the room. */
  'player:kicked': () => void;
  /** Secret Paranormal Village state, sent only to the player it belongs to. */
  'paranormal:private': (view: ParanormalPrivateView) => void;
  /** Secret Doodle Duel state, sent only to the player it belongs to. */
  'doodle:private': (view: DoodlePrivateView) => void;
}
