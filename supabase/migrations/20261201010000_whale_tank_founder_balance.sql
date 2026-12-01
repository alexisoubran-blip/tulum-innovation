-- Hidden product, sold only through its direct link (Tere, 29 Nov — Nawaiam / Horacio Llovet):
--   /checkout?pass=whale-tank-founder-balance   USD 1,800 · balance of the USD 2,500 Founder Full Experience
--   after the USD 700 Whale Tank reservation. Issues the founder's QR ticket like the full package.
insert into public.passes (id, name, price_usd, on_sale, hidden, sort_order, category, max_quantity, issues_tickets) values
  ('whale-tank-founder-balance', 'Whale Tank · Founder Full Experience (balance)', 1800.00, true, true, 101, 'whale-tank', 1, true)
on conflict (id) do update set name = excluded.name, price_usd = excluded.price_usd, on_sale = excluded.on_sale, hidden = excluded.hidden,
  category = excluded.category, max_quantity = excluded.max_quantity, issues_tickets = excluded.issues_tickets;
