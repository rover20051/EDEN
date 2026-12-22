-- Cancelar un pedido en cualquier etapa (pedido de Fede, 21/12/2026): pendiente de pago, pagado, en preparación,
-- despachado o entregado. Antes solo se podía hasta «en preparación».
--
-- Qué hace:
--   · El pedido pasa a «cancelado» (el historial anota el cambio de estado, como siempre).
--   · Stock: v_stock ya no cuenta un pedido cancelado, así que sus piezas vuelven solas al stock.
--     Si ya había salido (despachado o entregado) y la pieza no vuelve, con p_vuelve_al_stock = false queda como
--     merma en su tanda: el stock no sube y la tanda la da por perdida.
--   · Pagos: un pago aprobado queda «reembolsado» (como antes) y uno sin aprobar, «rechazado». No devuelve plata:
--     la devolución se hace a mano desde Mercado Pago, Nave o por transferencia.
--   · No manda mails. El mail de «reserva vencida» sale solo cuando cancela el sistema, no cuando cancela una persona.
--   · Un despachado cancelado no puede pasar a «entregado» después (marcar_entregado exige «despachado»), así que un
--     aviso tardío de la empresa de envío no lo reabre ni manda «Tu pedido llegó».
--
-- Reemplaza a cancelar_pedido(uuid). La llamada vieja con solo p_pedido sigue funcionando (p_vuelve_al_stock vale true),
-- así que se puede correr antes de publicar la rama sin romper el panel que está en vivo.

drop function if exists cancelar_pedido(uuid);

create function cancelar_pedido(p_pedido uuid, p_vuelve_al_stock boolean default true) returns void
language plpgsql set search_path = public as $$
declare
  v_ped pedidos%rowtype;
begin
  perform _exigir_admin();
  select * into v_ped from pedidos where id = p_pedido for update;
  if not found then raise exception 'Pedido inexistente'; end if;
  if v_ped.estado = 'cancelado' then raise exception 'Este pedido ya está cancelado'; end if;

  -- Solo una pieza que ya salió puede darse por perdida; antes de despachar sigue en el taller.
  if not coalesce(p_vuelve_al_stock, true) and v_ped.estado in ('despachado', 'entregado') then
    begin
      update lotes l set merma = l.merma + x.cantidad
      from (select a.lote_id, sum(a.cantidad)::int as cantidad
            from asignaciones a join pedido_items i on i.id = a.pedido_item_id
            where i.pedido_id = p_pedido group by a.lote_id) x
      where l.id = x.lote_id;
    exception when check_violation then
      raise exception 'No se puede dar la pieza por perdida: la tanda se quedaría sin unidades. Cancelalo con las piezas de vuelta al stock y corregí la tanda.';
    end;
  end if;

  update pedidos set estado = 'cancelado' where id = p_pedido;
  update pagos set estado = case when estado = 'aprobado' then 'reembolsado'::estado_pago else 'rechazado'::estado_pago end
  where pedido_id = p_pedido and estado in ('pendiente', 'comprobante_recibido', 'aprobado');

  -- El cambio de estado ya queda en el historial. Si ya había salido, se anota además qué pasó con las piezas.
  if v_ped.estado in ('despachado', 'entregado') then
    insert into eventos (pedido_id, tipo, detalle)
    values (p_pedido, 'cancelacion', jsonb_build_object('desde', v_ped.estado, 'vuelve_al_stock', coalesce(p_vuelve_al_stock, true)));
  end if;
end $$;

revoke execute on function cancelar_pedido(uuid, boolean) from public, anon;
grant execute on function cancelar_pedido(uuid, boolean) to authenticated, service_role;
