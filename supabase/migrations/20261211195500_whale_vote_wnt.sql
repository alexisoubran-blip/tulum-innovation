-- Waste Neutral Technologies (Petgas) joins the Whale Tank 2026 ballot with its one page (Alexis, Dec 11).
insert into public.whale_startups (slug, name, website, logo, onepager, sort_order, active)
values ('waste-neutral-technologies', 'Waste Neutral Technologies', 'https://waste-neutral.tech/',
        '/assets/whale-tank-logos/startups/waste-neutral-technologies-blanco.webp',
        '/assets/whale-tank-onepagers/waste-neutral-technologies.pdf', 200, true)
on conflict (slug) do update set name = excluded.name, website = excluded.website, logo = excluded.logo,
  onepager = excluded.onepager, active = true, updated_at = now();
