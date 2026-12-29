import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server, type Socket } from 'socket.io';
import {
  LANGUAGES,
  DEADSHIFT_TEAM_NAME_LENGTH,
  MAX_NAME_LENGTH,
  PARANORMAL_SPECIALS,
  paranormalSetupError,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@sn-party-games/shared';
import { RoomStore, findGame, toRoomState, type Room } from './rooms.js';
import { TriviaRoyale } from './games/trivia-royale.js';
import { ParanormalVillage } from './games/paranormal-village.js';
import { DoodleDuel } from './games/doodle-duel.js';
import { DeadShift } from './games/deadshift.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

const PORT = Number(process.env.PORT ?? 3001);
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

const httpServer = http.createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer);
const rooms = new RoomStore();

function broadcastState(room: Room): void {
  io.to(room.code).emit('room:state', toRoomState(room));
}

/** Pushes public state to the room, then each player's secret game views to their own phone. */
function broadcastGames(room: Room): void {
  broadcastState(room);
  for (const playerId of room.players.keys()) {
    const paranormal = room.paranormal?.privateView(playerId);
    if (paranormal) io.to(playerId).emit('paranormal:private', paranormal);
    const doodle = room.doodle?.privateView(playerId);
    if (doodle) io.to(playerId).emit('doodle:private', doodle);
  }
}

function closeRoom(room: Room, reason: string): void {
  room.trivia?.dispose();
  room.paranormal?.dispose();
  room.doodle?.dispose();
  room.deadshift?.dispose();
  io.to(room.code).emit('room:closed', reason);
  io.socketsLeave(room.code);
  rooms.delete(room.code);
}

