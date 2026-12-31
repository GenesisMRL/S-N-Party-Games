import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server, type Socket } from 'socket.io';
import {
  LANGUAGES,
  ROOM_THEMES,
  DEADSHIFT_TEAM_NAME_LENGTH,
  MAX_NAME_LENGTH,
  t,
  PARANORMAL_SPECIALS,
  SOCKET_IO_PATH,
  paranormalSetupError,
  playerColorIndex,
  playerMarkIndex,
  PLAYER_COLORS,
  PLAYER_MARKS,
  towerSetupValid,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from './shared.js';
import { RoomStore, findGame, toRoomState, toSnapshot, type Room } from './rooms.js';
import { deleteRoomSnapshot, loadRoomSnapshot, loadRoomSnapshotByHostToken, saveRoomSnapshot } from './room-persistence.js';
import { settleSessionScores } from './session-scores.js';
import { TriviaRoyale } from './games/trivia-royale.js';
import { ParanormalVillage } from './games/paranormal-village.js';
import { DoodleDuel } from './games/doodle-duel.js';
import { DeadShift } from './games/deadshift.js';
import { Gunrunners } from './games/gunrunners.js';
import { TowerBlasters } from './games/tower-blasters.js';
import { ReactionRace, reactionClockFor } from './games/reaction-race.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

/** Random look whose colour and shape differ from everyone already in the room, while there are enough to go round. */
function uniqueCharacter(players: { character: number }[]): number {
  const colors = new Set(players.map((player) => playerColorIndex(player.character)));
  const marks = new Set(players.map((player) => playerMarkIndex(player.character)));
  let fallback = 0;
  for (let attempt = 0; attempt < 400; attempt++) {
    const seed = Math.floor(Math.random() * 0x1000000);
    if (attempt === 0) fallback = seed;
    const colorFree = colors.size >= PLAYER_COLORS.length || !colors.has(playerColorIndex(seed));
    const markFree = marks.size >= PLAYER_MARKS.length || !marks.has(playerMarkIndex(seed));
    if (colorFree && markFree) return seed;
  }
  return fallback;
}

const here = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(here, '../../client/dist');

/** First non-internal IPv4 address, so phones on the same Wi-Fi can reach the TV's room. */
function getLanAddress(): string {
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.family === 'IPv4' && !address.internal) return address.address;
    }
  }
  return 'localhost';
}

const app = express();
app.get('/api/network', (_req, res) => {
  res.json({ ip: getLanAddress() });
});

// Production: serve the built SPA. In development, Vite serves it and proxies /socket.io here.
app.use(express.static(clientDist));
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
  res.sendFile(path.join(clientDist, 'index.html'), (err) => {
    if (err) res.status(404).send('Client not built. Run `npm run dev` or `npm run build`.');
  });
});

export const httpServer = http.createServer(app);
const RECOVERY_MS = 45_000;
const recoverableReasons = new Set(['transport error', 'transport close', 'forced close', 'ping timeout']);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  path: SOCKET_IO_PATH,
  connectionStateRecovery: { maxDisconnectionDuration: RECOVERY_MS * 2, skipMiddlewares: false },
});
const rooms = new RoomStore();
const pendingDisconnects = new Map<string, NodeJS.Timeout>();
const remoteRooms = new Map<string, string>();
// Recovery needs a recent non-volatile packet, including during idle rooms and real-time games.
const heartbeat = setInterval(() => {
  if (io.engine.clientsCount > 0) io.emit('session:heartbeat');
}, 15_000);
heartbeat.unref();
httpServer.on('close', () => clearInterval(heartbeat));

const PERSIST_DELAY_MS = 300;
const PERSIST_REFRESH_MS = 60 * 60 * 1000;
const persistTimers = new Map<string, NodeJS.Timeout>();
const lastPersisted = new Map<string, { contents: string; at: number }>();

