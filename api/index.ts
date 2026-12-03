import type { IncomingMessage, ServerResponse } from 'node:http';
import { app } from '../server/app';
import { ensureDbReady } from '../server/db';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    await ensureDbReady();
  } catch (err) {
    console.error('CRITICAL Database initialization error on Vercel:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Database initialization failed.' }));
    return;
  }

  const rawUrl = req.url || '/';
  const parsed = new URL(rawUrl, 'http://localhost');
  const vpath = parsed.searchParams.get('__vpath');
  if (vpath !== null) {
    parsed.searchParams.delete('__vpath');
    const cleanPath = vpath.replace(/^\/+/, '');
    const qs = parsed.searchParams.toString();
    req.url = `/api/${cleanPath}${qs ? `?${qs}` : ''}`;
  } else if (!parsed.pathname.startsWith('/api')) {
    const qs = parsed.searchParams.toString();
    req.url = `/api${parsed.pathname}${qs ? `?${qs}` : ''}`;
  }
  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
