-- Reseñas de clientas: el mail «Tu pedido llegó» trae un link para dejarla desde la página privada del pedido.
-- Ninguna se muestra en la web: el back office las lee y marca cuáles se pueden publicar (solo si la clienta dio permiso).
-- Se puede correr más de una vez.

create table if not exists resenas (
  id               uuid primary key default gen_random_uuid(),
  pedido_id        uuid not null unique references pedidos(id) on delete cascade,
  nombre           text not null check (length(nombre) between 1 and 60),
  estrellas        smallint not null check (estrellas between 1 and 5),
  texto            text not null check (length(texto) between 1 and 1000),
  foto_path        text,                 -- archivo en el bucket privado "resenas"
  permiso_publicar boolean not null default false,
  publicada        boolean not null default false,
  created_at       timestamptz not null default now(),
  check (not publicada or permiso_publicar)
);
create index if not exists resenas_created on resenas (created_at desc);

alter table resenas enable row level security;
drop policy if exists resenas_admins on resenas;
create policy resenas_admins on resenas for all to authenticated using (is_admin()) with check (is_admin());
revoke all on resenas from anon;
grant select, insert, update, delete on resenas to authenticated;
grant select, insert on resenas to service_role;

-- Fotos de las reseñas: bucket privado, solo admins las ven (la clienta sube a través del servidor).
insert into storage.buckets (id, name, public) values ('resenas', 'resenas', false)
on conflict (id) do nothing;
drop policy if exists resenas_fotos_admins on storage.objects;
create policy resenas_fotos_admins on storage.objects for all to authenticated
using (bucket_id = 'resenas' and public.is_admin())
with check (bucket_id = 'resenas' and public.is_admin());
