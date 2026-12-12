-- Whale Tank, 11 de diciembre de 2026 (22:16 Cancún): reseteo SOLO del voto del jurado (mentores e inversionistas).
-- El voto público (whale_votes y whale_votes_archive) NO se modifica: solo se copia a un respaldo.

-- 1) Respaldo completo de todos los votos recibidos hasta ahora, antes de cualquier cambio.
create table if not exists public.whale_votes_backup_20261212 as table public.whale_votes;
create table if not exists public.whale_votes_archive_backup_20261212 as table public.whale_votes_archive;
create table if not exists public.whale_jury_votes_backup_20261212 as table public.whale_jury_votes;

alter table public.whale_votes_backup_20261212 enable row level security;
alter table public.whale_votes_archive_backup_20261212 enable row level security;
alter table public.whale_jury_votes_backup_20261212 enable row level security;
revoke all on public.whale_votes_backup_20261212 from anon, authenticated;
revoke all on public.whale_votes_archive_backup_20261212 from anon, authenticated;
revoke all on public.whale_jury_votes_backup_20261212 from anon, authenticated;

-- 2) Archivo del jurado (igual que el reseteo público del 3 de diciembre): se copia y luego se vacía.
create table if not exists public.whale_jury_votes_archive (like public.whale_jury_votes including defaults);
alter table public.whale_jury_votes_archive add column if not exists archived_at timestamptz not null default now();
alter table public.whale_jury_votes_archive add column if not exists archive_reason text;
alter table public.whale_jury_votes_archive enable row level security;
revoke all on public.whale_jury_votes_archive from anon, authenticated;

insert into public.whale_jury_votes_archive
select v.*, now(), 'reset jurado 2026-12-12' from public.whale_jury_votes v;

-- 3) Se vacía solo la tabla del jurado, para que los 18 nombres puedan volver a votar.
delete from public.whale_jury_votes;
