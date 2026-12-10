import { WebSocket, WebSocketServer } from 'ws';
class WsHub {
    wss = null;
    attach(server) {
        this.wss = new WebSocketServer({ server, path: '/ws' });
        this.wss.on('connection', (socket) => {
            socket.send(JSON.stringify({
                type: 'connected',
                timestamp: new Date().toISOString(),
                payload: { message: 'Connected to RESQFLOW AI ReliefMind real-time stream' },
            }));
        });
    }
    broadcast(event) {
        if (!this.wss)
            return;
        const message = JSON.stringify(event);
        for (const client of this.wss.clients) {
            if (client.readyState === WebSocket.OPEN) {
                client.send(message);
            }
        }
    }
}
export const wsHub = new WsHub();
