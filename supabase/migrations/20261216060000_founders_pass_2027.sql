-- TIF 2027 Founders Pass (Alexis, Dec 16 2026): USD 100, no quota, no deadline.
-- issues_tickets = false: the buyer gets a payment confirmation now; the 2027 QR pass is issued closer to the festival.
insert into public.passes (id, name, price_usd, price_mxn, on_sale, hidden, sort_order, category, max_quantity, issues_tickets) values
  ('founders-2027', 'Founders Pass · TIF 2027 (7–12 dic 2027)', 100.00, null, true, false, 1, 'festival', 10, false)
on conflict (id) do update set name = excluded.name, price_usd = excluded.price_usd, price_mxn = excluded.price_mxn, on_sale = excluded.on_sale,
  hidden = excluded.hidden, sort_order = excluded.sort_order, category = excluded.category, max_quantity = excluded.max_quantity, issues_tickets = excluded.issues_tickets;
