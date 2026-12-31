import { randomBytes, randomInt } from 'node:crypto';
import {
  GAMES,
  ROOM_CODE_LENGTH,
  type Language,
  type ParanormalRole,
  type RoomState,
  type Player,
  type SessionStandings,
  type TowerSetup,
} from './shared.js';
import type { TriviaRoyale } from './games/trivia-royale.js';
import { PARANORMAL_DEFAULT_SPECIALS, type ParanormalVillage } from './games/paranormal-village.js';
import type { DoodleDuel } from './games/doodle-duel.js';
import type { DeadShift } from './games/deadshift.js';
import type { Gunrunners } from './games/gunrunners.js';
import type { TowerBlasters } from './games/tower-blasters.js';
import type { ReactionRace } from './games/reaction-race.js';

// Omits easily confused characters (0/O, 1/I/L) since codes are typed on phones.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export interface Room {
  code: string;
  hostId: string;
  hostResumeToken: string;
  remoteToken: string;
  paused: boolean;
  players: Map<string, Player>;
  playerSockets: Map<string, string>;
  socketPlayers: Map<string, string>;
  playerResumeTokens: Map<string, string>;
  phase: RoomState['phase'];
  language: Language;
  theme: RoomState['theme'];
  selectedGameId: string | null;
  /** Running Trivia Royale game, if one has been started from the lobby. */
  trivia: TriviaRoyale | null;
  /** Running Paranormal Village game, if one has been started from the lobby. */
  paranormal: ParanormalVillage | null;
  /** Lobby role setup for Paranormal Village. */
  paranormalSpecials: ParanormalRole[];
  /** Running Doodle Duel game, if one has been started from the lobby. */
  doodle: DoodleDuel | null;
  deadshift: DeadShift | null;
  deadshiftTeam: string;
  gunrunners: Gunrunners | null;
  towerSetup: TowerSetup;
  tower: TowerBlasters | null;
  reactionRace: ReactionRace | null;
  session: SessionStandings;
  /** Whether the running game's result has already been added to the session standings. */
  sessionSettled: boolean;
}

/** Durable lobby state, enough to rebuild a room after a server restart. Running games are not kept. */
export interface RoomSnapshot {
  version: 1;
  savedAt: number;
  code: string;
  hostResumeToken: string;
  remoteToken: string;
  language: Language;
  theme: RoomState['theme'];
  selectedGameId: string | null;
  paranormalSpecials: ParanormalRole[];
  deadshiftTeam: string;
  towerSetup: TowerSetup;
  players: Player[];
  playerResumeTokens: [string, string][];
  session: SessionStandings;
}

function emptySession(): SessionStandings {
  return { scores: {}, gamesPlayed: 0, lastAwards: null, lastGameId: null };
}

export class RoomStore {
  private rooms = new Map<string, Room>();

  create(hostId: string): Room {
    const room: Room = {
      code: this.generateCode(),
      hostId,
      hostResumeToken: randomBytes(32).toString('base64url'),
      remoteToken: randomBytes(32).toString('base64url'),
      paused: false,
      players: new Map(),
      playerSockets: new Map(),
      socketPlayers: new Map(),
      playerResumeTokens: new Map(),
      phase: 'lobby',
      language: 'en',
      theme: 'day',
      selectedGameId: null,
      trivia: null,
      paranormal: null,
      paranormalSpecials: [...PARANORMAL_DEFAULT_SPECIALS],
      doodle: null,
      deadshift: null,
      deadshiftTeam: '',
      gunrunners: null,
      towerSetup: { teamCount: 0, teams: {} },
      tower: null,
      reactionRace: null,
      session: emptySession(),
      sessionSettled: false,
    };
    this.rooms.set(room.code, room);
    return room;
  }

  /** Rebuilds a room in the lobby from a snapshot. Players stay listed until their phones reconnect or time out. */
  restore(snapshot: RoomSnapshot, hostId: string): Room {
    const existing = this.rooms.get(snapshot.code);
    if (existing) return existing;
    const room = this.create(hostId);
    this.rooms.delete(room.code);
    Object.assign(room, {
      code: snapshot.code,
      hostResumeToken: snapshot.hostResumeToken,
      remoteToken: snapshot.remoteToken,
      language: snapshot.language,
      theme: snapshot.theme,
      selectedGameId: snapshot.selectedGameId,
      paranormalSpecials: [...snapshot.paranormalSpecials],
      deadshiftTeam: snapshot.deadshiftTeam,
      towerSetup: { teamCount: snapshot.towerSetup.teamCount, teams: { ...snapshot.towerSetup.teams } },
      players: new Map(snapshot.players.map((player) => [player.id, { ...player }])),
      playerResumeTokens: new Map(snapshot.playerResumeTokens),
      session: { ...emptySession(), ...snapshot.session, scores: { ...snapshot.session.scores } },
    });
    this.rooms.set(room.code, room);
    return room;
  }

  get(code: string): Room | undefined {
    return this.rooms.get(code.trim().toUpperCase());
  }

  findHostedBy(socketId: string): Room | undefined {
    for (const room of this.rooms.values()) {
      if (room.hostId === socketId) return room;
    }
    return undefined;
  }

  findByHostToken(token: string): Room | undefined {
    for (const room of this.rooms.values()) {
      if (room.hostResumeToken === token) return room;
    }
    return undefined;
  }

  findJoinedBy(socketId: string): Room | undefined {
    for (const room of this.rooms.values()) {
      if (room.socketPlayers.has(socketId)) return room;
    }
    return undefined;
  }

  playerIdForSocket(room: Room, socketId: string): string | undefined {
    return room.socketPlayers.get(socketId);
  }

  delete(code: string): void {
    this.rooms.delete(code);
  }

  clearForTesting(): void {
    this.rooms.clear();
  }

  private generateCode(): string {
    let code: string;
    do {
      code = Array.from({ length: ROOM_CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
    } while (this.rooms.has(code));
    return code;
  }
}

export function toSnapshot(room: Room): RoomSnapshot {
  return {
    version: 1,
    savedAt: Date.now(),
    code: room.code,
    hostResumeToken: room.hostResumeToken,
    remoteToken: room.remoteToken,
    language: room.language,
    theme: room.theme,
    selectedGameId: room.selectedGameId,
    paranormalSpecials: [...room.paranormalSpecials],
    deadshiftTeam: room.deadshiftTeam,
    towerSetup: { teamCount: room.towerSetup.teamCount, teams: { ...room.towerSetup.teams } },
    players: [...room.players.values()],
    playerResumeTokens: [...room.playerResumeTokens],
    session: { ...room.session, scores: { ...room.session.scores } },
  };
}

export function toRoomState(room: Room): RoomState {
  return {
    code: room.code,
    session: { ...room.session, scores: { ...room.session.scores } },
    players: [...room.players.values()],
    phase: room.phase,
    paused: room.paused,
    language: room.language,
    theme: room.theme,
    selectedGameId: room.selectedGameId,
    game: room.trivia?.view() ?? null,
    paranormal: room.paranormal?.view() ?? null,
    paranormalSpecials: [...room.paranormalSpecials],
    doodle: room.doodle?.view() ?? null,
    deadshift: room.deadshift?.view() ?? null,
    deadshiftTeam: room.deadshiftTeam,
    gunrunners: room.gunrunners?.view() ?? null,
    towerSetup: { teamCount: room.towerSetup.teamCount, teams: { ...room.towerSetup.teams } },
    tower: room.tower?.view() ?? null,
    reactionRace: room.reactionRace?.view() ?? null,
  };
}

export function findGame(gameId: string | null) {
  return GAMES.find((game) => game.id === gameId);
}
