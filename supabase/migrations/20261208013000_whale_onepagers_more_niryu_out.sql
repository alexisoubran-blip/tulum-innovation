-- One pages for IDRA Wellness, Islands and Nexostone; NIR-YU leaves the Whale Tank vote (Ron, 7 Dec).
update public.whale_startups set onepager = '/assets/whale-tank-onepagers/idra-wellness.pdf', updated_at = now() where slug = 'idra-wellness';
update public.whale_startups set onepager = '/assets/whale-tank-onepagers/islands.pdf', updated_at = now() where slug = 'islands';
update public.whale_startups set onepager = '/assets/whale-tank-onepagers/nexostone.pdf', updated_at = now() where slug = 'nexostone';
update public.whale_startups set active = false, onepager = null, updated_at = now() where slug = 'nir-yu';
