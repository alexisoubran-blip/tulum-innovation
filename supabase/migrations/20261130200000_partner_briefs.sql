-- Private partner pages (/partners/<slug>): a guest answers a tailored brief (talk, Whale Tank, brand).
-- Write-only from the public API (validated in the app); read only by the admin. No anon access.
create table if not exists public.partner_briefs (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null check (slug ~ '^[a-z0-9-]{2,60}$'),
  answers     jsonb not null check (pg_column_size(answers) < 60000),
  created_at  timestamptz not null default now()
);
create index if not exists partner_briefs_slug_idx on public.partner_briefs (slug, created_at desc);
alter table public.partner_briefs enable row level security;
revoke all on public.partner_briefs from anon, authenticated;
grant select, insert on public.partner_briefs to service_role;
