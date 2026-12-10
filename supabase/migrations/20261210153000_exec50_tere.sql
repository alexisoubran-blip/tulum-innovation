-- Dec 10: 50% off the Executive Pass, requested by Tere (LGM) for one buyer. Deactivate after that purchase:
--   update public.promo_codes set active = false where code = 'TIFEXEC50';
-- Link: https://www.tuluminnovationfest.com/s/TIFEXEC50
insert into public.promo_codes (code, speaker_name, organization, tier, active, sort_order, source, commission_pct, percent_off, applies_to)
values ('TIFEXEC50', 'Cortesía Executive 50%', 'Tulum Innovation Fest · Tere', 'Comunidad', true, 9999, 'admin', 0, 50, array['executive-pass'])
on conflict (code) do nothing;
