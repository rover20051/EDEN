import "server-only";
import { SITIO } from "@/lib/seo";
import { supabaseServidor } from "@/lib/supabase/servidor";

// Le cuenta cada venta a Meta desde el servidor (API de conversiones) cuando el pago se confirma, como hace
// medicion-servidor.ts con Google. El píxel del navegador no manda compras: no corre en el checkout ni en el pedido.
// Necesita en Vercel (Production) META_PIXEL_ID (solo números) y META_CAPI_TOKEN (Administrador de eventos → conjunto de
// datos → Configuración → API de conversiones → Generar token de acceso). Sin las dos no hace nada.
// Solo van el monto, el identificador que el píxel dejó en ese navegador y el tipo de navegador: ni nombre, ni mail, ni
// teléfono, ni qué compró. Sin ese identificador (bloqueador, cookies apagadas en /privacidad, pedido cargado a mano) no se manda.
// Una sola vez por pedido: deja el evento «meta_compra» en el historial del pedido.

const PIXEL = /^\d{6,20}$/;

/** Identificador del píxel de Meta si está bien cargado en Vercel; si no, "". */
export function pixelMeta(): string {
  const id = (process.env.META_PIXEL_ID ?? "").trim();
  return PIXEL.test(id) ? id : "";
}

type Pedido = { numero: number; tipo: string | null; total: number; medicion: { fbp?: string; fbc?: string; navegador?: string } | null };

/** La compra como la pide Meta, o null si no corresponde contarla. */
export function compraParaMeta(p: Pedido, ahora = Date.now()) {
  const { fbp, fbc, navegador } = p.medicion ?? {};
  if (p.tipo === "salida" || p.total <= 0 || !fbp || !navegador) return null;
  return {
    event_name: "Purchase",
    event_time: Math.floor(ahora / 1000), // cuando se confirma el pago: Meta rechaza lo de más de 7 días
    event_id: `compra-${p.numero}`,
    action_source: "website",
    event_source_url: `${SITIO}/checkout`, // nunca el link privado del pedido
    user_data: { client_user_agent: navegador, fbp, ...(fbc ? { fbc } : {}) },
    custom_data: { currency: "ARS", value: p.total },
  };
}

export async function medirCompraMeta(pedidoId: string): Promise<void> {
  const pixel = pixelMeta();
  const token = (process.env.META_CAPI_TOKEN ?? "").trim();
  if (!pixel || !token) return;
  const sb = supabaseServidor();
  try {
    const { data: ya } = await sb.from("eventos").select("id").eq("pedido_id", pedidoId).eq("tipo", "meta_compra").limit(1);
    if (ya?.length) return;

    const { data, error } = await sb.from("pedidos").select("numero, tipo, total, medicion").eq("id", pedidoId).maybeSingle();
    if (error) console.error("[medicion] no se pudo leer el pedido", pedidoId, error.message);
    const evento = data && compraParaMeta(data as Pedido);
    if (!evento) return;

    const r = await fetch(`https://graph.facebook.com/v27.0/${pixel}/events`, {
      method: "POST",
      // El token va en el cuerpo y no en la dirección, así no queda escrito en ningún registro.
      body: new URLSearchParams({ data: JSON.stringify([evento]), access_token: token }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) {
      const cuerpo = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
      console.error("[medicion] Meta respondió", r.status, cuerpo?.error?.message ?? "");
      return;
    }
    await sb.from("eventos").insert({ pedido_id: pedidoId, tipo: "meta_compra", detalle: { valor: evento.custom_data.value }, actor: "sistema" });
  } catch (e) {
    console.error("[medicion] medirCompraMeta", e);
  }
}
