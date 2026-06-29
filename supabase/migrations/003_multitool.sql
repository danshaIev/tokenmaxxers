-- Multi-tool support: per-user line-acceptance + tool-call totals, the set of
-- tools a user syncs from, whether their identity was OAuth-verified, and the
-- usage payload schema version. RLS is unchanged (public read; writes via the
-- service role only).

alter table maxxers add column if not exists total_lines_accepted bigint not null default 0;
alter table maxxers add column if not exists total_tool_calls int not null default 0;
alter table maxxers add column if not exists tools text[] not null default '{}';
alter table maxxers add column if not exists verified boolean not null default false;
alter table maxxers add column if not exists usage_schema int not null default 2;
-- anti-cheat: flags implausible token/session ratios without storing any secret.
alter table maxxers add column if not exists suspicious boolean not null default false;
