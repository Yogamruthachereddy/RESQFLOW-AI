import React, { createContext, useContext, useEffect, useState } from 'react';

export interface WsStreamEvent {
  type: string;
  timestamp: string;
  payload: Record<string, unknown>;
}

interface WebSocketContextValue {
  connected: boolean;
  lastEvent: WsStreamEvent | null;
  eventLog: WsStreamEvent[];
}

const WebSocketContext = createContext<WebSocketContextValue>({
  connected: false,
  lastEvent: null,
  eventLog: [],
});

export function WebSocketProvider({ children }: { children: React.ReactNode }) {
  const [connected, setConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<WsStreamEvent | null>(null);
  const [eventLog, setEventLog] = useState<WsStreamEvent[]>([]);

  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    function connect() {
      try {
        ws = new WebSocket(wsUrl);
        ws.onopen = () => setConnected(true);
        ws.onclose = () => {
          setConnected(false);
          reconnectTimer = setTimeout(connect, 4000);
        };
        ws.onmessage = (msg) => {
          try {
            const parsed = JSON.parse(msg.data) as WsStreamEvent;
            setLastEvent(parsed);
            setEventLog((prev) => [parsed, ...prev].slice(0, 25));
          } catch {
            // ignore non-json
          }
        };
      } catch {
        setConnected(false);
      }
    }

    connect();
    return () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, []);

  return <WebSocketContext.Provider value={{ connected, lastEvent, eventLog }}>{children}</WebSocketContext.Provider>;
}

export function useWebSocket() {
  return useContext(WebSocketContext);
}
