import "server-only";
import { numeroPedido } from "@/lib/format";
import { supabaseServidor } from "@/lib/supabase/servidor";

// Manda la compra a Google Analytics 4 desde el servidor (Measurement Protocol) cuando el pago se confirma:
// transferencias marcadas en el back office, Mercado Pago y Nave. Así Analytics ve todas las ventas, no solo las de
// quien vuelve a abrir el link de su pedido ya pagado.
// Necesita en Vercel GA_MEDICION_ID (ya está) y GA_API_SECRET (Analytics → Administrar → Flujos de datos → Edén web →
// Secretos de API del Measurement Protocol → Crear). Sin GA_API_SECRET no hace nada.
// Una sola vez por pedido: deja el evento «ga4_compra» en el historial del pedido.

const GA = /^G-[A-Z0-9]{4,16}$/;

export function compraPorServidor(): boolean {
  const id = (process.env.GA_MEDICION_ID ?? "").trim().toUpperCase();
  return GA.test(id) && Boolean((process.env.GA_API_SECRET ?? "").trim());
}

type Medicion = { ga_cliente?: string; ga_sesion?: string; fuente?: string; medio?: string; campana?: string };

type FilaCompra = {
  id: string;
  numero: number;
  tipo: string | null;
  total: number;
  envio_cobrado: number;
  descuento: number;
  descuento_set: number;
  descuento_cupon: number | null;
  cupon: string | null;
  medicion: Medicion | null;
  items: { cantidad: number; precio_unitario: number; producto: { slug: string; nombre: string; tipo: string; diseno: string } | null; pack: { slug: string; nombre: string } | null }[];
};

export async function medirCompraServidor(pedidoId: string): Promise<void> {
  if (!compraPorServidor()) return;
  const medicionId = process.env.GA_MEDICION_ID!.trim().toUpperCase();
  const secreto = process.env.GA_API_SECRET!.trim();
  const sb = supabaseServidor();
  try {
    const { data: ya } = await sb.from("eventos").select("id").eq("pedido_id", pedidoId).eq("tipo", "ga4_compra").limit(1);
    if (ya?.length) return;

    const { data, error } = await sb
      .from("pedidos")
      .select(
        "id, numero, tipo, total, envio_cobrado, descuento, descuento_set, descuento_cupon, cupon, medicion, items:pedido_items(cantidad, precio_unitario, producto:productos(slug, nombre, tipo, diseno), pack:packs(slug, nombre))",
      )
      .eq("id", pedidoId)
      .maybeSingle();
    if (error || !data) {
      // Sin la migración 0024 la columna medicion no existe: se avisa y no se mide.
      if (error) console.error("[medicion] no se pudo leer el pedido", pedidoId, error.message);
      return;
    }
    const p = data as unknown as FilaCompra;
    if (p.tipo === "salida" || p.total <= 0) return;

    const m = p.medicion ?? {};
    // Sin el id del navegador (pedido por WhatsApp o cargado a mano) la compra igual se cuenta, sin origen.
    const cliente = m.ga_cliente && /^\d+\.\d+$/.test(m.ga_cliente) ? m.ga_cliente : `${Date.now()}.${p.numero}`;
    const items = p.items.map((i) => ({
      item_id: i.producto?.slug ?? (i.pack ? `pack-${i.pack.slug}` : "producto"),
      item_name: i.producto?.nombre ?? i.pack?.nombre ?? "Producto",
      item_category: i.producto?.tipo ?? (i.pack ? "set" : undefined),
      item_variant: i.producto?.diseno,
      price: i.precio_unitario,
      quantity: i.cantidad,
    }));
    const params: Record<string, unknown> = {
      currency: "ARS",
      value: p.total,
      transaction_id: numeroPedido(p.numero),
      shipping: p.envio_cobrado,
      items,
      engagement_time_msec: 1,
    };
    if (p.cupon) params.coupon = p.cupon;
    if (m.ga_sesion && /^\d+$/.test(m.ga_sesion)) params.session_id = m.ga_sesion;
    if (m.fuente) params.campaign_source = m.fuente;
    if (m.medio) params.campaign_medium = m.medio;
    if (m.campana) params.campaign_name = m.campana;

    const url = `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(medicionId)}&api_secret=${encodeURIComponent(secreto)}`;
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: cliente, events: [{ name: "purchase", params }] }),
    });
    if (!r.ok) {
      console.error("[medicion] Analytics respondió", r.status);
      return;
    }
    await sb.from("eventos").insert({ pedido_id: p.id, tipo: "ga4_compra", detalle: { valor: p.total, con_origen: Boolean(m.ga_cliente) }, actor: "sistema" });
  } catch (e) {
    console.error("[medicion] medirCompraServidor", e);
  }
}
