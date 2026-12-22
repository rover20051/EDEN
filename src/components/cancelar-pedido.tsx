"use client";

import { useState } from "react";
import { cancelarPedido } from "@/app/admin/actions";
import { Accion } from "@/components/accion";
import { claseBoton } from "@/components/estilos";
import type { Estado } from "@/lib/textos";

/**
 * Botón «Cancelar pedido», en cualquier etapa. Solo cambia el estado: no devuelve plata ni le manda nada al cliente.
 * Si el pedido ya salió (despachado o entregado), primero hay que elegir si las piezas vuelven al stock o se perdieron.
 */
export function CancelarPedido({
  id,
  numero,
  estado,
  salida,
  cobrado,
  className = "",
}: {
  id: string;
  numero: number;
  estado: Estado;
  salida: boolean;
  /** Tiene un pago aprobado. */
  cobrado: boolean;
  className?: string;
}) {
  const salio = estado === "despachado" || estado === "entregado";
  const [vuelve, setVuelve] = useState<boolean | null>(salio ? null : true);
  if (estado === "cancelado") return null;

  const stock = !salio
    ? "Las piezas vuelven al stock."
    : vuelve
      ? "Las piezas vuelven al stock."
      : "Las piezas se dan por perdidas en su tanda: el stock no sube.";
  const plata = cobrado
    ? " Ya está cobrado: cancelarlo no devuelve la plata. La devolución la hacés vos desde Mercado Pago, Nave o por transferencia."
    : "";
  const mensaje = salida
    ? `¿Cancelar la salida #${numero}? ${stock} Su costo deja de contarse como regalado.`
    : `¿Cancelar el pedido #${numero}? ${stock}${plata} Al cliente no le llega ningún mail.`;

  const opcion = (valor: boolean, texto: string) => (
    <label className="flex cursor-pointer items-center gap-2 font-body-sm text-body-sm text-on-surface-variant">
      <input type="radio" name={`vuelve-${id}`} checked={vuelve === valor} onChange={() => setVuelve(valor)} className="accent-primary" />
      {texto}
    </label>
  );

  return (
    <div className="flex flex-col gap-1.5">
      {salio && (
        <fieldset className="flex flex-col gap-1 rounded-xl bg-surface-container px-3 py-2">
          <legend className="sr-only">¿Las piezas vuelven?</legend>
          <span className="font-label-sm text-label-sm uppercase tracking-wider text-outline">Si lo cancelás, las piezas…</span>
          {opcion(true, "Vuelven al stock (las tenemos de vuelta)")}
          {opcion(false, "No vuelven (se perdieron o se las quedó)")}
        </fieldset>
      )}
      {vuelve === null ? (
        <button type="button" disabled className={`${claseBoton("peligro")} ${className}`}>
          <span className="ms text-[15px]">cancel</span>
          <span>{salida ? "Cancelar salida" : "Cancelar pedido"}</span>
        </button>
      ) : (
        <Accion accion={cancelarPedido.bind(null, id, vuelve)} variante="peligro" className={className} confirmar={mensaje}>
          <span className="ms text-[15px]">cancel</span>
          <span>{salida ? "Cancelar salida" : "Cancelar pedido"}</span>
        </Accion>
      )}
    </div>
  );
}
