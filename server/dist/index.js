import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { wsHub } from './realtime/wsHub.js';
const app = createApp();
const server = http.createServer(app);
wsHub.attach(server);
server.listen(env.port, () => {
    console.log(`RESQFLOW AI Backend listening on http://localhost:${env.port}`);
    console.log(`WebSocket stream active at ws://localhost:${env.port}/ws`);
});
