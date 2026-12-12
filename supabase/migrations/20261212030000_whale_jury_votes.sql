-- Whale Tank mentors & investors vote (private link /vota/jurado-k7m2q9): each jury member, picked from
-- a fixed list, chooses 5 startups once. This is the jury half of the finalist decision.
create table if not exists public.whale_jury_votes (
  id          uuid primary key default gen_random_uuid(),
  jury_name   text not null check (char_length(jury_name) between 2 and 80),
  role        text not null check (role in ('investor', 'mentor')),
  email       text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone       text not null check (phone ~ '^\+?[0-9]{8,16}$'),
  picks       text[] not null check (cardinality(picks) = 5),
  lang        text,
  ip_hash     text,
  voided      boolean not null default false,
  created_at  timestamptz not null default now()
);
create unique index if not exists whale_jury_votes_name_key on public.whale_jury_votes (jury_name);
alter table public.whale_jury_votes enable row level security;
revoke all on public.whale_jury_votes from anon, authenticated;
grant select, insert, update on public.whale_jury_votes to service_role;
