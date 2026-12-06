-- HTP · Human Trust Protocol confirmed and paid (Ron, Dec 5): back on the ballot.
update public.whale_startups set active = true, updated_at = now() where slug = 'htp-human-trust-protocol';
