-- Day Pass back to its regular price (US$78 ≈ MXN 1,500). Guest / ambassador links get 50% off
-- in code (PASS_DISCOUNT_PCT in lib/ticketing/checkout.mjs) → US$39. Alexis + Iván, Dec 5.
update public.passes set price_usd = 78.00, price_mxn = null where id = 'day-pass';
