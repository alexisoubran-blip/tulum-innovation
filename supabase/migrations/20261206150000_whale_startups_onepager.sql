-- One-page per Whale Tank startup (opened from the vote list and the cohort grid on /whale-tank).
alter table public.whale_startups add column if not exists onepager text;
