"use client";

import { useEffect, useRef } from "react";

type Datos = { valor?: number; pedido?: number | string; items?: { id: string; nombre?: string; precio?: number; cantidad?: number }[] };
type Medidor = (evento: string, datos?: Datos) => void;

/** Manda un evento a Google Analytics y Meta (vía /medicion.js). Si todavía no cargó, queda en cola. */
export function medir(evento: string, datos?: Datos) {
  const w = window as unknown as { edenMedir?: Medidor; _edenM?: unknown[] };
  try {
    if (w.edenMedir) w.edenMedir(evento, datos);
    else (w._edenM = w._edenM || []).push([evento, datos]);
  } catch {}
}

/**
 * Mide un evento una sola vez por montaje, cuando `listo` es verdadero.
 * Con `unaVez`, además no se repite en este navegador (por ejemplo, la compra al volver a abrir el link del pedido).
 */
export function Medir({ evento, datos, listo = true, unaVez }: { evento: string; datos?: Datos; listo?: boolean; unaVez?: string }) {
  const hecho = useRef(false);
  useEffect(() => {
    if (!listo || hecho.current) return;
    hecho.current = true;
    if (unaVez) {
      const clave = `eden-medido-${unaVez}`;
      try {
        if (localStorage.getItem(clave)) return;
        localStorage.setItem(clave, "1");
      } catch {}
    }
    medir(evento, datos);
  }, [listo, evento, datos, unaVez]);
  return null;
}
