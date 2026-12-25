"use client";

import { useState } from "react";
import { Accion } from "@/components/accion";
import { nombreMes } from "@/lib/carta-formato";
import { desprogramarCarta, mandarAhora, programarCarta } from "./acciones";

const etiqueta = "mb-0.5 block font-label-sm text-[10px] uppercase tracking-wider text-outline";
const campo = "w-full rounded-2xl bg-surface-container-low px-3 py-2 font-body-sm text-[14px] text-primary shadow-sm outline-none focus:ring-2 focus:ring-secondary/40";
/** "2026-12-26" → "26/12/2026" */
const diaCorto = (d: string) => d.split("-").map(Number).reverse().join("/");

/** Cuándo sale la carta: un día y una hora de Buenos Aires, o en el momento. */
export function Programar({ id, programada, dia: diaInicial, hora: horaInicial, hoy, personas }: { id: string; programada: boolean; dia: string; hora: string; hoy: string; personas: number }) {
  const [dia, setDia] = useState(diaInicial);
  const [hora, setHora] = useState(horaInicial);
  const a = `${personas} ${personas === 1 ? "persona" : "personas"}`;
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-surface-container-lowest p-3 shadow-sm">
      <div className="grid grid-cols-2 gap-3">
        <label className="min-w-0">
          <span className={etiqueta}>Día</span>
          <input type="date" value={dia} min={hoy} onChange={(e) => setDia(e.target.value)} className={campo} />
        </label>
        <label className="min-w-0">
          <span className={etiqueta}>Hora de Buenos Aires</span>
          <input type="time" value={hora} step={300} onChange={(e) => setHora(e.target.value)} className={campo} />
        </label>
      </div>
      <p className="font-caption-italic text-[12px] italic text-outline">
        Puede tardar hasta 5 minutos en salir.{dia && ` En la carta se va a leer «${nombreMes(dia)}».`} Aparece en la web cuando sale; si la programás para los días 1 a 4, recién el 5. «Mandar ahora» la sube en el momento.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Accion
          accion={() => programarCarta(id, dia, hora)}
          confirmar={dia && hora ? `¿Programar esta carta? Sale por mail a ${a} el ${diaCorto(dia)} a las ${hora}. Hasta ese momento la podés cambiar o desprogramar.` : undefined}
        >
          <span className="ms text-[15px]">schedule_send</span>
          <span>{programada ? "Cambiar horario" : "Programar"}</span>
        </Accion>
        <Accion accion={() => mandarAhora(id)} variante="secundaria" confirmar={`¿Mandar esta carta ahora? Le llega por mail a ${a} y aparece en la web en unos minutos. Va la última versión que guardaste. No se puede deshacer.`}>
          <span className="ms text-[15px]">send</span>
          <span>Mandar ahora</span>
        </Accion>
        {programada && (
          <Accion accion={() => desprogramarCarta(id)} variante="secundaria">
            <span className="ms text-[15px]">edit_calendar</span>
            <span>Desprogramar</span>
          </Accion>
        )}
      </div>
    </div>
  );
}
