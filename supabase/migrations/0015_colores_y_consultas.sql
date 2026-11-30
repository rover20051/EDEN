-- Colores de las Biblias y Journals, y consultas del formulario de contacto. Se puede correr más de una vez.
-- Cada color de un diseño es un producto propio: así tiene su stock, su foto y el pedido dice cuál hay que armar.

create table if not exists colores (
  id     text primary key check (id ~ '^[a-z0-9-]{2,30}$'),
  nombre text not null check (length(trim(nombre)) > 0),
  hex    text not null check (hex ~ '^#[0-9A-Fa-f]{6}$'),
  orden  int not null default 0
);
insert into colores (id, nombre, hex, orden) values
  ('marron', 'Marrón', '#6E412C', 1),
  ('chocolate', 'Marrón chocolate', '#3A2722', 2),
  ('verde', 'Verde', '#2F5B38', 3)
on conflict (id) do nothing;

alter table productos add column if not exists color text references colores (id) on update cascade;

-- La "Biblia Origen" cargada con el diseño "Verde oliva" pasa a ser Origen en verde (conserva su foto).
update productos set diseno = 'Origen', color = 'verde', nombre = 'Biblia Origen · Verde'
 where slug = 'biblia-origen-2' and diseno = 'Verde oliva'
   and not exists (select 1 from productos where tipo = 'biblia' and diseno = 'Origen' and color = 'verde');

-- Lo que ya existía es el marrón (la foto principal de la web) y conserva su stock.
update productos set color = 'marron', nombre = nombre || ' · Marrón'
 where color is null and tipo in ('biblia', 'journal') and position(' · ' in nombre) = 0;

create unique index if not exists productos_diseno_color on productos (tipo, diseno, color) where color is not null;

-- Los demás colores de cada diseño, sin stock: se carga con su primera tanda.
insert into productos (slug, nombre, tipo, diseno, color, precio, precio_anterior, etiqueta, descripcion, verbo, frase, medidas, activo, orden)
select p.slug || '-' || c.id, split_part(p.nombre, ' · ', 1) || ' · ' || c.nombre, p.tipo, p.diseno, c.id,
       p.precio, p.precio_anterior, p.etiqueta, p.descripcion, p.verbo, p.frase, p.medidas, p.activo, p.orden
from productos p cross join colores c
where p.color = 'marron' and c.id <> 'marron'
  and not exists (select 1 from productos x where x.tipo = p.tipo and x.diseno = p.diseno and x.color = c.id)
on conflict (slug) do nothing;

-- Consultas del formulario de contacto de la web.
create table if not exists consultas (
  id         uuid primary key default gen_random_uuid(),
  nombre     text,
  email      text not null,
  telefono   text,
  mensaje    text not null check (length(mensaje) between 1 and 2000),
  respondida boolean not null default false,
  acepta_novedades boolean not null default false,
  created_at timestamptz not null default now()
);
alter table consultas add column if not exists acepta_novedades boolean not null default false;
create index if not exists consultas_created on consultas (created_at desc);

alter table colores enable row level security;
alter table consultas enable row level security;
drop policy if exists colores_admins on colores;
create policy colores_admins on colores for all to authenticated using (is_admin()) with check (is_admin());
drop policy if exists consultas_admins on consultas;
create policy consultas_admins on consultas for all to authenticated using (is_admin()) with check (is_admin());
revoke all on colores, consultas from anon;
grant select, insert, update, delete on colores, consultas to authenticated;
grant select on colores to service_role;
grant select, insert on consultas to service_role;

-- Control: cada diseño con sus colores y su stock.
select p.tipo, p.diseno, p.color, p.nombre, coalesce(s.disponibles, 0) as stock
from productos p left join v_stock s on s.producto_id = p.id
where p.color is not null
order by p.tipo, p.diseno, p.color;
