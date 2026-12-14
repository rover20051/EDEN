-- Cambiar los productos de un pedido ya entregado: el cliente se arrepintió o cambió el modelo (otro color, rayado
-- por liso, otra Biblia...). Se corre una vez en Supabase → SQL Editor; se puede correr de nuevo sin problema.
--
-- El stock se mueve solo: v_stock cuenta lo comprometido en los pedidos no cancelados, así que lo que sale del pedido
-- vuelve a estar disponible y lo que entra se descuenta. Cada pieza nueva sale de su tanda más vieja con lugar (FIFO),
-- igual que en una venta, y el costo de la línea se recalcula con esa tanda.
--
-- Reglas:
--   · solo pedidos entregados
--   · cambiar el modelo de una línea es por otro del mismo tipo (Biblia por Biblia, Journal por Journal, o de la
--     misma categoría) y la línea conserva el precio que se cobró: es un cambio, no una venta nueva
--   · una línea puede subir o bajar de cantidad (conserva su precio por unidad) o sacarse
--   · una línea nueva entra al precio de la web de hoy (en una salida sin cobro, a $0)
--   · las piezas de un pack se pueden cambiar de modelo, pero no sacar ni cambiar de cantidad
--   · no deja vender lo que no hay: si una pieza que entra no tiene stock, no se guarda nada
--   · el total se recalcula (subtotal, Set, mismo descuento y envío). Los pagos no se tocan: si el total cambió,
--     el detalle del pedido muestra cuánto hay que cobrar o devolver
--   · queda en el historial del pedido qué había antes, qué quedó, el total de antes y el de ahora y el motivo
--
-- p: { items: [{ id?, producto_id, cantidad }], motivo? }
--    Con id: una línea que ya estaba (puede cambiar de producto o de cantidad). Sin id: una línea nueva.
--    Las líneas que ya estaban y no vienen en la lista se sacan del pedido.

-- Descuento del Set sobre las Biblias y Journals sueltos (fuera de packs y sin precio especial), como en crear_pedido.
create or replace function _descuento_set_sueltos(p_pedido uuid, p_precio_set bigint) returns bigint
language sql stable set search_path = public as $$
  select case when x.pares > 0 and p_precio_set > 0
              then greatest(0, x.pares * (x.min_biblia + x.min_journal - p_precio_set)) else 0 end
  from (
    select coalesce(least(sum(i.cantidad) filter (where pr.tipo = 'biblia'), sum(i.cantidad) filter (where pr.tipo = 'journal')), 0) as pares,
           min(i.precio_unitario) filter (where pr.tipo = 'biblia') as min_biblia,
           min(i.precio_unitario) filter (where pr.tipo = 'journal') as min_journal
    from pedido_items i join productos pr on pr.id = i.producto_id
    where i.pedido_id = p_pedido and i.pack_id is null and i.precio_lista is null
  ) x;
$$;

-- Lo que tiene el pedido, para el historial: [{producto, cantidad, pack?}].
create or replace function _lineas_pedido(p_pedido uuid) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('producto', pr.nombre, 'cantidad', i.cantidad, 'pack', pk.nombre)
                            order by pk.nombre nulls last, pr.nombre), '[]')
  from pedido_items i
  join productos pr on pr.id = i.producto_id
  left join packs pk on pk.id = i.pack_id
  where i.pedido_id = p_pedido;
$$;

