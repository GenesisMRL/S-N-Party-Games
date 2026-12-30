import { httpServer } from '../../server/src/app.js';

process.env.DEADSHIFT_STORAGE = 'netlify';

export default httpServer;
