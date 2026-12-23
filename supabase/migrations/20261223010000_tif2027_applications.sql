-- TIF 2027 open calls (convocatorias): speakers, sponsors, partners, media, ambassadors, volunteers,
-- music, wellness, Whale Tank startups (interest until the Gust call opens) and mentors/investors.
-- One row per (kind, email); re-submitting the same category updates it.
create table if not exists public.tif2027_applications (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('speaker','sponsor','partner','media','ambassador','volunteer','music','wellness','whale-tank','mentor-investor')),
  name        text not null check (char_length(name) between 2 and 80),
  email       text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone       text check (phone is null or phone ~ '^\+?[0-9]{8,16}$'),
  org         text check (org is null or char_length(org) <= 120),
  country     text check (country is null or char_length(country) <= 60),
  link        text check (link is null or char_length(link) <= 300),
  detail      text check (detail is null or char_length(detail) <= 200),
  message     text check (message is null or char_length(message) <= 1200),
  lang        text,
  source      text,
  ip_hash     text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists tif2027_applications_kind_email_key on public.tif2027_applications (kind, email);
alter table public.tif2027_applications enable row level security;
revoke all on public.tif2027_applications from anon, authenticated;
grant select, insert, update on public.tif2027_applications to service_role;
