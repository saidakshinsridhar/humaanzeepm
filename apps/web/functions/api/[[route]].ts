import { handle } from 'hono/cloudflare-pages';
import { createApiApp } from '../../src/server/app.js';
import { createContainer } from '../../src/server/container.js';

const app = createApiApp((env) =>
  createContainer({
    PM_ADAPTER: env.PM_ADAPTER,
    DATABASE_URL: env.DATABASE_URL,
    SUPABASE_URL: env.SUPABASE_URL,
    SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY,
  })
);

export const onRequest = handle(app);
