-- Whale Tank public vote (/vota): the audience picks exactly 5 startups for the grand final.
-- Public 50% + mentors/investors 50% (the mentors' half is scored offline). Closes Fri Dec 11, 21:00 Tulum.
-- Startups are editable from /admin/votos (founder, website, logo, order, active). Seeded with the
-- cohort logos already published on the site; founders and websites are filled in by the Whale Tank team.
create table if not exists public.whale_startups (
  slug        text primary key check (slug ~ '^[a-z0-9-]{2,60}$'),
  name        text not null check (char_length(name) between 1 and 80),
  founder     text check (founder is null or char_length(founder) <= 120),
  website     text check (website is null or website ~ '^https://[^\s]{3,200}$'),
  logo        text check (logo is null or logo ~ '^/assets/[a-z0-9/_.-]+$'),
  sort_order  integer not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.whale_votes (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 80),
  email       text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone       text not null check (phone ~ '^\+?[0-9]{8,16}$'),
  picks       text[] not null check (cardinality(picks) = 5),
  consent     boolean not null default false,
  lang        text,
  ip_hash     text,
  voided      boolean not null default false,
  created_at  timestamptz not null default now()
);
-- One ballot per email and one per WhatsApp.
create unique index if not exists whale_votes_email_key on public.whale_votes (email);
create unique index if not exists whale_votes_phone_key on public.whale_votes (phone);
create index if not exists whale_votes_ip_idx on public.whale_votes (ip_hash, created_at desc);

alter table public.whale_startups enable row level security;
alter table public.whale_votes enable row level security;
revoke all on public.whale_startups, public.whale_votes from anon, authenticated;
grant select, insert, update on public.whale_startups to service_role;
grant select, insert, update on public.whale_votes to service_role;

insert into public.whale_startups (slug, name, logo, sort_order) values
  ('aeon', 'æon', '/assets/whale-tank-logos/startups/aeon-blanco.webp', 10),
  ('airway-shield', 'Airway Shield', '/assets/whale-tank-logos/startups/airway-shield-blanco.webp', 20),
  ('appdoctors', 'AppDoctors', '/assets/whale-tank-logos/startups/appdoctors-blanco.webp', 30),
  ('bam-mobile', 'BAM Mobile', '/assets/whale-tank-logos/startups/bam-mobile-blanco.webp', 40),
  ('biotitan-nanotechnology', 'BioTitan Nanotechnology', '/assets/whale-tank-logos/startups/biotitan-nanotechnology-blanco.webp', 50),
  ('colivery', 'Colivery', '/assets/whale-tank-logos/startups/colivery-blanco.webp', 60),
  ('cotejo', 'Cotejo', '/assets/whale-tank-logos/startups/cotejo-blanco.webp', 70),
  ('game-lobby', 'Game Lobby', '/assets/whale-tank-logos/startups/game-lobby-blanco.webp', 80),
  ('htp-human-trust-protocol', 'HTP · Human Trust Protocol', '/assets/whale-tank-logos/startups/htp-human-trust-protocol-blanco.webp', 90),
  ('hablala', 'Hablalá', '/assets/whale-tank-logos/startups/hablala-blanco.webp', 100),
  ('hitch', 'Hitch', '/assets/whale-tank-logos/startups/hitch-blanco.webp', 110),
  ('idra-wellness', 'IDRA Wellness', '/assets/whale-tank-logos/startups/idra-wellness-blanco.webp', 120),
  ('imanku', 'Imanku', '/assets/whale-tank-logos/startups/imanku-blanco.webp', 130),
  ('infiniti-digital-assets', 'Infiniti Digital Assets', '/assets/whale-tank-logos/startups/infiniti-digital-assets-blanco.webp', 140),
  ('infinity-food-systems', 'Infinity Food Systems', '/assets/whale-tank-logos/startups/infinity-food-systems-blanco.webp', 150),
  ('mundus-mutare', 'Mundus Mutare', '/assets/whale-tank-logos/startups/mundus-mutare-blanco.webp', 160),
  ('nawaiam', 'Nawaiam', '/assets/whale-tank-logos/startups/nawaiam-blanco.webp', 170),
  ('nexostone', 'Nexostone', '/assets/whale-tank-logos/startups/nexostone-blanco.webp', 180),
  ('tincadia', 'Tincadia', '/assets/whale-tank-logos/startups/tincadia-blanco.webp', 190)
on conflict (slug) do nothing;

-- 10% for everyone who votes (campaign code: no seller commission, kept out of the public leaderboard).
insert into public.promo_codes (code, speaker_name, organization, tier, active, sort_order, source, commission_pct)
values ('VOTAWT', 'Votación Whale Tank', 'Whale Tank · Votación del público', 'Equipo TIF', true, 9000, 'campaign', 0)
on conflict (code) do nothing;
