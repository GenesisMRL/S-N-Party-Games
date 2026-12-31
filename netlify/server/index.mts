import { httpServer } from '../../server/src/app.js';

process.env.DEADSHIFT_STORAGE = 'netlify';
process.env.ROOM_STORAGE = 'netlify';

export default httpServer;
