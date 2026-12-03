-- Party-only tickets (Tere / Narayani, 3 Dec): for people who only want the nights, not the festival days.
--   Opening Party · Wed Dec 9            MXN 1,000
--   Barefoot Luxury Gala · Thu Dec 10    USD 100 (Hilton Motto Rooftop)
--   Community Night · Fri Dec 11         MXN 500 (La Veleta)
--   Full Tulum Party · Sat Dec 12        MXN 720 (closing)
alter table public.passes drop constraint if exists passes_category_check;
alter table public.passes add constraint passes_category_check
  check (category in ('festival', 'parties', 'business', 'hotel', 'whale-tank', 'sponsorship', 'residency', 'merch', 'other', 'test'));

-- price_usd for the peso products is only a reference at ~18.58; the charge is the MXN price.
insert into public.passes (id, name, price_usd, price_mxn, on_sale, hidden, sort_order, category, max_quantity, issues_tickets) values
  ('party-opening', 'Opening Party · Wed Dec 9', 53.82, 1000.00, true, false, 201, 'parties', 10, true),
  ('party-gala', 'Barefoot Luxury Gala · Thu Dec 10', 100.00, null, true, false, 202, 'parties', 10, true),
  ('party-community-night', 'Community Night · Fri Dec 11', 26.91, 500.00, true, false, 203, 'parties', 10, true),
  ('party-closing', 'Full Tulum Party · Sat Dec 12', 38.75, 720.00, true, false, 204, 'parties', 10, true)
on conflict (id) do update set name = excluded.name, price_usd = excluded.price_usd, price_mxn = excluded.price_mxn, on_sale = excluded.on_sale,
  hidden = excluded.hidden, sort_order = excluded.sort_order, category = excluded.category, max_quantity = excluded.max_quantity, issues_tickets = excluded.issues_tickets;
