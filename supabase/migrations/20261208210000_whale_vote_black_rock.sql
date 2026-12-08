-- Black Rock Consultancy (Peter) joins the public vote: confirmed Whale Tank participant, logo approved Dec 6.
insert into public.whale_startups (slug, name, logo, sort_order) values
  ('black-rock-consultancy', 'Black Rock Consultancy', '/assets/whale-tank-logos/startups/black-rock-consultancy-blanco.webp', 55)
on conflict (slug) do update set name = excluded.name, logo = excluded.logo, active = true, updated_at = now();
