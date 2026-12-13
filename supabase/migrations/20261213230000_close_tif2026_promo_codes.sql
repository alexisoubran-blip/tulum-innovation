-- TIF 2026 is over: deactivate every 2026 discount/affiliate code (TIFEXEC50, YAKU, speakers, partners).
-- Rows stay for commission history; flip `active` back per code if one is reused for 2027.
update public.promo_codes set active = false where active is true;
