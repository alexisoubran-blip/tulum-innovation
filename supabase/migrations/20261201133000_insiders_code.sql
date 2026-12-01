-- LDU / Alejandra Tamez video (1 Dec): 50% off General Access through a trackable link.
--   https://www.tuluminnovationfest.com/s/INSIDERS?utm_source=ldu&utm_medium=video&utm_campaign=insiders
-- Campaign code: no seller commission and kept out of the public leaderboard (source = 'campaign').
insert into public.promo_codes (code, speaker_name, organization, tier, active, sort_order, source, commission_pct, percent_off, applies_to)
values ('INSIDERS', 'Insiders · LDU', 'LDU · video del festival', 'Equipo TIF', true, 9010, 'campaign', 0, 50, array['general-access'])
on conflict (code) do nothing;
