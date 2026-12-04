-- Whale Tank public vote, Dec 4, 2026 (Ron):
-- 1) HTP is not coming to Tulum: hidden from the ballot (kept in the table, active = false).
-- 2) The three cohort startups missing from the ballot are added: Islands, Awaken and SIRTRACK
--    (Awaken and SIRTRACK show their name until their logos are uploaded in /admin/votos).
-- 3) New reset at 11:59 Tulum (17:59 UTC): every vote cast before that moment is archived and removed.
--    Votes cast after 11:59 are kept, whenever this migration runs.
update public.whale_startups set active = false, updated_at = now() where slug = 'htp-human-trust-protocol';

insert into public.whale_startups (slug, name, logo, sort_order) values
  ('islands', 'Islands', '/assets/whale-tank-logos/startups/islands-blanco.webp', 125),
  ('awaken', 'Awaken', null, 45),
  ('sirtrack', 'SIRTRACK', null, 185)
on conflict (slug) do update set active = true, updated_at = now();

insert into public.whale_votes_archive
select v.*, now(), 'reset 2026-12-04 11:59 Tulum' from public.whale_votes v
where v.created_at < timestamptz '2026-12-04 17:59:00+00';

delete from public.whale_votes where created_at < timestamptz '2026-12-04 17:59:00+00';
