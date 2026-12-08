-- Private products, sold only through their direct links (hidden = true):
--   el-faro-community · Frances' community leaders, 4 days, MXN 500 (Tere, 8 Dec: "para su gente sin publicarla")
--   vendor-fee        · vendor stand flat fee Wed–Sat, MXN 720, no commission (Narayani, 7 Dec)
-- price_usd is only a reference at ~20; the charge is the MXN price.
insert into public.passes (id, name, price_usd, price_mxn, on_sale, hidden, sort_order, category, max_quantity, issues_tickets) values
  ('el-faro-community', 'Comunidad El Faro · 4 días (9–12 dic)', 25.00, 500.00, true, true, 240, 'festival', 2, true),
  ('vendor-fee', 'Vendor · Cuota fija mié 9 – sáb 12 dic', 36.00, 720.00, true, true, 241, 'other', 1, false)
on conflict (id) do update set name = excluded.name, price_usd = excluded.price_usd, price_mxn = excluded.price_mxn, on_sale = excluded.on_sale,
  hidden = excluded.hidden, sort_order = excluded.sort_order, category = excluded.category, max_quantity = excluded.max_quantity, issues_tickets = excluded.issues_tickets;
