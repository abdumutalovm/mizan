import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { existsSync, readFileSync } from 'node:fs';
import { createApp } from './app.ts';
import { serverLocked } from './keys.ts';

const port = Number(process.env.PORT ?? 8787);
const root = new Hono();
root.route('/', createApp());
if (existsSync('dist/index.html')) {
  root.use('/*', serveStatic({ root: './dist' }));
  const html = readFileSync('dist/index.html', 'utf8');
  root.get('*', (c) => c.html(html));
}
serve({ fetch: root.fetch, port }, (i) => {
  console.log(`Mizan: http://localhost:${i.port}`);
  if (serverLocked()) console.warn("DIQQAT: server kalitlari bor, lekin MIZAN_ACCESS_CODE yo'q. Kalitlar bloklandi.");
});
