"use client";

import { startTransition, useActionState } from "react";
import { Mensaje } from "@/components/accion";
import { guardarPaso } from "../acciones";

const etiqueta = "mb-0.5 block font-label-sm text-[10px] uppercase tracking-wider text-outline";
const campo = "w-full rounded-2xl bg-surface-container-lowest px-3 py-2 font-body-sm text-[14px] text-primary shadow-sm outline-none placeholder:italic placeholder:text-outline/70 focus:ring-2 focus:ring-secondary/40";

type Paso = { paso: number; asunto: string; titulo: string; cuerpo: string; carta_web: number | null; dias: number };

export function FormPaso({ paso, cartasWeb }: { paso: Paso; cartasWeb: number }) {
  const [estado, enviar, pendiente] = useActionState(guardarPaso, null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const datos = new FormData(e.currentTarget);
        startTransition(() => enviar(datos));
      }}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="paso" value={paso.paso} />
      <div className="grid grid-cols-2 gap-3">
        <label>
          <span className={etiqueta}>{paso.paso === 0 ? "Días después de suscribirse" : "Días después del paso anterior"}</span>
          <input name="dias" type="number" inputMode="numeric" min={0} max={365} required defaultValue={paso.dias} className={campo} />
        </label>
        <label>
          <span className={etiqueta}>Botón «Abrir tu carta»</span>
          <select name="carta_web" defaultValue={paso.carta_web ?? ""} className={campo}>
            <option value="">Sin botón</option>
            {Array.from({ length: cartasWeb }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                Carta {n} de la web
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        <span className={etiqueta}>Asunto (lo que se ve en la bandeja)</span>
        <input name="asunto" required maxLength={120} defaultValue={paso.asunto} className={campo} />
      </label>
      <label>
        <span className={etiqueta}>Título (a mano, arriba del sobre)</span>
        <input name="titulo" required maxLength={120} defaultValue={paso.titulo} className={campo} />
      </label>
      <label>
        <span className={etiqueta}>Texto (dejá una línea en blanco entre párrafos)</span>
        <textarea name="cuerpo" required rows={10} maxLength={20000} defaultValue={paso.cuerpo} className={`${campo} resize-y leading-relaxed`} />
      </label>
      <button disabled={pendiente} className="rounded-full bg-primary py-2.5 font-label-sm text-[11px] font-bold uppercase tracking-widest text-on-primary shadow-sm transition-all hover:bg-primary-container disabled:opacity-50">
        {pendiente ? "Guardando…" : "Guardar y ver cómo queda"}
      </button>
      <Mensaje estado={estado} />
    </form>
  );
}
