import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer } from 'ws';
import { app } from './server/app';
import { ensureDbReady } from './server/db';
import { gameEngine, type ClientConnection } from './server/gameEngine';
import { verifyAuthToken } from './server/security';

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  await ensureDbReady();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const conn: ClientConnection = { ws, userId: null, role: null };
    gameEngine.registerClient(conn);

    // Send initial game snapshot immediately
    ws.send(JSON.stringify({ event: 'init', data: gameEngine.getPublicState(null) }));

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; token?: string };
        if (msg.type === 'auth' && typeof msg.token === 'string') {
          const auth = verifyAuthToken(msg.token);
          if (auth) {
            conn.userId = typeof auth.sub === 'number' ? auth.sub : null;
            conn.role = auth.role;
            ws.send(JSON.stringify({ event: 'init', data: gameEngine.getPublicState(conn.userId) }));
          }
        } else if (msg.type === 'logout') {
          conn.userId = null;
          conn.role = null;
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => {
      gameEngine.unregisterClient(conn);
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Aviator Ethiopia server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
