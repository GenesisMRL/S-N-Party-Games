import { io, type Socket } from 'socket.io-client';
import { SOCKET_IO_PATH, type ClientToServerEvents, type ServerToClientEvents } from '@sn-party-games/shared';

// Single shared connection. Pages call connect() on mount and disconnect() on unmount.
export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io({
  autoConnect: false,
  path: SOCKET_IO_PATH,
});