/** Saves the room's lobby state soon, skipping writes when nothing durable changed. */
function persist(room: Room): void {
  if (persistTimers.has(room.code)) return;
  const timer = setTimeout(() => {
    persistTimers.delete(room.code);
    if (rooms.get(room.code) !== room) return;
    const snapshot = toSnapshot(room);
    const contents = JSON.stringify({ ...snapshot, savedAt: 0 });
    const previous = lastPersisted.get(room.code);
    if (previous?.contents === contents && Date.now() - previous.at < PERSIST_REFRESH_MS) return;
    lastPersisted.set(room.code, { contents, at: Date.now() });
    saveRoomSnapshot(snapshot).catch((error: unknown) => {
      lastPersisted.delete(room.code);
      console.error(`Unable to save room ${room.code}:`, error);
    });
  }, PERSIST_DELAY_MS);
  timer.unref();
  persistTimers.set(room.code, timer);
}

/** Adds a just-finished game's results to the party standings. */
function settle(room: Room): void {
  if (settleSessionScores(room)) persist(room);
}

function broadcastState(room: Room): void {
  settle(room);
  persist(room);
  io.to(room.code).emit('room:state', toRoomState(room));
}

/** Finds a live room, or brings one back from its snapshot after a server restart. Restored rooms start in the lobby. */
async function restoreRoom(load: () => Promise<Room | undefined>, find: () => Room | undefined): Promise<Room | undefined> {
  try {
    return find() ?? await load();
  } catch (error) {
    console.error('Unable to restore room:', error);
    return undefined;
  }
}

function restoreSnapshot(snapshot: Awaited<ReturnType<typeof loadRoomSnapshot>>): Room | undefined {
  if (!snapshot) return undefined;
  const live = rooms.get(snapshot.code);
  if (live) return live;
  const room = rooms.restore(snapshot, '');
  // Phones and the TV must come back within the recovery window, as after a normal disconnect.
  const cleanup = setTimeout(() => {
    if (rooms.get(room.code) !== room) return;
    if (!io.sockets.sockets.get(room.hostId)?.connected) return closeRoom(room, 'The TV screen disconnected.');
    let changed = false;
    for (const playerId of [...room.players.keys()]) {
      if (room.playerSockets.has(playerId)) continue;
      room.players.delete(playerId);
      room.playerResumeTokens.delete(playerId);
      delete room.towerSetup.teams[playerId];
      changed = true;
    }
    if (changed) broadcastState(room);
  }, RECOVERY_MS);
  cleanup.unref();
  return room;
}

const roomByCode = (code: unknown) => typeof code !== 'string' ? Promise.resolve(undefined) : restoreRoom(
  async () => restoreSnapshot(await loadRoomSnapshot(code)),
  () => rooms.get(code),
);

/** Test hook that simulates a server restart by dropping live rooms but keeping their snapshots. */
export function forgetLiveRoomsForTesting(): void {
  for (const timer of persistTimers.values()) clearTimeout(timer);
  persistTimers.clear();
  lastPersisted.clear();
  rooms.clearForTesting();
}

/** Waits for pending room snapshots, for tests. */
export async function flushRoomSnapshotsForTesting(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, PERSIST_DELAY_MS + 50));
}

/** Pushes public state to the room, then each player's secret game views to their own phone. */
function broadcastGames(room: Room): void {
  broadcastState(room);
  for (const playerId of room.players.keys()) {
    const socketId = room.playerSockets.get(playerId);
    if (!socketId) continue;
    const paranormal = room.paranormal?.privateView(playerId);
    if (paranormal) io.to(socketId).emit('paranormal:private', paranormal);
    const doodle = room.doodle?.privateView(playerId);
    if (doodle) io.to(socketId).emit('doodle:private', doodle);
  }
}

function closeRoom(room: Room, reason: string): void {
  for (const socketId of room.socketPlayers.keys()) {
    const pending = pendingDisconnects.get(socketId);
    if (pending) clearTimeout(pending);
    pendingDisconnects.delete(socketId);
  }
  room.trivia?.dispose();
  room.paranormal?.dispose();
  room.doodle?.dispose();
  room.deadshift?.dispose();
  room.gunrunners?.dispose();
  room.tower?.dispose();
  room.reactionRace?.dispose();
  io.to(room.code).emit('room:closed', reason);
  io.socketsLeave(room.code);
  for (const [id, code] of remoteRooms) if (code === room.code) remoteRooms.delete(id);
  rooms.delete(room.code);
  clearTimeout(persistTimers.get(room.code));
  persistTimers.delete(room.code);
  lastPersisted.delete(room.code);
  deleteRoomSnapshot(room.code, room.hostResumeToken).catch((error: unknown) => console.error(`Unable to delete room ${room.code}:`, error));
}