io.on('connection', (socket: AppSocket) => {
  socket.on('tv:create-room', (ack) => {
    // A TV that reloads or creates again should not leave an orphaned room behind.
    const previous = rooms.findHostedBy(socket.id);
    if (previous) closeRoom(previous, 'The TV started a new room');

    const room = rooms.create(socket.id);
    socket.join(room.code);
    ack({ ok: true, data: toRoomState(room) });
  });

  socket.on('tv:select-game', (gameId) => {
    const room = rooms.findHostedBy(socket.id);
    if (!room || room.phase !== 'lobby' || !findGame(gameId)) return;
    room.selectedGameId = gameId;
    broadcastState(room);
  });

  socket.on('tv:set-language', (language, ack) => {
    const room = rooms.findHostedBy(socket.id);
    if (!room) return ack({ ok: false, error: 'No room is open.' });
    if (room.phase !== 'lobby') return ack({ ok: false, error: 'Language can only change in the lobby.' });
    if (!LANGUAGES.includes(language)) return ack({ ok: false, error: 'Unsupported language.' });
    room.language = language;
    broadcastState(room);
    ack({ ok: true, data: null });
  });

  socket.on('tv:start-game', () => {
    const room = rooms.findHostedBy(socket.id);
    const game = findGame(room?.selectedGameId ?? null);
    if (!room || !game || room.phase !== 'lobby') return;
    if (room.players.size < game.minPlayers || room.players.size > game.maxPlayers) return;
    if (game.id === 'paranormal-village' && paranormalSetupError(room.players.size, room.paranormalSpecials)) return;
    if (game.id === 'deadshift' && !room.deadshiftTeam) return;
    room.phase = 'playing';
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
      room.deadshift = new DeadShift([...room.players.keys()], room.deadshiftTeam, () => broadcastState(room));
      room.deadshift.start();
    }
    broadcastGames(room);
  });

  socket.on('tv:back-to-lobby', () => {
    const room = rooms.findHostedBy(socket.id);
    if (!room) return;
    room.trivia?.dispose();
    room.trivia = null;
    room.paranormal?.dispose();
    room.paranormal = null;
    room.doodle?.dispose();
    room.doodle = null;
    room.deadshift?.dispose();
    room.deadshift = null;
    room.phase = 'lobby';
    broadcastState(room);
  });

  socket.on('tv:set-paranormal-specials', (specials, ack) => {
    const room = rooms.findHostedBy(socket.id);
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
    const error = room.paranormal.act(socket.id, action);
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });


  socket.on('player:answer', ({ choice }, ack) => {
    const room = rooms.findJoinedBy(socket.id);
    if (!room?.trivia) return ack({ ok: false, error: 'No question is active right now.' });
    const error = room.trivia.answer(socket.id, choice);
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });

  socket.on('player:vote', ({ index }, ack) => {
    const room = rooms.findJoinedBy(socket.id);
    if (!room?.trivia) return ack({ ok: false, error: 'Nothing to vote on right now.' });
    const error = room.trivia.vote(socket.id, index);
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });

  socket.on('player:bet', ({ amount }, ack) => {
    const room = rooms.findJoinedBy(socket.id);
    if (!room?.trivia) return ack({ ok: false, error: 'Betting is closed right now.' });
    const error = room.trivia.bet(socket.id, amount);
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });

  socket.on('player:target', ({ playerId }, ack) => {
    const room = rooms.findJoinedBy(socket.id);
    if (!room?.trivia) return ack({ ok: false, error: 'No tower can be targeted right now.' });
    const error = room.trivia.target(socket.id, playerId);
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });

  socket.on('player:doodle', (action, ack) => {
    const room = rooms.findJoinedBy(socket.id);
    if (!room?.doodle) return ack({ ok: false, error: 'No Doodle Duel game is running.' });
    const error = room.doodle.act(socket.id, action);
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });

  socket.on('tv:set-deadshift-team', (team, ack) => {
    const room = rooms.findHostedBy(socket.id);
    if (!room || room.phase !== 'lobby') return ack({ ok: false, error: 'Team name can only be set in the lobby.' });
    if (typeof team !== 'string' || !team.trim() || team.trim().length > DEADSHIFT_TEAM_NAME_LENGTH) {
      return ack({ ok: false, error: `Team name must be 1-${DEADSHIFT_TEAM_NAME_LENGTH} characters.` });
    }
    room.deadshiftTeam = team.trim();
    broadcastState(room);
    ack({ ok: true, data: null });
  });

  socket.on('player:deadshift-input', (input) => {
    rooms.findJoinedBy(socket.id)?.deadshift?.setInput(socket.id, input);
  });

  socket.on('player:deadshift', (action, ack) => {
    const room = rooms.findJoinedBy(socket.id);
    if (!room?.deadshift) return ack({ ok: false, error: 'No DeadShift game is running.' });
    const error = room.deadshift.act(socket.id, action);
    ack(error ? { ok: false, error } : { ok: true, data: null });
  });

  socket.on('player:join', ({ roomCode, name }, ack) => {
    const room = rooms.get(roomCode);
    if (!room) return ack({ ok: false, error: 'Room not found. Check the code on the TV.' });
    if (room.phase !== 'lobby') return ack({ ok: false, error: 'A game is already in progress.' });

    const trimmed = name.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_NAME_LENGTH) {
      return ack({ ok: false, error: `Name must be 1-${MAX_NAME_LENGTH} characters.` });
    }

    room.players.set(socket.id, { id: socket.id, name: trimmed });
    socket.join(room.code);
    ack({ ok: true, data: { playerId: socket.id, state: toRoomState(room) } });
    broadcastState(room);
  });

  socket.on('disconnect', () => {
    const hosted = rooms.findHostedBy(socket.id);
    if (hosted) return closeRoom(hosted, 'The TV screen disconnected.');

    const joined = rooms.findJoinedBy(socket.id);
    if (joined) {
      joined.players.delete(socket.id);
      joined.trivia?.removePlayer(socket.id);
      joined.paranormal?.removePlayer(socket.id);
      joined.doodle?.removePlayer(socket.id);
      joined.deadshift?.removePlayer(socket.id);
      broadcastState(joined);
    }
  });
});

httpServer.listen(PORT, () => {
  console.log(`S&N Party Games server listening on http://localhost:${PORT} (LAN: ${getLanAddress()})`);
});
