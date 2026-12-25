"use client";

import { useState, useTransition } from "react";
import { editarCostoEnvio } from "@/app/admin/actions";
import { claseBoton } from "@/components/estilos";
import { useToast } from "@/components/toasts";
import { ars } from "@/lib/format";

/**
 * Costo real del envío de un pedido que ya salió, con el botón para corregirlo.
 * Es lo que paga Edén (no lo ve el cliente): no cambia el total del pedido ni lo cobrado.
 */
export function CostoEnvio({ pedidoId, costo }: { pedidoId: string; costo: number }) {
  const [abierto, setAbierto] = useState(false);
  const toast = useToast();
  const [pendiente, iniciar] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const guardar = (datos: FormData) => {
    setError(null);
    iniciar(async () => {
      const r = await editarCostoEnvio(pedidoId, costo, datos);
      if (r.ok) {
        toast.ok(r.mensaje);
        setAbierto(false);
      } else {
        setError(r.error);
        toast.error(r.error);
      }
    });
  };

  const cerrar = () => {
    setError(null);
    setAbierto(false);
  };

  if (!abierto) {
    return (
      <>
        <div className="flex justify-between">
          <span className="text-outline">Costo real del envío:</span>
          <span className="font-code-num text-code-num font-bold text-primary">{ars(costo)}</span>
        </div>
        <button type="button" onClick={() => setAbierto(true)} className={`${claseBoton("secundaria")} w-full py-2`}>
          <span className="ms text-[15px]">edit</span>
          <span>Editar costo de envío</span>
        </button>
      </>
    );
  }

  return (
    <form
      // onSubmit en vez de action: así un error no borra lo que ya escribiste.
      onSubmit={(e) => {
        e.preventDefault();
        guardar(new FormData(e.currentTarget));
      }}
      className="flex flex-col gap-2 rounded-2xl bg-surface-container p-2.5"
    >
      <label className="flex flex-col gap-0.5">
        <span className="font-label-sm text-label-sm uppercase text-outline">Costo real del envío (no lo ve el cliente)</span>
        <input
          name="costo"
          inputMode="numeric"
          autoFocus
          required
          onFocus={(e) => e.currentTarget.select()}
          defaultValue={`$${costo.toLocaleString("es-AR")}`}
          className="w-full rounded-full bg-surface-container-lowest px-3 py-1.5 font-code-num text-code-num text-on-surface focus:outline-none focus:ring-1 focus:ring-secondary"
        />
      </label>
      <div className="flex gap-2">
        <button type="submit" disabled={pendiente} className={`${claseBoton("primaria")} flex-1 py-2`}>
          {pendiente ? "Guardando…" : "Guardar"}
        </button>
        <button type="button" disabled={pendiente} onClick={cerrar} className={`${claseBoton("secundaria")} flex-1 py-2`}>
          Volver
        </button>
      </div>
      {error && <p className="text-sm italic text-error">{error}</p>}
    </form>
  );
}
