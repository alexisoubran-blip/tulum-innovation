-- Day Pass · Tulum Residents at US$39, same as the Day Pass with a guest link (Iván, Dec 5).
update public.passes set price_usd = 39.00, price_mxn = null where id = 'day-pass-community';
