"use server";

import { normalizarWhatsApp } from "@/lib/telefono";
import { headers } from "next/headers";
import { after } from "next/server";
import { z } from "zod";
import { cartaAlSuscribirse } from "@/lib/carta-del-mes";
import { anotarSuscriptor, sincronizarContacto } from "@/lib/cartas";
import { ars } from "@/lib/format";
import { notificarPedidoNuevo } from "@/lib/mensajes";
import { efectivoAparte, modoPago, pasarelaElegida } from "@/lib/pagos";
import { esProvincia } from "@/lib/provincias";
import { supabaseServidor } from "@/lib/supabase/servidor";
import { estadoVenta } from "@/lib/venta";
import { esVistaPrevia } from "@/lib/vista-previa";
import { MAXIMO_POR_PERSONA, PREFIJO_PACK, superaMaximo } from "@/lib/pack";
import { OBLIGATORIOS } from "./checkout/validar";

const ORIGENES = ["anuncio", "instagram", "tiktok", "recomendacion", "iglesia", "google", "otro"] as const;

const codigoCupon = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{3,30}$/, "Ese cupón no existe o ya venció");

const checkoutSchema = z.object({
  nombre: z.string().trim().refine((v) => !OBLIGATORIOS.nombre(v), OBLIGATORIOS.nombre("")!),
  email: z.email("Revisá el mail").max(200).transform((e) => e.toLowerCase()),
  // Llega ya con el código de país; se guarda siempre en formato internacional (+549…) para que los WhatsApp lleguen.
  whatsapp: z
    .string()
    .trim()
    .max(40)
    .refine((v) => !OBLIGATORIOS.whatsapp(v), OBLIGATORIOS.whatsapp("")!)
    .transform((v) => normalizarWhatsApp(v)!),
  direccion: z.string().trim().min(5, "Falta la dirección").max(200),
  ciudad: z.string().trim().min(2, "Falta la ciudad").max(100),
  provincia: z.string().refine(esProvincia, "Elegí tu provincia"),
  codigo_postal: z.string().trim().max(10).refine((v) => !OBLIGATORIOS.codigo_postal(v), OBLIGATORIOS.codigo_postal("")!),
  nota: z.string().trim().max(500).optional(),
  origen: z.enum(ORIGENES).optional(),
  medio_pago: z.enum(["transferencia", "tarjeta", "efectivo"]),
  cupon: codigoCupon.optional(),
  regalo: z
    .object({ para: z.string().trim().max(80).optional(), mensaje: z.string().trim().max(300, "El mensaje puede tener hasta 300 letras").optional() })
    .optional(),
  items: z
    .array(z.object({ slug: z.string().min(1).max(80), cantidad: z.number().int().min(1).max(10) }))
    .min(1, "Tu carrito está vacío")
    .max(20),
  novedades: z.boolean().optional(), // casilla «Quiero recibir las cartas y novedades»
  web: z.string().max(0).optional(), // trampa para bots: tiene que llegar vacío
  // De dónde vino la visita y el id de Google Analytics del navegador (ver medicionDelNavegador en checkout.tsx).
  // Si algo no cumple, se descarta la medición y el pedido sigue igual.
  medicion: z
    .object({
      ga_cliente: z.string().regex(/^\d{1,20}\.\d{1,20}$/).optional(),
      ga_sesion: z.string().regex(/^\d{1,20}$/).optional(),
      fuente: z.string().trim().max(80).optional(),
      medio: z.string().trim().max(80).optional(),
      campana: z.string().trim().max(120).optional(),
      gclid: z.string().trim().max(200).optional(),
      fbclid: z.string().trim().max(300).optional(),
      sitio: z.string().trim().max(120).optional(),
      entrada: z.string().trim().max(200).optional(),
      fecha: z.string().trim().max(40).optional(),
      // Lo que dejó el píxel de Meta (cookies _fbp y _fbc). Si viene raro, se descarta solo eso.
      fbp: z.string().regex(/^fb\.\d{1,2}\.\d{10,16}\.[\w.-]{1,60}$/).optional().catch(undefined),
      fbc: z.string().regex(/^fb\.\d{1,2}\.\d{10,16}\.[\w.-]{1,500}$/).optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
});
export type DatosCheckout = z.input<typeof checkoutSchema>;
export type ResultadoCheckout =
  | { ok: true; token: string; numero: number; total: number; pagarConTarjeta: boolean; soloEfectivo: boolean }
  | { ok: false; error: string };

/** Traduce los errores de la base a algo que el cliente entienda. */
function errorPedido(mensaje: string) {
  const sinStock = mensaje.match(/No hay stock de (.+)/);
  if (sinStock) return `Se acaba de agotar ${sinStock[1]}. Sacalo del carrito para seguir.`;
  // "El cupón X ya se usó todas las veces", "El cupón X es para compras desde $15000", "El cupón X no es válido"
  if (mensaje.startsWith("El cupón")) return mensaje.replace(/\$(\d+)/, (_, n) => ars(Number(n))) + ".";
  if (/Pack inexistente|Producto inexistente/.test(mensaje)) return "Algo del carrito ya no está disponible. Volvé al carrito y revisalo.";
  return "No pudimos registrar el pedido. Probá de nuevo.";
}

export async function confirmarPedido(datos: DatosCheckout): Promise<ResultadoCheckout> {
  const parsed = checkoutSchema.safeParse(datos);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Revisá los datos" };
  const d = parsed.data;
  const venta = await estadoVenta();
  if (venta === "cerrada") return { ok: false, error: "Todavía no abrimos las ventas. ¡Muy pronto!" };
  if (esVistaPrevia()) return { ok: false, error: "Esta es una vista previa: acá no se toman pedidos." };
  const modo = await modoPago();
  if (d.medio_pago === "tarjeta" && !modo) {
    return { ok: false, error: "El pago con tarjeta se habilita muy pronto. Por ahora podés pagar por transferencia." };
  }
  // Efectivo aparte: solo cuando la tarjeta se cobra con Nave (con Mercado Pago, el efectivo viene dentro de "tarjeta").
  if (d.medio_pago === "efectivo" && !(await efectivoAparte())) {
    return { ok: false, error: "El pago en efectivo no está disponible en este momento. Podés pagar por transferencia." };
  }
  // En la base, el pedido queda con la pasarela que lo cobra (también en el modo prueba, que simula la elegida).
  const medioBase = d.medio_pago === "transferencia" ? "transferencia" : d.medio_pago === "efectivo" ? "mercadopago" : (await pasarelaElegida()) === "nave" ? "nave" : "mercadopago";

  const sb = supabaseServidor();

  // Freno para abusos: como mucho 3 pedidos sin pagar por mail.
  const { data: cliente } = await sb.from("clientes").select("id").eq("email", d.email).maybeSingle();
  if (cliente) {
    const { count } = await sb
      .from("pedidos")
      .select("id", { count: "exact", head: true })
      .eq("cliente_id", cliente.id)
      .eq("estado", "pendiente_pago");
    if ((count ?? 0) >= 3) return { ok: false, error: "Ya tenés pedidos esperando el pago. Escribinos y lo resolvemos juntos." };
  }

  // El carrito trae slugs; la base quiere ids. Los packs llegan como "pack:<slug>".
  const esPack = (slug: string) => slug.startsWith(PREFIJO_PACK);
  const slugsPack = d.items.filter((i) => esPack(i.slug)).map((i) => i.slug.slice(PREFIJO_PACK.length));
  const slugsProducto = d.items.filter((i) => !esPack(i.slug)).map((i) => i.slug);
  const [{ data: productos }, { data: packs }] = await Promise.all([
    slugsProducto.length ? sb.from("productos").select("id, slug").in("slug", slugsProducto) : Promise.resolve({ data: [] }),
    slugsPack.length ? sb.from("packs").select("id, slug, pack_items(producto_id, cantidad)").in("slug", slugsPack) : Promise.resolve({ data: [] }),
  ]);
  const idProducto = new Map((productos ?? []).map((p) => [p.slug as string, p.id as string]));
  const idPack = new Map((packs ?? []).map((p) => [p.slug as string, p.id as string]));
  const items: ({ producto_id: string; cantidad: number } | { pack_id: string; cantidad: number })[] = [];
  for (const i of d.items) {
    if (esPack(i.slug)) {
      const id = idPack.get(i.slug.slice(PREFIJO_PACK.length));
      if (!id) return { ok: false, error: "Un pack del carrito ya no está disponible." };
      items.push({ pack_id: id, cantidad: i.cantidad });
    } else {
      const id = idProducto.get(i.slug);
      if (!id) return { ok: false, error: "Un producto del carrito ya no está disponible." };
      items.push({ producto_id: id, cantidad: i.cantidad });
    }
  }

  const contenido = new Map((packs ?? []).map((k) => [k.id as string, (k as { pack_items?: { producto_id: string; cantidad: number }[] }).pack_items ?? []]));
  if (superaMaximo(items, contenido)) return { ok: false, error: `Se pueden pedir hasta ${MAXIMO_POR_PERSONA} unidades de un mismo producto por compra.` };

  // El envío no se manda: la base lo calcula por provincia. Precios, descuentos y total también.
  const { data, error } = await sb.rpc("crear_pedido_web", {
    p: {
      cliente: { nombre: d.nombre, email: d.email, whatsapp: d.whatsapp, provincia: d.provincia, origen: d.origen ?? "" },
      medio_pago: medioBase,
      items,
      cupon: d.cupon,
      direccion_envio: [d.direccion, d.ciudad, d.provincia, d.codigo_postal && `CP ${d.codigo_postal}`].filter(Boolean).join(", "),
      nota: d.nota,
      es_regalo: Boolean(d.regalo),
      regalo_para: d.regalo?.para,
      regalo_mensaje: d.regalo?.mensaje,
    },
  });
  if (error) {
    if (!/^(No hay stock|El cupón)/.test(error.message)) console.error("crear_pedido_web", error.message);
    return { ok: false, error: errorPedido(error.message) };
  }
  const pedido = data as { id: string; token: string; numero: number; total: number };
  after(() => notificarPedidoNuevo(pedido.id));
  // Origen de la visita para medir qué trae ventas (migración 0024). Si la columna todavía no existe, solo se avisa en el log.
  if (d.medicion && Object.keys(d.medicion).length)
    after(async () => {
      // Meta pide también el tipo de navegador para contar la venta (medicion-meta.ts). Sin su píxel, o con el link de
      // prueba, no se guarda: así una compra de prueba no se manda aunque después se confirme desde el back office.
      const navegador = d.medicion?.fbp && venta !== "prueba" ? ((await headers()).get("user-agent") ?? "").slice(0, 400) : "";
      const { error: e } = await sb.from("pedidos").update({ medicion: { ...d.medicion, ...(navegador ? { navegador } : {}) } }).eq("id", pedido.id);
      if (e) console.error("[medicion] no se guardó el origen del pedido", e.message);
    });
  // Se suscribió al comprar: a Resend y la carta de este mes al toque.
  if (d.novedades)
    after(async () => {
      if (!(await anotarSuscriptor(d.email, "compra"))) return;
      await sincronizarContacto(d.email);
      await cartaAlSuscribirse(d.email);
    });
  return { ok: true, token: pedido.token, numero: pedido.numero, total: pedido.total, pagarConTarjeta: d.medio_pago !== "transferencia", soloEfectivo: d.medio_pago === "efectivo" };
}

export type CuponPublico = { codigo: string; tipo: "porcentaje" | "monto"; valor: number; minimo: number };
export type ResultadoCupon = { ok: true; cupon: CuponPublico } | { ok: false; error: string };

/** Valida un cupón para mostrar el descuento antes de confirmar. El descuento final lo calcula la base al crear el pedido. */
export async function validarCupon(codigo: string): Promise<ResultadoCupon> {
  const noExiste = { ok: false as const, error: "Ese cupón no existe o ya venció" };
  const c = codigoCupon.safeParse(codigo);
  if (!c.success) return noExiste;
  const { data, error } = await supabaseServidor().rpc("cupon_publico", { p_codigo: c.data });
  if (error) console.error("cupon_publico", error.message);
  if (error || !data) return noExiste;
  return { ok: true, cupon: data as CuponPublico };
}
