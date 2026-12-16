-- De dónde vino cada pedido, para medir qué trae ventas (plan de SEO, GEO y marketing, 16/12/2026).
-- La web guarda acá la visita que trajo al comprador: utm_source/medium/campaign, gclid o fbclid, el sitio que lo mandó
-- (Google, Instagram, ChatGPT…), la página por la que entró y el identificador de Google Analytics del navegador,
-- para mandar la compra a Analytics cuando el pago se confirma en el back office.
-- Sin datos personales: nada de mail, nombre ni teléfono. Se puede correr antes o después de publicar la web.
alter table pedidos add column if not exists medicion jsonb;
comment on column pedidos.medicion is 'Visita que trajo el pedido (utm, sitio de origen, página de entrada) y el id de Google Analytics del navegador';
