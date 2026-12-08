-- Peter asked for the ballot name "aCure" (Dec 8): shown as Black Rock aCure; slug kept so existing votes stay valid.
update public.whale_startups set name = 'Black Rock aCure', updated_at = now() where slug = 'black-rock-consultancy';
