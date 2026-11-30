-- Cyber Week 2026: special prices for the same General Access and Executive passes, sold only from /cyber-week
-- (hidden from the catalog; the checkout link includes them). The sale closes Sunday, December 6, 23:59 Tulum time
-- (availableUntil in catalog-content). Seller codes do not stack: their applies_to stays general/executive.
insert into public.passes (id, name, price_usd, on_sale, hidden, sort_order, category, max_quantity, issues_tickets) values
  ('cyber-general',   'General Access · Cyber Week',   150.00,  true, true, 12, 'festival', 10, true),
  ('cyber-executive', 'Executive Pass · Cyber Week',  1200.00,  true, true, 22, 'festival', 10, true)
on conflict (id) do update set name = excluded.name, price_usd = excluded.price_usd, on_sale = excluded.on_sale,
  hidden = excluded.hidden, sort_order = excluded.sort_order, category = excluded.category,
  max_quantity = excluded.max_quantity, issues_tickets = excluded.issues_tickets;
