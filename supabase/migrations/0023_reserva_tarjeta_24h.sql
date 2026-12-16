-- La reserva de un pedido que se paga con tarjeta o Mercado Pago pasa de 2 a 24 horas (pedido de Federico, 16/12/2026).
-- En producción el valor ya se cambió a mano en ajustes el 16/12; esto deja igual el valor por defecto y las bases nuevas.
alter table ajustes alter column horas_vencimiento_nave set default 24;
update ajustes set horas_vencimiento_nave = 24 where id = 1 and horas_vencimiento_nave < 24;
