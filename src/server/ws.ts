import type { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { syncFirebaseUser, verifyAuthToken } from '../middleware/auth.ts';

interface AuthenticatedSocket extends WebSocket {
  userId?: number;
  isAlive?: boolean;
}

const clientsByUser = new Map<number, Set<AuthenticatedSocket>>();

export function setupWebSocketServer(server: HttpServer) {
  // Attached to the exact HTTP server Express listens on, so `/ws` shares the
  // same origin/port as `/api` and works same-origin (wss:// on Render).
  const wss = new WebSocketServer({ server, path: '/ws' });

  const heartbeat = setInterval(() => {
    wss.clients.forEach((raw) => {
      const ws = raw as AuthenticatedSocket;
      if (ws.isAlive === false) {
        ws.terminate();
        return;
      }
      ws.isAlive = false;
      ws.ping();
    });
  }, 30_000);

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  wss.on('connection', (rawWs) => {
    const ws = rawWs as AuthenticatedSocket;
    ws.isAlive = true;

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', async (data) => {
      try {
        const payload = JSON.parse(data.toString()) as { type?: string; token?: string };
        if (payload.type === 'auth' && typeof payload.token === 'string') {
          // A socket may only authenticate once; reject re-auth to avoid leaks.
          if (ws.userId !== undefined) return;
          const decoded = await verifyAuthToken(payload.token);
          const dbUser = await syncFirebaseUser(decoded);
          ws.userId = dbUser.id;
          if (!clientsByUser.has(dbUser.id)) {
            clientsByUser.set(dbUser.id, new Set());
          }
          clientsByUser.get(dbUser.id)!.add(ws);
          ws.send(JSON.stringify({ type: 'auth:ok', userId: dbUser.id }));
        }
      } catch (err) {
        console.warn('WebSocket auth failed:', err instanceof Error ? err.message : err);
        ws.send(JSON.stringify({ type: 'auth:error' }));
        ws.close(1008, 'Authentication failed');
      }
    });

    ws.on('close', () => {
      if (ws.userId !== undefined) {
        const set = clientsByUser.get(ws.userId);
        if (set) {
          set.delete(ws);
          if (set.size === 0) clientsByUser.delete(ws.userId);
        }
      }
    });
  });

  return wss;
}

export function emitToUser(userId: number, event: string, data: unknown) {
  const sockets = clientsByUser.get(userId);
  if (!sockets || sockets.size === 0) return;
  const serialized = JSON.stringify({ type: event, data });
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

export function emitToUsers(userIds: number[], event: string, data: unknown) {
  const unique = Array.from(new Set(userIds));
  for (const userId of unique) {
    emitToUser(userId, event, data);
  }
}