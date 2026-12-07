-- Hojas de los journals (rayadas o lisas): cada una es un producto propio, con su stock, como cada color.
-- Solo agrega la columna: los productos lisos y el reparto del stock se cargan aparte, después de publicar la web
-- que sabe mostrarlos (si no, la web vieja los mostraría como journals repetidos).

alter table productos add column if not exists hoja text check (hoja in ('rayado', 'liso'));
alter table productos drop constraint if exists productos_hoja_solo_journal;
alter table productos add constraint productos_hoja_solo_journal check (hoja is null or tipo = 'journal');

-- Un mismo diseño puede estar en el mismo color dos veces si cambian las hojas.
drop index if exists productos_diseno_color;
create unique index if not exists productos_diseno_color_hoja on productos (tipo, diseno, color, coalesce(hoja, '')) where color is not null;
