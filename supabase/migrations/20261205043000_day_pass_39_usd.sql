-- Day Pass at US$39 (Iván, Dec 4 night: "1,500 es mucho"). Priced in USD and charged in MXN at the checkout rate,
-- like the other USD passes (price_mxn null). The Tulum-residents day pass keeps its MXN 720.
update public.passes set price_usd = 39.00, price_mxn = null where id = 'day-pass';
