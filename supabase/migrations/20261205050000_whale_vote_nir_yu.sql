-- Nir-Yu joins the public vote (its folder appeared in Ron's "Logos Startups" on Dec 4). Shown by name until its logo arrives.
insert into public.whale_startups (slug, name, logo, sort_order) values ('nir-yu', 'Nir-Yu', null, 150)
on conflict (slug) do update set active = true, updated_at = now();
