-- Yaku (Yaku Means Water · production team, plays the Full Tulum Party), Dec 9: affiliate code for his guests.
-- Same terms as community sellers: 10% off General Access and Executive Pass, 25% commission. Share link:
--   https://www.tuluminnovationfest.com/s/YAKU?utm_source=yaku&utm_medium=whatsapp&utm_campaign=affiliates
insert into public.promo_codes (code, speaker_name, organization, tier, active, sort_order, source, commission_pct, percent_off, applies_to)
values ('YAKU', 'Yaku Means Water', 'Yaku Means Water · producción', 'Comunidad', true, 1000, 'self-serve', 25, 10, array['general-access', 'executive-pass'])
on conflict (code) do nothing;
