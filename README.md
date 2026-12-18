# Humanzee PM

A **$0/month, serverless, real-time task & sprint manager** for **Dots** and **Humanzee Labs**, built with a strict Ports & Adapters architecture so the domain core has zero vendor lock-in.

## Architecture

- `packages/core` — Pure TypeScript domain models, Zod schemas, Ports (`AuthPort`, `WorkspaceRepo`, `ProjectRepo`, `IssueRepo`, `CommentRepo`, `RealtimePort`, `StoragePort`), `fractional-indexing` utilities, and business services (`WorkspaceService`, `ProjectService`, `IssueService`). Zero Supabase or Cloudflare imports.
- `packages/adapters-supabase` — Drizzle ORM (`postgres-js`) + PostgreSQL 16 repositories, `SupabaseAuthAdapter`, `SupabaseRealtimeAdapter` (`project:<id>`), and a zero-config `InMemoryDemoAdapter` seeded with `DOTS`, `HDEV`, `OPS`, and `LGL`.
- `apps/web` — React + Vite + TanStack Query + `@dnd-kit` Kanban + `@tanstack/react-table` List View + Tiptap + `rehype-sanitize` Markdown + edge-ready Hono `/api/*` server (deployable to Cloudflare Pages Functions via `functions/api/[[route]].ts`).
- `supabase/migrations/` — PostgreSQL 16 DDL (`0001_mvp_schema.sql`), optimistic `version` trigger, `create_issue_atomic`, fast `(select auth.uid())` RLS policies, and cross-workspace SQL isolation tests (`supabase/tests/rls_isolation_test.sql`).
- `.github/workflows/keepalive.yml` — Pings `GET /api/health` every 3 days so Supabase Free never auto-pauses.

## Local Development (Zero-Config Demo Mode)

```bash
pnpm install
pnpm dev
```

- Web UI: `http://localhost:5173`
- Hono API: `http://localhost:8787/api/health`

## Connecting Supabase Free & Deploying to Cloudflare Pages

1. Apply `supabase/migrations/0001_mvp_schema.sql` and `supabase/migrations/0002_seed_defaults.sql` to your Supabase project.
2. Copy `.env.example` to `.env` and set `PM_ADAPTER=supabase`, `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `VITE_PM_ADAPTER=supabase`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
3. Build & deploy `apps/web` to Cloudflare Pages (`pages_build_output_dir = "dist"` in `apps/web/wrangler.toml`), setting the same environment variables in Cloudflare Pages.
4. Set GitHub repository secret `PM_HEALTH_URL` to `https://<your-pages-domain>/api/health` so `.github/workflows/keepalive.yml` runs every 3 days.
