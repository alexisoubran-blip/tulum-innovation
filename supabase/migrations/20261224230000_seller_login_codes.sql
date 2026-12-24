-- One-time 6-digit codes for the seller dashboard login (/vendedor). Only the hash is stored.
create table if not exists public.seller_login_codes (
  id          uuid primary key default gen_random_uuid(),
  email       text not null check (email = lower(email)),
  code_hash   text not null,
  attempts    int  not null default 0,
  used_at     timestamptz,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
create index if not exists seller_login_codes_email_idx on public.seller_login_codes (email, created_at desc);
alter table public.seller_login_codes enable row level security;
revoke all on public.seller_login_codes from anon, authenticated;
grant select, insert, update on public.seller_login_codes to service_role;
