-- Partner keys with scope 'whale' only open /admin/whale-resultados (Whale Tank results, read-only, no voter contacts).
alter table public.partner_access drop constraint if exists partner_access_scope_check;
alter table public.partner_access add constraint partner_access_scope_check check (scope in ('own', 'all', 'whale'));
