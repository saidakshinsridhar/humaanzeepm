import { serve } from '@hono/node-server';
import { createApiApp } from './app.js';
import { createContainer } from './container.js';

const app = createApiApp(() =>
  createContainer({
    PM_ADAPTER: process.env.PM_ADAPTER,
    DATABASE_URL: process.env.DATABASE_URL,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
  })
);

const port = Number(process.env.PORT ?? 8787);

console.log(`[humanzee-api] listening on http://localhost:${port}/api/health`);
serve({
  fetch: app.fetch,
  port,
});
