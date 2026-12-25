-- Elegir el día y la hora al programar una Carta del jardín, o mandarla en el momento (pedido de Federico).
--   sale_at       cuándo sale por mail. Vacío = como siempre: el día 1 de su mes a las 9 (o en la próxima hora si ya empezó).
--   web_al_salir  aparece en la web apenas sale, sin esperar al día 5 (la usa «Mandar ahora»).
-- Solo suma dos columnas: las cartas que ya están no cambian. Se puede correr antes de publicar el código.

alter table cartas
  add column if not exists sale_at timestamptz,
  add column if not exists web_al_salir boolean not null default false;
