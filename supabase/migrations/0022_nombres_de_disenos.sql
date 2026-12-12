-- Nombres de los diseños: el back office pasa a usar los mismos que la web.
--   · "Prajim"  → "Salmo 27"
--   · "Havilah" → "Jardín"
-- Hasta acá la web los traducía (ALIAS en public/index.html) pero el back office mostraba el nombre viejo
-- (Productos, Nuevo pedido, Cambiar productos de un pedido).
-- Cambia solo productos.diseno: los slugs (biblia-prajim, journal-havilah-verde…) quedan como están,
-- porque son las claves del carrito, de las fotos y de los links. El Set sigue uniendo Biblia y Journal
-- porque los dos cambian juntos. Correrla dos veces no rompe nada.

update productos set diseno = 'Salmo 27' where lower(diseno) = 'prajim';
update productos set diseno = 'Jardín'   where lower(diseno) = 'havilah';

-- La Biblia Habitación verde quedó con el nombre "Biblia Salmo 27 · Verde" (su slug y su diseño son de Habitación)
update productos set nombre = 'Biblia Habitación · Verde'
 where slug = 'biblia-habitacion-verde' and diseno = 'Habitación' and nombre = 'Biblia Salmo 27 · Verde';
