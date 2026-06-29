-- tokenmaxxers: public Claude Code token leaderboard

create table if not exists maxxers (
  id uuid primary key default gen_random_uuid(),
  github_username text unique not null,
  github_avatar_url text,
  total_tokens bigint not null,
  total_sessions int not null,
  total_messages int not null,
  first_session_date timestamptz,
  busiest_hour smallint,
  longest_session_minutes int,
  synced_at timestamptz not null default now()
);

create index if not exists maxxers_tokens_idx on maxxers (total_tokens desc);

-- Allow public read for leaderboard (service role used for writes)
alter table maxxers enable row level security;

create policy "Public read maxxers"
  on maxxers for select
  using (true);
