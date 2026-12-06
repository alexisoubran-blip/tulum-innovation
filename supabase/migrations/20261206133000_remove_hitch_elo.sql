-- Tere, Dec 6: Hitch off the Whale Tank ballot; Elo Cadenas (PXO Token / Arkangeles) off the speaker challenge.
update public.whale_startups set active = false, updated_at = now() where slug = 'hitch';
update public.promo_codes set active = false where code = 'ELO10';
