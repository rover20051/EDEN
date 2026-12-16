import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { notificarEntrega } from "@/lib/mensajes";
import { supabaseServidor } from "@/lib/supabase/servidor";

// Entrega de un pedido: la única puerta para marcarlo entregado y avisarle al cliente.
//
// Hoy la usa el botón «Entregado» del panel. Cuando haya acceso a las APIs de las empresas de envío, se conecta así:
//   · Andreani o Correo Argentino: un aviso (webhook) en src/app/api/envios/<empresa>/route.ts, o un cron que consulte
//     el seguimiento de los pedidos despachados, busca el pedido por envios.seguimiento y, cuando la empresa dice
//     «entregado», llama registrarEntrega(pedidoId, "andreani", { estado, fecha }) (o "correo_argentino").
//   · Uber: el aviso del viaje terminado (entregado) hace lo mismo con "uber".
// Es idempotente: si el aviso llega dos veces, la segunda vez no cambia nada ni manda otro mail.

export type OrigenEntrega = "panel" | "uber" | "andreani" | "correo_argentino";

export type ResultadoEntrega = { ok: true; cambio: boolean } | { ok: false; error: string };

/**
 * Marca el pedido como entregado (tiene que estar despachado) y manda el mail «Llegó tu pedido».
 * - `cliente`: el de la persona logueada en el panel, así el historial dice quién lo marcó. Sin él (avisos de las
 *   empresas de envío, crons) corre con la clave secreta del servidor y el historial dice «Sistema».
 * - `detalle`: lo que mande la empresa (estado, fecha, id del viaje). Queda en el historial del pedido.
 * - `cambio: false`: ya estaba entregado; no se hizo nada.
 */
export async function registrarEntrega(
  pedidoId: string,
  origen: OrigenEntrega,
  opciones: { cliente?: SupabaseClient; detalle?: Record<string, unknown> } = {},
): Promise<ResultadoEntrega> {
  const sb = opciones.cliente ?? supabaseServidor();
  let { data, error } = await sb.rpc("marcar_entregado", { p_pedido: pedidoId, p_origen: origen, p_detalle: opciones.detalle ?? {} });
  // Base sin la migración 0021: la función de antes solo recibe el pedido (y no anota de dónde vino la entrega).
  if (error?.code === "PGRST202" && origen === "panel") ({ data, error } = await sb.rpc("marcar_entregado", { p_pedido: pedidoId }));
  if (error) return { ok: false, error: error.message };

  // La función de antes no devuelve nada (null); la nueva devuelve false si ya estaba entregado.
  const cambio = data !== false;
  if (cambio) {
    // Después de responder, así el botón no espera al mail. Fuera de un pedido web (un script), se manda en el momento.
    try {
      after(() => notificarEntrega(pedidoId));
    } catch {
      await notificarEntrega(pedidoId);
    }
  }
  return { ok: true, cambio };
}
