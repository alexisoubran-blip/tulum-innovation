-- Partner panel (/socios): personal access for team leads (e.g. Shivan, Narayani, Tere) who manage affiliates
-- without the full admin. Each partner has a personal key; only its SHA-256 hash is stored here.
--   scope 'own' → sees and creates only the affiliates they own (promo_codes.owner = slug)
--   scope 'all' → sees every affiliate, still cannot pay, change commissions or touch payments
create table if not exists public.partner_access (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9-]{2,30}$'),
  name          text not null check (char_length(name) between 2 and 60),
  scope         text not null default 'own' check (scope in ('own', 'all')),
  token_hash    text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  last_seen_at  timestamptz
);
alter table public.partner_access enable row level security;
revoke all on public.partner_access from anon, authenticated;
grant select, insert, update, delete on public.partner_access to service_role;

-- Which partner manages each affiliate code (null = managed by the TIF team only).
alter table public.promo_codes add column if not exists owner text;
create index if not exists promo_codes_owner_idx on public.promo_codes (owner);
