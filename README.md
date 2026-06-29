# tokenmaxxers.dev

Everyone says they basically live in Claude Code. Cool. Prove it.

tokenmaxxers.dev is a public leaderboard for agentic-coding token spend. One command reads how much you've actually burned across **Claude Code, Codex, and Cursor** and drops you on the board. No more larping. The numbers don't lie, and now neither do you.

## Join the board

```bash
curl -fsSL https://tokenmaxxers.dev/sync.sh | bash
```

It counts your local usage, asks GitHub who you are (read-only), and ranks you. About ten seconds. Want to look before you leap:

```bash
curl -fsSL https://tokenmaxxers.dev/sync.sh | bash -s -- --dry-run
```

## What leaves your machine

Counts and categories. That's the entire list.

- ✅ token totals (input / output / cache / reasoning), per model
- ✅ session, message, and tool-call counts
- ✅ which languages you edit (file extensions only)
- ✅ when you code (hour of day, by day)
- ❌ your prompts, your code, your file contents
- ❌ file names, paths, or project names
- ❌ your GitHub token

Don't take my word for it. [Read the script](https://github.com/danshaIev/tokenmaxxers/blob/main/public/sync.sh). It is the exact file the curl runs.

## The token thing

An earlier version of this script piped your full GitHub token to the server. That is the keys to your entire account, handed over for a leaderboard. It's gone.

Identity is now a GitHub **device-flow** login scoped to `read:user`. The token it mints cannot read your code, push, or delete anything. It only confirms your username, and your real token never leaves your laptop. If a fork of this ever asks for `gh auth token`, close the terminal and walk away.

## Anti-cheat

People tried. So:

- You can only write your own row (verified GitHub identity).
- A verified handle cannot be overwritten by an impostor.
- Ranking tokens are recomputed server-side from per-model data, so you cannot just POST `999999999999`.
- Absurd numbers get rejected. Suspicious ones get benched.

Could you inflate your own stats by hand-editing local files? Sure. But then you are cheating at a contest that measures how many tokens you wasted. Seek help.

## Your title

The board hands you a name based on how you actually code. Cache-Read Gremlin. 3AM Prompt Goblin. Tab-Complete Cowboy. Single-Model Monk. You do not pick it. It picks you.

## Run it yourself

```bash
npm install
npm run dev
```

Set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `NEXT_PUBLIC_SITE_URL` in `.env.local`; migrations are in `supabase/migrations`. Stack is Next.js + Supabase + Vercel, and the collector is one bash + python script with nothing to install beyond `python3` and `gh`.

## License

[MIT](./LICENSE). Larp responsibly.