function removePlayer(room: Room, playerId: string): void {
  const socketId = room.playerSockets.get(playerId);
  room.players.delete(playerId);
  room.playerSockets.delete(playerId);
  if (socketId) room.socketPlayers.delete(socketId);
  room.playerResumeTokens.delete(playerId);
  room.trivia?.removePlayer(playerId);
  room.paranormal?.removePlayer(playerId);
  room.doodle?.removePlayer(playerId);
  room.deadshift?.removePlayer(playerId);
  room.gunrunners?.removePlayer(playerId);
  room.tower?.removePlayer(playerId);
  room.reactionRace?.removePlayer(playerId);
  delete room.towerSetup.teams[playerId];
  broadcastGames(room);
}

io.on('connection', (socket: AppSocket) => {
  const controlledRoom = () => rooms.findHostedBy(socket.id) ?? rooms.get(remoteRooms.get(socket.id) ?? '');
  socket.use(([event, ...args], next) => {
    if (event.startsWith('player:') && rooms.findJoinedBy(socket.id)?.paused) {
      const ack = args.at(-1);
      if (typeof ack === 'function') ack({ ok: false, error: 'Game is paused.' });
      return;
    }
    next();
  });
  if (socket.recovered) {
    const pending = pendingDisconnects.get(socket.id);
    if (pending) clearTimeout(pending);
    pendingDisconnects.delete(socket.id);
    const room = rooms.findHostedBy(socket.id) ?? rooms.findJoinedBy(socket.id) ?? controlledRoom();
    if (room) {
      socket.emit('room:state', toRoomState(room));
      const playerId = rooms.playerIdForSocket(room, socket.id);
      const paranormal = playerId ? room.paranormal?.privateView(playerId) : null;
      if (paranormal) socket.emit('paranormal:private', paranormal);
      const doodle = playerId ? room.doodle?.privateView(playerId) : null;
      if (doodle) socket.emit('doodle:private', doodle);
    } else {
      for (const id of socket.rooms) if (id !== socket.id) void socket.leave(id);
      socket.emit('room:closed', 'The room is no longer available.');
    }
  }

  socket.on('tv:create-room', (ack) => {
    if (remoteRooms.has(socket.id) || rooms.findJoinedBy(socket.id)) return ack({ ok: false, error: 'This connection is already in a room.' });
    const previous = rooms.findHostedBy(socket.id);
    if (previous) closeRoom(previous, 'The TV started a new room');

    const room = rooms.create(socket.id);
    persist(room);
    socket.join(room.code);
    ack({ ok: true, data: { ...toRoomState(room), hostResumeToken: room.hostResumeToken } });
    socket.emit('room:state', toRoomState(room));
  });

  socket.on('tv:resume-room', async (token, ack) => {
    const room = typeof token === 'string'
      ? await restoreRoom(async () => restoreSnapshot(await loadRoomSnapshotByHostToken(token)), () => rooms.findByHostToken(token))
      : undefined;
    if (!room) return ack({ ok: false, error: 'The room is no longer available.' });
    const hosted = rooms.findHostedBy(socket.id);
    if (remoteRooms.has(socket.id) || rooms.findJoinedBy(socket.id) || (hosted && hosted !== room)) {
      return ack({ ok: false, error: 'This connection is already in a room.' });
    }
    if (room.hostId !== socket.id) {
      const previousId = room.hostId;
      room.hostId = socket.id;
      const pending = pendingDisconnects.get(previousId);
      if (pending) clearTimeout(pending);
      pendingDisconnects.delete(previousId);
      const previous = io.sockets.sockets.get(previousId);
      if (previous) {
        previous.leave(room.code);
        previous.emit('room:closed', 'The room was restored on another TV connection.');
      }
    }
    socket.join(room.code);
    ack({ ok: true, data: toRoomState(room) });
  });

  socket.on('tv:remote-token', (ack) => {
    const room = rooms.findHostedBy(socket.id);
    if (!room) return ack({ ok: false, error: 'Only the TV can request its remote code.' });
    ack({ ok: true, data: room.remoteToken });
  });

  socket.on('remote:join', async (payload, ack) => {
    if (!payload || typeof payload.code !== 'string' || typeof payload.token !== 'string') {
      return ack({ ok: false, error: 'Invalid remote code.' });
    }
    const room = await roomByCode(payload.code);
    if (!room || payload.token !== room.remoteToken) return ack({ ok: false, error: 'Invalid or expired remote code.' });
    if (rooms.findHostedBy(socket.id) || rooms.findJoinedBy(socket.id) || (remoteRooms.has(socket.id) && remoteRooms.get(socket.id) !== room.code)) {
      return ack({ ok: false, error: 'This connection is already in a room.' });
    }
    remoteRooms.set(socket.id, room.code);
    socket.join(room.code);
    ack({ ok: true, data: toRoomState(room) });
  });

  socket.on('tv:set-paused', (paused, ack) => {
    const room = controlledRoom();
    if (!room || room.phase !== 'playing') return ack({ ok: false, error: 'No game is running.' });
    if (typeof paused !== 'boolean') return ack({ ok: false, error: 'Invalid pause state.' });
    room.paused = paused;
    room.trivia?.setPaused(paused);
    room.paranormal?.setPaused(paused);
    room.doodle?.setPaused(paused);
    room.deadshift?.setPaused(paused);
    room.gunrunners?.setPaused(paused);
    room.tower?.setPaused(paused);
    room.reactionRace?.setPaused(paused);
    broadcastState(room);
    ack({ ok: true, data: null });
  });

  socket.on('tv:trivia-continue', (act, ack) => {
    const room = controlledRoom();
    if (!room?.trivia) return ack({ ok: false, error: 'No Trivia Royale game is running.' });
    const error = room.trivia.continueRules(act);
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });

  socket.on('tv:select-game', (gameId) => {
    const room = controlledRoom();
    if (!room || room.phase !== 'lobby' || !findGame(gameId)) return;
    room.selectedGameId = gameId;
    broadcastState(room);
  });

  socket.on('tv:set-language', (language, ack) => {
    const room = controlledRoom();
    if (!room) return ack({ ok: false, error: 'No room is open.' });
    if (room.phase !== 'lobby') return ack({ ok: false, error: 'Language can only change in the lobby.' });
    if (!LANGUAGES.includes(language)) return ack({ ok: false, error: 'Unsupported language.' });
    room.language = language;
    broadcastState(room);
    ack({ ok: true, data: null });
  });

  socket.on('tv:set-theme', (theme, ack) => {
    const room = controlledRoom();
    if (!room) return ack({ ok: false, error: 'Only the TV or its paired remote can change the room theme.' });
    if (!ROOM_THEMES.includes(theme)) return ack({ ok: false, error: 'Unsupported room theme.' });
    room.theme = theme;
    broadcastState(room);
    ack({ ok: true, data: null });
  });

  socket.on('tv:start-game', () => {
    const room = controlledRoom();
    const game = findGame(room?.selectedGameId ?? null);
    if (!room || !game || room.phase !== 'lobby') return;
    if (room.players.size < game.minPlayers || room.players.size > game.maxPlayers) return;
    if (game.id === 'paranormal-village' && paranormalSetupError(room.players.size, room.paranormalSpecials)) return;
    if (game.id === 'deadshift' && !room.deadshiftTeam) return;
    if (game.id === 'tower-blasters' && !towerSetupValid(room.towerSetup, [...room.players.keys()])) return;
    room.phase = 'playing';
    room.sessionSettled = false;
    room.session.lastAwards = null;
    if (game.id === 'trivia-royale') {
      room.trivia = new TriviaRoyale([...room.players.keys()], room.language, () => broadcastState(room));
      room.trivia.start();
    }
    if (game.id === 'paranormal-village') {
      room.paranormal = new ParanormalVillage([...room.players.keys()], room.paranormalSpecials, () =>
        broadcastGames(room),
      );
      room.paranormal.start();
    }
    if (game.id === 'doodle-duel') {
      room.doodle = new DoodleDuel([...room.players.keys()], room.language, () => broadcastGames(room));
      room.doodle.start();
    }
    if (game.id === 'deadshift') {
      room.deadshift = new DeadShift([...room.players.keys()], room.deadshiftTeam, () => {
        settle(room);
        const state = toRoomState(room);
        const destination = state.deadshift?.stage === 'finished' ? io.to(room.code) : io.volatile.to(room.code);
        destination.emit('room:state', state);
      });
      room.deadshift.start();
    }
    if (game.id === 'gunrunners') {
      room.gunrunners = new Gunrunners([...room.players.values()], () => {
        settle(room);
        const state = toRoomState(room);
        const destination = state.gunrunners?.stage === 'finished' ? io.to(room.code) : io.volatile.to(room.code);
        destination.emit('room:state', state);
      });
      room.gunrunners.start();
    }
    if (game.id === 'tower-blasters') {
      room.tower = new TowerBlasters([...room.players.values()], room.towerSetup, () => {
        settle(room);
        const state = toRoomState(room);
        const destination = state.tower?.stage === 'finished' ? io.to(room.code) : io.volatile.to(room.code);
        destination.emit('room:state', state);
      });
      room.tower.start();
    }
    if (game.id === 'reaction-race') {
      room.reactionRace = new ReactionRace([...room.players.values()], () => broadcastState(room));
      room.reactionRace.start();
    }
    broadcastGames(room);
  });

  socket.on('tv:back-to-lobby', () => {
    const room = controlledRoom();
    if (!room) return;
    room.trivia?.dispose();
    room.trivia = null;
    room.paranormal?.dispose();
    room.paranormal = null;
    room.doodle?.dispose();
    room.doodle = null;
    room.deadshift?.dispose();
    room.deadshift = null;
    room.gunrunners?.dispose();
    room.gunrunners = null;
    room.tower?.dispose();
    room.tower = null;
    room.reactionRace?.dispose();
    room.reactionRace = null;
    room.phase = 'lobby';
    room.paused = false;
    broadcastState(room);
  });

  socket.on('tv:kick-player', (playerId, ack) => {
    const room = controlledRoom();
    if (!room) return ack({ ok: false, error: 'Only the TV or its paired remote can remove players.' });
    if (typeof playerId !== 'string' || !room.players.has(playerId)) return ack({ ok: false, error: 'That player is no longer in the room.' });
    const socketId = room.playerSockets.get(playerId);
    if (socketId) {
      const pending = pendingDisconnects.get(socketId);
      if (pending) clearTimeout(pending);
      pendingDisconnects.delete(socketId);
    }
    removePlayer(room, playerId);
    const kicked = socketId ? io.sockets.sockets.get(socketId) : undefined;
    if (kicked) {
      kicked.leave(room.code);
      kicked.emit('player:kicked');
    }
    ack({ ok: true, data: null });
  });

  socket.on('tv:reset-session', (ack) => {
    const room = controlledRoom();
    if (!room) return ack({ ok: false, error: 'No room is open.' });
    if (room.phase !== 'lobby') return ack({ ok: false, error: 'Scores can only be reset in the lobby.' });
    room.session = { scores: {}, gamesPlayed: 0, lastAwards: null, lastGameId: null };
    broadcastState(room);
    ack({ ok: true, data: null });
  });

  socket.on('tv:set-paranormal-specials', (specials, ack) => {
    const room = controlledRoom();
    if (!room) return ack({ ok: false, error: 'No room is open.' });
    if (room.phase !== 'lobby') return ack({ ok: false, error: 'Roles can only change in the lobby.' });
    const unique = [...new Set(specials)];
    if (unique.some((role) => !PARANORMAL_SPECIALS.includes(role)) || unique.length !== specials.length) {
      return ack({ ok: false, error: 'Unsupported role selection.' });
    }
    room.paranormalSpecials = unique;
    broadcastState(room);
    ack({ ok: true, data: null });
  });

  socket.on('player:paranormal', (action, ack) => {
    const room = rooms.findJoinedBy(socket.id);
    if (!room?.paranormal) return ack({ ok: false, error: 'No Paranormal Village game is running.' });
    const playerId = rooms.playerIdForSocket(room, socket.id);
    if (!playerId) return ack({ ok: false, error: 'Player session not found.' });
    const error = room.paranormal.act(playerId, action);
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });


  socket.on('player:answer', ({ choice }, ack) => {
    const room = rooms.findJoinedBy(socket.id);
    if (!room?.trivia) return ack({ ok: false, error: 'No question is active right now.' });
    const playerId = rooms.playerIdForSocket(room, socket.id);
    if (!playerId) return ack({ ok: false, error: 'Player session not found.' });
    const error = room.trivia.answer(playerId, choice);
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });

  socket.on('player:vote', ({ index }, ack) => {
    const room = rooms.findJoinedBy(socket.id);
    if (!room?.trivia) return ack({ ok: false, error: 'Nothing to vote on right now.' });
    const playerId = rooms.playerIdForSocket(room, socket.id);
    if (!playerId) return ack({ ok: false, error: 'Player session not found.' });
    const error = room.trivia.vote(playerId, index);
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });

  socket.on('player:bet', ({ amount }, ack) => {
    const room = rooms.findJoinedBy(socket.id);
    if (!room?.trivia) return ack({ ok: false, error: 'Betting is closed right now.' });
    const playerId = rooms.playerIdForSocket(room, socket.id);
    if (!playerId) return ack({ ok: false, error: 'Player session not found.' });
    const error = room.trivia.bet(playerId, amount);
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });

  socket.on('player:target', ({ playerId }, ack) => {
    const room = rooms.findJoinedBy(socket.id);
    if (!room?.trivia) return ack({ ok: false, error: 'No tower can be targeted right now.' });
    const actorId = rooms.playerIdForSocket(room, socket.id);
    if (!actorId) return ack({ ok: false, error: 'Player session not found.' });
    const error = room.trivia.target(actorId, playerId);
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });

  socket.on('player:doodle', (action, ack) => {
    const room = rooms.findJoinedBy(socket.id);
    if (!room?.doodle) return ack({ ok: false, error: 'No Doodle Duel game is running.' });
    const playerId = rooms.playerIdForSocket(room, socket.id);
    if (!playerId) return ack({ ok: false, error: 'Player session not found.' });
    const error = room.doodle.act(playerId, action);
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });

  socket.on('tv:set-deadshift-team', (team, ack) => {
    const room = controlledRoom();
    if (!room || room.phase !== 'lobby') return ack({ ok: false, error: 'Team name can only be set in the lobby.' });
    if (typeof team !== 'string' || !team.trim() || team.trim().length > DEADSHIFT_TEAM_NAME_LENGTH) {
      return ack({ ok: false, error: `Team name must be 1-${DEADSHIFT_TEAM_NAME_LENGTH} characters.` });
    }
    room.deadshiftTeam = team.trim();
    broadcastState(room);
    ack({ ok: true, data: null });
  });

  socket.on('player:deadshift-input', (input) => {
    const room = rooms.findJoinedBy(socket.id);
    const playerId = room && rooms.playerIdForSocket(room, socket.id);
    if (playerId) room.deadshift?.setInput(playerId, input);
  });

  socket.on('player:deadshift', (action, ack) => {
    const room = rooms.findJoinedBy(socket.id);
    if (!room?.deadshift) return ack({ ok: false, error: 'No DeadShift game is running.' });
    const playerId = rooms.playerIdForSocket(room, socket.id);
    if (!playerId) return ack({ ok: false, error: 'Player session not found.' });
    const error = room.deadshift.act(playerId, action);
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });

  socket.on('player:gunrunners-input', (input) => {
    const room = rooms.findJoinedBy(socket.id);
    const playerId = room && rooms.playerIdForSocket(room, socket.id);
    if (playerId) room.gunrunners?.setInput(playerId, input);
  });

  socket.on('player:gunrunners-action', (action, ack) => {
    const room = rooms.findJoinedBy(socket.id);
    if (!room?.gunrunners) return ack({ ok: false, error: 'No Gunrunners race is running.' });
    const playerId = rooms.playerIdForSocket(room, socket.id);
    if (!playerId) return ack({ ok: false, error: 'Player session not found.' });
    const error = room.gunrunners.act(playerId, action);
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });

  socket.on('tv:set-tower-mode', (teamCount, ack) => {
    const room = controlledRoom();
    if (!room || room.phase !== 'lobby') return ack({ ok: false, error: 'Mode can only be changed in the lobby.' });
    if (teamCount !== 0 && teamCount !== 2 && teamCount !== 3 && teamCount !== 4) {
      return ack({ ok: false, error: 'Invalid team count.' });
    }
    if (room.towerSetup.teamCount === teamCount) return ack({ ok: true, data: null });
    room.towerSetup = { teamCount, teams: {} };
    broadcastState(room);
    ack({ ok: true, data: null });
  });

  socket.on('player:tower-team', (team, ack) => {
    const room = rooms.findJoinedBy(socket.id);
    if (!room || room.phase !== 'lobby' || room.selectedGameId !== 'tower-blasters') return ack({ ok: false, error: 'Team selection is unavailable.' });
    const playerId = rooms.playerIdForSocket(room, socket.id);
    if (!playerId) return ack({ ok: false, error: 'Player session not found.' });
    if (!Number.isInteger(team) || team < 0 || team >= room.towerSetup.teamCount) return ack({ ok: false, error: 'Invalid team.' });
    room.towerSetup.teams[playerId] = team;
    broadcastState(room);
    ack({ ok: true, data: null });
  });

  socket.on('player:tower-input', (input) => {
    const room = rooms.findJoinedBy(socket.id);
    const playerId = room && rooms.playerIdForSocket(room, socket.id);
    if (playerId) room.tower?.setInput(playerId, input);
  });

  socket.on('player:tower-fire', (input, ack) => {
    const room = rooms.findJoinedBy(socket.id);
    if (!room?.tower) return ack({ ok: false, error: 'No Tower Blasters game is running.' });
    const playerId = rooms.playerIdForSocket(room, socket.id);
    if (!playerId) return ack({ ok: false, error: 'Player session not found.' });
    const error = room.tower.fire(playerId, input);
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });

  socket.on('player:tower-jump', (ack) => {
    const room = rooms.findJoinedBy(socket.id);
    if (!room?.tower) return ack({ ok: false, error: 'No Tower Blasters game is running.' });
    const playerId = rooms.playerIdForSocket(room, socket.id);
    if (!playerId) return ack({ ok: false, error: 'Player session not found.' });
    const error = room.tower.jump(playerId);
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });

  socket.on('player:tower-buy', (item, ack) => {
    const room = rooms.findJoinedBy(socket.id);
    if (!room?.tower) return ack({ ok: false, error: 'No Tower Blasters game is running.' });
    const playerId = rooms.playerIdForSocket(room, socket.id);
    if (!playerId) return ack({ ok: false, error: 'Player session not found.' });
    const error = room.tower.buy(playerId, item);
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });

  socket.on('player:reaction', (payload, ack) => {
    const room = rooms.findJoinedBy(socket.id);
    if (!room?.reactionRace) return ack({ ok: false, error: 'No Reaction Race is running.' });
    const playerId = rooms.playerIdForSocket(room, socket.id);
    if (!playerId) return ack({ ok: false, error: 'Player session not found.' });
    if (!payload || !Number.isInteger(payload.round)) {
      return ack({ ok: false, error: 'Invalid reaction.' });
    }
    // Invalid or missing press times fall back to the arrival time inside press().
    const pressedAt = typeof payload.pressedAt === 'number' && Number.isFinite(payload.pressedAt) ? payload.pressedAt : undefined;
    const error = room.reactionRace.press(playerId, payload.round, pressedAt, reactionClockFor(socket).compensationMs());
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });

  socket.on('player:clock-sync', (clientSentAt, ack) => {
    if (typeof ack !== 'function' || typeof clientSentAt !== 'number' || !Number.isFinite(clientSentAt)) return;
    ack(reactionClockFor(socket).sync());
  });

  socket.on('player:preview-room', async (roomCode, ack) => {
    const room = await roomByCode(roomCode);
    if (!room) return ack({ ok: false, error: t('en', 'joinRoomNotFound') });
    ack({
      ok: true,
      data: {
        code: room.code,
        phase: room.phase,
        language: room.language,
        theme: room.theme,
        selectedGameId: room.selectedGameId,
      },
    });
  });

  socket.on('player:join', async ({ roomCode, name, resumeToken }, ack) => {
    if (remoteRooms.has(socket.id) || rooms.findHostedBy(socket.id)) return ack({ ok: false, error: 'This connection is already controlling the TV.' });
    const room = await roomByCode(roomCode);
    if (!room) return ack({ ok: false, error: t('en', 'joinRoomNotFound') });
    const resumedPlayerId = [...room.playerResumeTokens].find(([, token]) => token === resumeToken)?.[0];
    if (room.phase !== 'lobby' && !resumedPlayerId) return ack({ ok: false, error: t(room.language, 'gameAlreadyRunning') });
    const resumedPlayer = resumedPlayerId ? room.players.get(resumedPlayerId) : undefined;
    const trimmed = (typeof name === 'string' ? name.trim() : '') || resumedPlayer?.name || '';
    if (trimmed.length === 0 || trimmed.length > MAX_NAME_LENGTH) {
      return ack({ ok: false, error: t(room.language, 'invalidPlayerName', { max: MAX_NAME_LENGTH }) });
    }
    if (resumedPlayerId) {
      const previousSocketId = room.playerSockets.get(resumedPlayerId);
      const previousSocket = previousSocketId ? io.sockets.sockets.get(previousSocketId) : undefined;
      if (previousSocket?.connected && previousSocketId !== socket.id) {
        return ack({ ok: false, error: t(room.language, 'playerAlreadyConnected') });
      }
      if (previousSocketId) {
        const pending = pendingDisconnects.get(previousSocketId);
        if (pending) clearTimeout(pending);
        pendingDisconnects.delete(previousSocketId);
        room.socketPlayers.delete(previousSocketId);
      }
    } else if ([...room.players.values()].some((player) => player.name.toLowerCase() === trimmed.toLowerCase())) {
      return ack({ ok: false, error: t(room.language, 'nameInUse') });
    }

    const playerId = resumedPlayerId ?? randomUUID();
    const character = resumedPlayer?.character ?? uniqueCharacter([...room.players.values()]);
    const token = room.playerResumeTokens.get(playerId) ?? randomBytes(32).toString('base64url');
    room.players.set(playerId, { id: playerId, name: trimmed, character });
    room.playerSockets.set(playerId, socket.id);
    room.socketPlayers.set(socket.id, playerId);
    room.playerResumeTokens.set(playerId, token);
    socket.join(room.code);
    ack({ ok: true, data: { playerId, resumeToken: token, state: toRoomState(room) } });
    broadcastState(room);
  });

  socket.on('disconnect', (reason) => {
    const remove = () => {
      pendingDisconnects.delete(socket.id);
      remoteRooms.delete(socket.id);
      const hosted = rooms.findHostedBy(socket.id);
      if (hosted) return closeRoom(hosted, 'The TV screen disconnected.');

      const joined = rooms.findJoinedBy(socket.id);
      const playerId = joined && rooms.playerIdForSocket(joined, socket.id);
      if (joined && playerId && joined.playerSockets.get(playerId) === socket.id) removePlayer(joined, playerId);
    };
    const isJoinedPlayer = rooms.findJoinedBy(socket.id);
    const isRecoverableController = recoverableReasons.has(reason) && (rooms.findHostedBy(socket.id) || remoteRooms.has(socket.id));
    if (isJoinedPlayer || isRecoverableController) {
      pendingDisconnects.set(socket.id, setTimeout(remove, RECOVERY_MS));
    } else {
      remove();
    }
  });
});
