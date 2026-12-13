-- TIF 2027 interest list (homepage after TIF 2026): guests and sponsors leave name + contact to get
-- the early, special-discount access when 2027 opens. One row per email; re-submitting updates it.
create table if not exists public.tif2027_waitlist (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('guest', 'sponsor')),
  name        text not null check (char_length(name) between 2 and 80),
  email       text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone       text check (phone is null or phone ~ '^\+?[0-9]{8,16}$'),
  company     text check (company is null or char_length(company) <= 120),
  note        text check (note is null or char_length(note) <= 600),
  attended    boolean,
  lang        text,
  source      text,
  ip_hash     text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists tif2027_waitlist_email_key on public.tif2027_waitlist (email);
alter table public.tif2027_waitlist enable row level security;
revoke all on public.tif2027_waitlist from anon, authenticated;
grant select, insert, update on public.tif2027_waitlist to service_role;
