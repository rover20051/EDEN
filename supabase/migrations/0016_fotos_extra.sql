-- Más de una foto por producto: además de la principal (foto_path), hasta 8 fotos extra que se ven en la ficha de la web.
-- Guarda el path de cada foto en el bucket público "productos", en el orden en que se muestran. Se puede correr más de una vez.

alter table productos add column if not exists fotos_extra text[] not null default '{}';

alter table productos drop constraint if exists productos_fotos_extra_max;
alter table productos add constraint productos_fotos_extra_max check (cardinality(fotos_extra) <= 8);

-- Control: tiene que aparecer la columna con 0 fotos en cada producto.
select slug, cardinality(fotos_extra) as fotos_extra from productos order by slug limit 5;
