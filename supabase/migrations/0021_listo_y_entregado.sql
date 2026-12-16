-- Pedido «listo para enviar» y entrega registrada desde el panel o, más adelante, desde Uber, Andreani o Correo Argentino.
-- Se corre una vez en Supabase → SQL Editor, antes de publicar la web que lo usa; se puede correr de nuevo sin problema.
-- La web de antes sigue andando con esto corrido (marcar_entregado conserva su forma de llamarlo).
--
-- · pedidos.listo_at: cuándo quedó preparado y listo para enviar. No es un estado nuevo: el pedido sigue en
--   «Preparando» hasta que se despacha, así el stock, los números y los reportes que miran el estado no cambian.
-- · marcar_listo: lo marca y avisa si cambió (si estaba pagado, pasa también a «Preparando»). Repetirlo no hace nada.
-- · marcar_entregado: ahora anota de dónde vino la entrega (panel, uber, andreani, correo_argentino) y, si el pedido
--   ya estaba entregado, no da error: devuelve false. Así un aviso de la empresa de envío que llega dos veces no rompe
--   nada ni manda dos mails.

alter table pedidos add column if not exists listo_at timestamptz;

create or replace function marcar_listo(p_pedido uuid) returns boolean
language plpgsql set search_path = public as $$
declare
  v_estado estado_pedido;
  v_listo timestamptz;
begin
  perform _exigir_admin();
  select estado, listo_at into v_estado, v_listo from pedidos where id = p_pedido for update;
  if v_estado is null or v_estado not in ('pagado', 'en_preparacion') then
    raise exception 'El pedido tiene que estar pagado o en preparación';
  end if;
  if v_listo is not null then return false; end if;
  update pedidos set estado = 'en_preparacion', listo_at = now() where id = p_pedido;
  insert into eventos (pedido_id, tipo) values (p_pedido, 'listo');
  return true;
end $$;

-- La versión de 0001 (solo p_pedido) se reemplaza por esta, que se llama igual con un solo dato.
drop function if exists marcar_entregado(uuid);

create or replace function marcar_entregado(p_pedido uuid, p_origen text default 'panel', p_detalle jsonb default '{}')
returns boolean
language plpgsql set search_path = public as $$
declare
  v_estado estado_pedido;
begin
  perform _exigir_admin();
  if p_origen not in ('panel', 'uber', 'andreani', 'correo_argentino') then
    raise exception 'Origen de entrega desconocido: %', p_origen;
  end if;
  select estado into v_estado from pedidos where id = p_pedido for update;
  if v_estado = 'entregado' then return false; end if;
  if v_estado is distinct from 'despachado' then raise exception 'El pedido tiene que estar despachado'; end if;
  update pedidos set estado = 'entregado' where id = p_pedido;
  update envios set entregado_at = now() where pedido_id = p_pedido;
  -- Desde el panel alcanza con el cambio de estado del historial; desde una empresa de envío queda quién lo confirmó.
  if p_origen <> 'panel' then
    insert into eventos (pedido_id, tipo, detalle)
    values (p_pedido, 'entrega', coalesce(p_detalle, '{}'::jsonb) || jsonb_build_object('origen', p_origen));
  end if;
  return true;
end $$;

revoke execute on function marcar_listo(uuid), marcar_entregado(uuid, text, jsonb) from public, anon;
grant execute on function marcar_listo(uuid), marcar_entregado(uuid, text, jsonb) to authenticated, service_role;
