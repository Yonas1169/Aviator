import type { IncomingMessage, ServerResponse } from 'node:http';
import { app } from '../server/app';

export default function handler(req: IncomingMessage, res: ServerResponse) {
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
