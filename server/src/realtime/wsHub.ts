import { WebSocket, WebSocketServer } from 'ws';
import type { Server } from 'node:http';

export interface RealtimeEvent {
  type:
    | 'agent_update'
    | 'workflow_completed'
    | 'approval_required'
    | 'approval_resolved'
    | 'delivery_updated'
    | 'simulation_executed'
    | 'alert_created'
    | 'inventory_updated';
  timestamp: string;
  payload: Record<string, unknown>;
}

class WsHub {
  private wss: WebSocketServer | null = null;

  attach(server: Server): void {
    this.wss = new WebSocketServer({ server, path: '/ws' });
    this.wss.on('connection', (socket) => {
      socket.send(
        JSON.stringify({
          type: 'connected',
          timestamp: new Date().toISOString(),
          payload: { message: 'Connected to RESQFLOW AI ReliefMind real-time stream' },
        })
      );
    });
  }

  broadcast(event: RealtimeEvent): void {
    if (!this.wss) return;
    const message = JSON.stringify(event);
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    }
  }
}

export const wsHub = new WsHub();
