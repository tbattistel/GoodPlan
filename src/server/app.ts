import { Hono } from 'hono';
import { VERSION } from '../cli/main.js';

/**
 * The HTTP app. Task 3 (s-server-live) adds the token check, plan, draft, question and
 * comment endpoints, and the SSE stream.
 */
export function createApp() {
  const app = new Hono();
  app.get('/api/health', (c) => c.json({ ok: true, version: VERSION }));
  return app;
}
