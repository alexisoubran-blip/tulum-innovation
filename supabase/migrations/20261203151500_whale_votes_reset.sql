-- Whale Tank public vote: reset requested on Dec 3, 2026 (start the count from zero).
-- Every vote cast so far is copied to whale_votes_archive first, so nothing is lost,
-- then removed from whale_votes so the ranking is empty and those emails/WhatsApps can vote again.
create table if not exists public.whale_votes_archive (like public.whale_votes including defaults);
alter table public.whale_votes_archive add column if not exists archived_at timestamptz not null default now();
alter table public.whale_votes_archive add column if not exists archive_reason text;
alter table public.whale_votes_archive enable row level security;

insert into public.whale_votes_archive
select v.*, now(), 'reset 2026-12-03' from public.whale_votes v;

delete from public.whale_votes;
