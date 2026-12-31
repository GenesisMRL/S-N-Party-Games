import { httpServer } from './app.js';

process.env.ROOM_STORAGE ??= 'file';

const port = Number(process.env.PORT ?? 3001);
httpServer.listen(port, () => {
  console.log(`S&N Party Games server listening on http://localhost:${port}`);
});