create or replace function cambiar_productos_pedido(p_pedido uuid, p jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  v_ped pedidos%rowtype;
  v_salida boolean;
  v_aj ajustes%rowtype;
  v_linea jsonb;
  v_id uuid;
  v_ids uuid[] := '{}';
  v_cant int;
  v_viejo pedido_items%rowtype;
  v_prod productos%rowtype;
  v_prod_viejo productos%rowtype;
  v_cant_antes jsonb;
  v_antes jsonb;
  v_despues jsonb;
  v_set_antes bigint;
  v_subtotal bigint;
  v_desc_set bigint;
  v_desc bigint;
  v_total bigint;
  v_cobrado bigint;
  v_falta record;
  v_n int;
  v_cambios int := 0;
  v_motivo text := nullif(left(trim(coalesce(p ->> 'motivo', '')), 300), '');
begin
  perform _exigir_admin();
  select * into v_ped from pedidos where id = p_pedido for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if v_ped.estado <> 'entregado' then raise exception 'Solo se pueden cambiar los productos de un pedido entregado'; end if;
  if jsonb_typeof(p -> 'items') is distinct from 'array' or jsonb_array_length(p -> 'items') = 0 then
    raise exception 'El pedido tiene que quedar con al menos un producto';
  end if;
  v_salida := v_ped.tipo = 'salida';
  select * into v_aj from ajustes where id = 1;

  -- Un cambio a la vez con las ventas: no se entrega dos veces la misma pieza.
  perform pg_advisory_xact_lock(hashtext('eden_stock'));

  v_antes := _lineas_pedido(p_pedido);
  v_set_antes := _descuento_set_sueltos(p_pedido, v_aj.precio_set);
  select coalesce(jsonb_object_agg(producto_id, n), '{}') into v_cant_antes
  from (select producto_id, sum(cantidad)::int as n from pedido_items where pedido_id = p_pedido group by 1) x;

  -- Las líneas que siguen tienen que ser de este pedido, una sola vez cada una.
  for v_linea in select * from jsonb_array_elements(p -> 'items') loop
    v_id := nullif(v_linea ->> 'id', '')::uuid;
    continue when v_id is null;
    if v_id = any(v_ids) then raise exception 'Una línea del pedido aparece dos veces'; end if;
    if not exists (select 1 from pedido_items where id = v_id and pedido_id = p_pedido) then
      raise exception 'Esa línea no es de este pedido';
    end if;
    v_ids := v_ids || v_id;
  end loop;

  -- Lo que se saca (sus tandas se liberan solas: las asignaciones se borran con la línea).
  if exists (select 1 from pedido_items where pedido_id = p_pedido and pack_id is not null and not (id = any(v_ids))) then
    raise exception 'No se puede sacar una pieza de un pack: se le puede cambiar el modelo';
  end if;
  delete from pedido_items where pedido_id = p_pedido and not (id = any(v_ids));
  get diagnostics v_n = row_count;
  v_cambios := v_cambios + v_n;

  for v_linea in select * from jsonb_array_elements(p -> 'items') loop
    v_id := nullif(v_linea ->> 'id', '')::uuid;
    v_cant := (v_linea ->> 'cantidad')::int;
    if v_cant is null or v_cant <= 0 then raise exception 'Cantidad inválida'; end if;
    select * into v_prod from productos where id = nullif(v_linea ->> 'producto_id', '')::uuid;
    if not found then raise exception 'Producto inexistente'; end if;

    if v_id is null then
      -- Línea nueva: al precio de la web de hoy.
      if not (v_prod.activo or v_salida) then raise exception '% no está a la venta', v_prod.nombre; end if;
      insert into pedido_items (pedido_id, producto_id, cantidad, precio_unitario, costo_unitario)
      values (p_pedido, v_prod.id, v_cant, case when v_salida then 0 else v_prod.precio end, 0)
      returning id into v_id;
      update pedido_items set costo_unitario = _asignar_tandas(v_id, v_prod.id, v_cant) where id = v_id;
      v_cambios := v_cambios + 1;
      continue;
    end if;

    select * into v_viejo from pedido_items where id = v_id;
    continue when v_viejo.producto_id = v_prod.id and v_viejo.cantidad = v_cant;

    if v_viejo.producto_id <> v_prod.id then
      select * into v_prod_viejo from productos where id = v_viejo.producto_id;
      if v_prod.tipo <> v_prod_viejo.tipo or v_prod.categoria is distinct from v_prod_viejo.categoria then
        raise exception '% solo se puede cambiar por otro modelo del mismo tipo (para cambiarlo por otra cosa, sacalo y agregá el nuevo)', v_prod_viejo.nombre;
      end if;
      if not (v_prod.activo or v_salida) then raise exception '% no está a la venta', v_prod.nombre; end if;
    end if;
    if v_viejo.pack_id is not null and v_cant <> v_viejo.cantidad then
      raise exception 'Las piezas de un pack no cambian de cantidad: se les puede cambiar el modelo';
    end if;

    -- Conserva el precio cobrado por unidad; la pieza sale de nuevo de su tanda más vieja con lugar.
    delete from asignaciones where pedido_item_id = v_id;
    update pedido_items
       set producto_id = v_prod.id,
           cantidad = v_cant,
           precio_lista = case when precio_lista is not null and v_viejo.producto_id <> v_prod.id then v_prod.precio else precio_lista end
     where id = v_id;
    update pedido_items set costo_unitario = _asignar_tandas(v_id, v_prod.id, v_cant) where id = v_id;
    v_cambios := v_cambios + 1;
  end loop;

  if v_cambios = 0 then raise exception 'No hay cambios para guardar'; end if;

  -- Stock: solo se controla lo que entra de más (lo demás ya estaba entregado).
  select s.nombre into v_falta
  from v_stock s
  where s.disponibles < 0
    and s.producto_id in (
      select i.producto_id from pedido_items i where i.pedido_id = p_pedido
      group by i.producto_id
      having sum(i.cantidad) > coalesce((v_cant_antes ->> i.producto_id::text)::int, 0))
  limit 1;
  if found then raise exception 'No hay stock de %', v_falta.nombre; end if;

  -- Total: subtotal de las líneas, el Set vuelve a calcularse sobre los sueltos (el descuento de los packs no cambia
  -- porque sus piezas conservan precio y cantidad) y el descuento y el envío quedan como estaban.
  if not v_salida then
    select coalesce(sum(cantidad * precio_unitario), 0) into v_subtotal from pedido_items where pedido_id = p_pedido;
    v_desc_set := least(greatest(0, v_ped.descuento_set - v_set_antes + _descuento_set_sueltos(p_pedido, v_aj.precio_set)), v_subtotal);
    v_desc := least(v_ped.descuento, v_subtotal - v_desc_set);
    update pedidos
       set subtotal = v_subtotal, descuento_set = v_desc_set, descuento = v_desc,
           descuento_cupon = least(descuento_cupon, v_desc)
     where id = p_pedido;
  end if;

  select total into v_total from pedidos where id = p_pedido;
  select coalesce((select sum(bruto) from pagos where pedido_id = p_pedido and estado = 'aprobado'), 0)
       - coalesce((select sum(monto) from devoluciones where pedido_id = p_pedido), 0)
    into v_cobrado;
  v_despues := _lineas_pedido(p_pedido);

  insert into eventos (pedido_id, tipo, detalle)
  values (p_pedido, 'productos_cambiados', jsonb_build_object(
    'antes', v_antes, 'despues', v_despues, 'total_antes', v_ped.total, 'total_despues', v_total, 'motivo', v_motivo));

  return jsonb_build_object('total_antes', v_ped.total, 'total_despues', v_total, 'cobrado', v_cobrado);
end $$;

revoke execute on function _descuento_set_sueltos(uuid, bigint), _lineas_pedido(uuid), cambiar_productos_pedido(uuid, jsonb) from public, anon;
grant execute on function _descuento_set_sueltos(uuid, bigint), _lineas_pedido(uuid), cambiar_productos_pedido(uuid, jsonb) to authenticated, service_role;
