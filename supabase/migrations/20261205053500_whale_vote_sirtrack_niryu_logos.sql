-- SIRTRACK and Nir-Yu logos for the public vote (sent by Alexis, Dec 4 night). Name as the brand writes it: NIR-YU.
update public.whale_startups set logo = '/assets/whale-tank-logos/startups/sirtrack-blanco.webp', updated_at = now() where slug = 'sirtrack';
update public.whale_startups set logo = '/assets/whale-tank-logos/startups/nir-yu-blanco.webp', name = 'NIR-YU', updated_at = now() where slug = 'nir-yu';
