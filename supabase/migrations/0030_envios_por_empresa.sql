-- Envío por empresa en el checkout: quien compra elige entre Correo Argentino, Andreani, OCA, Vía Cargo…
-- con el precio a su código postal. El servidor de la web cotiza (en vivo con la API de cada empresa si hay
-- credenciales, si no con la tabla por provincia de esa empresa) y le pasa a la base el envío elegido.
--   · ajustes.envio_cp_origen: código postal desde donde se despacha (lo piden las cotizaciones en vivo)
--   · ajustes.envio_paquetes: peso y medidas de una pieza de cada tipo, más el embalaje
--   · ajustes.envio_empresas: qué empresas se ofrecen y la tabla por provincia de cada una
--   · pedidos.envio_empresa / envio_servicio: lo que eligió el cliente ("Andreani", "A sucursal")
--   · crear_pedido_web acepta p.envio = {empresa, servicio, precio, gratis_si_alcanza}. Sin p.envio sigue como antes
--     (tabla general por provincia). Con "envío gratis desde", la opción más barata queda sin cargo.
-- Correrla dos veces no rompe nada.

alter table ajustes
  add column if not exists envio_cp_origen text,
  add column if not exists envio_paquetes jsonb not null default '{}',
  add column if not exists envio_empresas jsonb not null default '{}';
comment on column ajustes.envio_cp_origen is 'Código postal de origen de los envíos (4 números).';
comment on column ajustes.envio_paquetes is 'Por tipo de producto: {"biblia": {"peso_g": 800, "largo": 24, "ancho": 16, "alto": 3}, …, "embalaje_g": 150}.';
comment on column ajustes.envio_empresas is 'Por empresa: {"andreani": {"activa": true, "tarifas": {"Córdoba": 9500, …}}, …}.';

alter table pedidos
  add column if not exists envio_empresa text,
  add column if not exists envio_servicio text;
comment on column pedidos.envio_empresa is 'Empresa de envío que eligió el cliente en la web.';
comment on column pedidos.envio_servicio is 'Servicio elegido: "A domicilio", "A sucursal".';

create or replace function crear_pedido_web(p jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_medio text := p ->> 'medio_pago';
  v_envio jsonb := p -> 'envio';
  v_precio_envio bigint;
  v_gratis_desde bigint;
  v_id uuid;
  v_ped pedidos%rowtype;
begin
  if not es_servidor() then raise exception 'No autorizado' using errcode = '42501'; end if;
  if v_medio not in ('transferencia', 'nave', 'mercadopago') then raise exception 'Medio de pago inválido'; end if;
  if length(trim(coalesce(p -> 'cliente' ->> 'nombre', ''))) < 2 then raise exception 'Falta el nombre'; end if;
  if coalesce(p -> 'cliente' ->> 'email', '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Mail inválido'; end if;
  if v_envio is not null and jsonb_typeof(v_envio) = 'object' then
    v_precio_envio := (v_envio ->> 'precio')::bigint;
    if v_precio_envio is null or v_precio_envio < 0 or v_precio_envio > 10000000 then raise exception 'Envío inválido'; end if;
    if length(trim(coalesce(v_envio ->> 'empresa', ''))) = 0 then raise exception 'Envío inválido'; end if;
  else
    v_envio := null;
  end if;

  v_id := crear_pedido(jsonb_build_object(
    'cliente', jsonb_build_object(
      'nombre', p -> 'cliente' ->> 'nombre', 'email', p -> 'cliente' ->> 'email',
      'whatsapp', p -> 'cliente' ->> 'whatsapp', 'provincia', p -> 'cliente' ->> 'provincia',
      'origen', nullif(p -> 'cliente' ->> 'origen', '')),
    'tipo', 'venta',
    'canal', 'web',
    'medio_pago', v_medio,
    'ya_pagado', false,
    'items', p -> 'items',
    'cupon', p ->> 'cupon',
    -- Con envío elegido, el precio lo cotizó el servidor de la web; sin él, la tabla general por provincia.
    'envio_auto', v_envio is null,
    'envio_cobrado', coalesce(v_precio_envio, 0),
    'es_regalo', coalesce((p ->> 'es_regalo')::boolean, false),
    'regalo_para', p ->> 'regalo_para',
    'regalo_mensaje', p ->> 'regalo_mensaje',
    'direccion_envio', p ->> 'direccion_envio',
    'nota', p ->> 'nota'));

  if v_envio is not null then
    -- Envío gratis desde cierto monto (después de descuentos): solo para la opción más barata.
    select envio_gratis_desde into v_gratis_desde from ajustes where id = 1;
    update pedidos
    set envio_empresa = left(trim(v_envio ->> 'empresa'), 60),
        envio_servicio = nullif(left(trim(coalesce(v_envio ->> 'servicio', '')), 60), ''),
        envio_cobrado = case
          when coalesce((v_envio ->> 'gratis_si_alcanza')::boolean, false) and v_gratis_desde is not null
               and total - envio_cobrado >= v_gratis_desde then 0
          else envio_cobrado end
    where id = v_id;
    -- crear_pedido ya anotó el pago pendiente de la transferencia con el total: que siga al envío final.
    update pagos set bruto = (select total from pedidos where id = v_id) where pedido_id = v_id and estado = 'pendiente';
  end if;

  -- Tarjeta: si no completa el pago, el stock se libera antes que en una transferencia.
  if v_medio in ('nave', 'mercadopago') then
    update pedidos set vence_at = now() + make_interval(hours => (select horas_vencimiento_nave from ajustes where id = 1))
    where id = v_id;
    insert into pagos (pedido_id, medio, estado, bruto) select v_id, v_medio::medio_pago, 'pendiente', total from pedidos where id = v_id;
  end if;

  select * into v_ped from pedidos where id = v_id;
  return jsonb_build_object('id', v_ped.id, 'token', v_ped.token_publico, 'numero', v_ped.numero, 'total', v_ped.total);
end $$;

revoke execute on function crear_pedido_web(jsonb) from public, anon, authenticated;
grant execute on function crear_pedido_web(jsonb) to service_role;
