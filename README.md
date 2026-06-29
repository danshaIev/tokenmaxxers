# tokenmaxxers.dev

Public leaderboard for Claude Code token maxxers. One curl command to sync local stats.

## Sync (users)

```bash
curl -fsSL https://tokenmaxxers.dev/sync.sh | bash
```

Preview without uploading:

```bash
curl -fsSL https://tokenmaxxers.dev/sync.sh | bash -s -- --dry-run
```

Requires: Claude Code (`~/.claude/stats-cache.json`), `python3`, `gh auth login`.

## Dev setup

```bash
cd apps/tokenmaxxers
pnpm install   # or npm install
cp .env.example .env.local
# Fill SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
```

Run migration in Supabase SQL editor: `supabase/migrations/001_maxxers.sql`

```bash
pnpm dev
pnpm test
```

Local sync against dev server:

```bash
TOKENMAXXERS_API=http://localhost:3000 bash public/sync.sh --dry-run
```

## Deploy (Vercel)

**Live:** https://tokenmaxxers.vercel.app (production)

**Custom domain:** `tokenmaxxers.dev` — add DNS A record → `76.76.21.21`

Supabase project: `tokenmaxxers` (`hcofdfqpqjadywjinifq`)

Env vars are set on Vercel. To redeploy after changes:

```bash
vercel deploy --prod
```

Dogfood (after DNS or use vercel URL):

```bash
TOKENMAXXERS_API=https://tokenmaxxers.vercel.app bash public/sync.sh --dry-run
curl -fsSL https://tokenmaxxers.vercel.app/sync.sh | bash
```

## Architecture

- `public/sync.sh` — reads local stats, opt-in prompt, POST via `gh auth token`
- `POST /api/sync` — verifies GitHub token, upserts to Supabase
- `GET /api/leaderboard` — public rankings
- No code or transcripts uploaded — aggregates only
