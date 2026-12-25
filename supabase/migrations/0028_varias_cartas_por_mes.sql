-- Varias Cartas del jardín en el mismo mes (pedido de Federico). El número sigue siendo único (cartas_numero_key) y
-- carta_envios sigue haciendo que nadie reciba dos veces la misma carta.
-- Correr DESPUÉS de publicar el código que maneja varias: con el anterior, dos cartas programadas en un mes no salían.
drop index if exists cartas_mes_key;
create index if not exists cartas_mes_idx on cartas (mes);
