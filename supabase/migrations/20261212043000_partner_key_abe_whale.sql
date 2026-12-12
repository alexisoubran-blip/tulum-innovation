-- Clave personal de Abraham (Abe) Ramos para ver resultados de Whale Tank (/admin/whale-resultados).
-- Scope 'whale': solo resultados, de lectura, sin contactos de votantes. Aquí solo vive el hash SHA-256 de la clave.
insert into public.partner_access (slug, name, scope, token_hash)
values ('abe-ramos', 'Abraham (Abe) Ramos', 'whale', '955b3adb2ac2470c321d6bce34e2c790dbe165588c4a3f98dc0b3ab2111dfacb')
on conflict (slug) do nothing;
