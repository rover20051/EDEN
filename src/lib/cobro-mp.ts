import "server-only";
import { after } from "next/server";
import { ars, numeroPedido } from "@/lib/format";
import { avisoYaSalio, mandarAviso } from "@/lib/mails/envio";
import { notificarCuponEfectivo, notificarPagoConfirmado } from "@/lib/mensajes";
import {
  acreditacionDe,
  buscarPago,
  cancelarPago,
  comisionDe,
  crearPago,
  crearPagoEfectivo,
  cuponDe,
  ErrorMP,
  pagosDelPedido,
  type Cupon,
  type DatosEfectivoMP,
  type DatosTarjetaMP,
  type EntornoMP,
  type PagoMP,
  type PedidoACobrar,
} from "@/lib/mercadopago";
import { supabaseServidor } from "@/lib/supabase/servidor";

/** Mientras Mercado Pago revisa un pago (puede tardar hasta 2 días hábiles), la reserva no se libera. */
const HORAS_EN_REVISION = 72;
/** Cupón en efectivo: Mercado Pago recomienda que dure al menos 3 días (el pago tarda hasta 2 horas hábiles en acreditarse). */
const HORAS_CUPON = 72;
/** La reserva dura lo que el cupón más este margen, por si lo pagan sobre la hora y el aviso llega después. */
const MARGEN_EFECTIVO_HORAS = 24;

export type Procesado =
  | { estado: "aprobado"; pedidoId: string; nuevo: boolean }
  | { estado: "cupon"; pedidoId: string; cupon: Cupon }
  | { estado: "en_revision" | "desafio" | "rechazado" | "revisar"; pedidoId: string }
  | { estado: "ajeno" };

export type PedidoFila = { id: string; numero: number; token_publico: string; estado: string; total: number; vence_at: string | null };

/** Aviso a las socias, una sola vez por pago y situación. */
export async function avisar(p: PedidoFila, tipo: string, texto: string) {
  if (await avisoYaSalio(p.id, tipo)) return;
  await mandarAviso({ pedidoId: p.id, tipo, texto });
}

/**
 * Lee el pago en Mercado Pago y deja el pedido como corresponde. Lo usan el cobro en la tienda, el desafío del banco y el
 * aviso de Mercado Pago; da igual cuál llegue primero o si llegan dos veces.
 * `soloToken`: si se pasa, solo procesa un pago de ese pedido.
 * Los mails y avisos del pago confirmado salen después de responder.
 */
export async function procesarPagoMP(e: EntornoMP, idPago: string, soloToken?: string): Promise<Procesado> {
  if (!/^\d{1,20}$/.test(idPago)) return { estado: "ajeno" };
  let pago: PagoMP;
  try {
    pago = await buscarPago(e, idPago);
  } catch (err) {
    if (err instanceof ErrorMP && err.status === 404) return { estado: "ajeno" };
    throw err;
  }
  const ref = pago.external_reference ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(ref)) return { estado: "ajeno" };

  const sb = supabaseServidor();
  const { data } = await sb.from("pedidos").select("id, numero, token_publico, estado, total, vence_at").eq("id", ref).maybeSingle();
  if (!data || (soloToken && data.token_publico !== soloToken)) return { estado: "ajeno" };
  const p = data as PedidoFila;
  const cuanto = `${numeroPedido(p.numero)} · ${ars(pago.transaction_amount)}`;

  switch (pago.status) {
    case "approved": {
      if (pago.currency_id !== "ARS" || Math.round(pago.transaction_amount) !== p.total) {
        await avisar(p, `mp_monto_${pago.id}`, `⚠️ Pago de Mercado Pago que no coincide · ${cuanto}\nEl pedido es de ${ars(p.total)}. Revisalo en Mercado Pago antes de despachar.`);
        return { estado: "revisar", pedidoId: p.id };
      }
      const { data: r, error } = await sb.rpc("aprobar_pago_externo", {
        p_token: p.token_publico,
        p_id_externo: String(pago.id),
        p_medio: "mercadopago",
        p_comision: comisionDe(pago),
        p_acreditacion: acreditacionDe(pago),
      });
      if (error) {
        if (!error.message.includes("ya no espera pago")) throw new Error(`aprobar_pago_externo: ${error.message}`);
        // Pagó después de que venció la reserva, o el pedido ya se había cobrado por otro lado.
        await avisar(
          p,
          `mp_tarde_${pago.id}`,
          `⚠️ Cobro de Mercado Pago para un pedido ${p.estado === "cancelado" ? "cancelado" : "que ya estaba pagado"} · ${cuanto}\nDevolvé el pago desde Mercado Pago o escribile al cliente para rearmar el pedido.`,
        );
        return { estado: "revisar", pedidoId: p.id };
      }
      const nuevo = (r as { nuevo: boolean }).nuevo;
      if (nuevo) after(() => notificarPagoConfirmado(p.id, { prueba: e === "prueba" }));
      return { estado: "aprobado", pedidoId: p.id, nuevo };
    }
    case "pending":
    case "in_process":
    case "authorized": {
      // Esperando que el cliente valide con su banco (3DS): si no lo hace en segundos, Mercado Pago lo rechaza solo.
      if (pago.status_detail === "pending_challenge") return { estado: "desafio", pedidoId: p.id };
      // Efectivo: el cupón espera que lo paguen en Rapipago o Pago Fácil. Si ya venció, es como un rechazo.
      const cupon = cuponDe(pago);
      if (pago.payment_type_id === "ticket" && !cupon) return { estado: "rechazado", pedidoId: p.id };
      if (p.estado === "pendiente_pago") {
        const hasta = cupon?.vence
          ? new Date(new Date(cupon.vence).getTime() + MARGEN_EFECTIVO_HORAS * 3600_000)
          : new Date(Date.now() + HORAS_EN_REVISION * 3600_000);
        if (!p.vence_at || new Date(p.vence_at) < hasta) {
          await sb.from("pedidos").update({ vence_at: hasta.toISOString() }).eq("id", p.id).eq("estado", "pendiente_pago");
          await sb.from("eventos").insert({
            pedido_id: p.id,
            tipo: "vencimiento_extendido",
            detalle: { hasta: hasta.toISOString(), motivo: cupon ? `cupón para pagar en efectivo (${cupon.medio})` : "pago en revisión en Mercado Pago", pago: pago.id },
          });
        }
        if (cupon) after(() => notificarCuponEfectivo(p.id, cupon));
      }
      return cupon ? { estado: "cupon", pedidoId: p.id, cupon } : { estado: "en_revision", pedidoId: p.id };
    }
    case "refunded":
    case "charged_back":
    case "in_mediation": {
      const que = { refunded: "pago devuelto", charged_back: "contracargo (el cliente desconoció el pago)", in_mediation: "el cliente abrió un reclamo" }[pago.status];
      await avisar(
        p,
        `mp_${pago.status}_${pago.id}`,
        `↩️ Mercado Pago: ${que} · ${cuanto}\n${pago.status === "refunded" ? "Si el pedido todavía no salió, frená el envío." : "Respondé desde Mercado Pago y frená el envío si todavía no salió."}`,
      );
      return { estado: "revisar", pedidoId: p.id };
    }
    default:
      return { estado: "rechazado", pedidoId: p.id };
  }
}

export type Cargado = { ok: true; pedido: PedidoACobrar } | { ok: false; error: string };

/** El pedido con tarjeta, solo si sigue esperando el pago con ese medio y la reserva no venció. */
export async function pedidoACobrar(token: string, medio: "mercadopago" | "nave"): Promise<Cargado> {
  const sb = supabaseServidor();
  const { data: p } = await sb
    .from("pedidos")
    .select("id, numero, total, estado, medio_pago, vence_at, token_publico, direccion_envio, cliente:clientes(nombre, email, whatsapp, created_at), items:pedido_items(cantidad, producto:productos(nombre))")
    .eq("token_publico", token)
    .maybeSingle();
  if (!p) return { ok: false, error: "No encontramos el pedido." };
  if (p.estado !== "pendiente_pago") return { ok: false, error: "Este pedido ya no está esperando el pago. Mirá su estado en el link del pedido." };
  if (p.medio_pago !== medio) return { ok: false, error: "Este pedido se paga por otro medio. Mirá su estado en el link del pedido." };
  if (p.vence_at && new Date(p.vence_at as string) < new Date()) {
    return { ok: false, error: "Pasó el tiempo para pagar y liberamos las piezas. Armá el pedido de nuevo desde la tienda." };
  }
  const cliente = (Array.isArray(p.cliente) ? p.cliente[0] : p.cliente) as { nombre: string; email: string | null; whatsapp: string | null; created_at: string | null } | null;
  const items = (p.items ?? []) as unknown as { cantidad: number; producto: { nombre: string } | null }[];
  return {
    ok: true,
    pedido: {
      id: p.id as string,
      token: p.token_publico as string,
      numero: p.numero as number,
      total: p.total as number,
      vence_at: p.vence_at as string | null,
      nombre: cliente?.nombre ?? "Cliente",
      email: cliente?.email ?? null,
      productos: items.map((i) => `${i.cantidad > 1 ? `${i.cantidad} × ` : ""}${i.producto?.nombre ?? "Pieza"}`),
      telefono: cliente?.whatsapp ?? null,
      direccion: (p.direccion_envio as string | null) ?? null,
      clienteDesde: cliente?.created_at ?? null,
    },
  };
}

/** Un pago del pedido que ya está en marcha en Mercado Pago: no hay que mostrar el formulario otra vez. */
export type Pendiente = { tipo: "cupon"; cupon: Cupon } | { tipo: "revision" } | { tipo: "aprobado" };

async function pendienteDe(e: EntornoMP, pedidoId: string, token: string): Promise<Pendiente | null> {
  let pagos: PagoMP[];
  try {
    pagos = await pagosDelPedido(e, pedidoId);
  } catch (err) {
    console.error("[mercadopago] pagosDelPedido", err);
    return null; // sin la búsqueda, el formulario se muestra igual
  }
  for (const pago of pagos) {
    if (pago.status === "approved") {
      // Aprobado pero el aviso no llegó (o llegó antes de tiempo): se procesa ahora.
      if ((await procesarPagoMP(e, String(pago.id), token)).estado === "aprobado") return { tipo: "aprobado" };
      continue;
    }
    const cupon = cuponDe(pago);
    if (cupon) return { tipo: "cupon", cupon };
    const enCurso = pago.status === "in_process" || pago.status === "authorized" || pago.status === "pending";
    if (enCurso && pago.payment_type_id !== "ticket" && pago.status_detail !== "pending_challenge") return { tipo: "revision" };
  }
  return null;
}

export type Preparado = { ok: true; total: number; email: string | null; pendiente: Pendiente | null } | { ok: false; error: string };

/**
 * Lo que necesitan los campos de pago para mostrarse: que el pedido siga esperando el pago, el monto, el mail para
 * precargar y si ya hay un pago en marcha (un cupón sin pagar o un pago en revisión).
 */
export async function prepararPagoMP(e: EntornoMP, token: string): Promise<Preparado> {
  const c = await pedidoACobrar(token, "mercadopago");
  if (!c.ok) return c;
  return { ok: true, total: c.pedido.total, email: c.pedido.email, pendiente: await pendienteDe(e, c.pedido.id, token) };
}

export type ResultadoTarjetaMP =
  | { estado: "aprobado" }
  | { estado: "cupon"; cupon: Cupon }
  | { estado: "desafio"; pagoId: string; url: string; creq: string }
  | { estado: "en_revision" }
  | { estado: "rechazado"; error: string };

const RECHAZOS: Record<string, string> = {
  cc_rejected_bad_filled_card_number: "Revisá el número de la tarjeta.",
  cc_rejected_bad_filled_date: "Revisá la fecha de vencimiento.",
  cc_rejected_bad_filled_security_code: "Revisá el código de seguridad.",
  cc_rejected_bad_filled_other: "Revisá los datos de la tarjeta.",
  cc_rejected_insufficient_amount: "La tarjeta no tiene saldo o límite suficiente. Probá con otra.",
  cc_rejected_call_for_authorize: "Tu banco pide que autorices este pago: llamalo y volvé a intentar.",
  cc_rejected_card_disabled: "La tarjeta no está activa. Llamá a tu banco para activarla o probá con otra.",
  cc_rejected_duplicated_payment: "Ya hiciste un pago igual hace un momento. Si tenés que pagar de nuevo, usá otra tarjeta.",
  cc_rejected_max_attempts: "Llegaste al límite de intentos con esta tarjeta. Probá con otra.",
  cc_rejected_invalid_installments: "Tu tarjeta no acepta esa cantidad de cuotas. Elegí otra.",
  cc_rejected_3ds_challenge: "No se pudo validar el pago con tu banco. Probá de nuevo o con otra tarjeta.",
  cc_rejected_high_risk: "Mercado Pago no aprobó este pago por seguridad. Probá con otra tarjeta o pagá por transferencia.",
  rejected_high_risk: "Mercado Pago no aprobó este pago por seguridad. Probá con otra tarjeta o pagá por transferencia.",
  cc_rejected_blacklist: "Mercado Pago no aprobó este pago por seguridad. Probá con otra tarjeta o pagá por transferencia.",
  cc_rejected_other_reason: "La tarjeta no aprobó el pago. Probá con otra o pagá por transferencia.",
  cc_rejected_card_type_not_allowed: "Esa tarjeta no se puede usar para este pago. Probá con otra.",
  cc_amount_rate_limit_exceeded: "El pago supera el límite de la tarjeta. Probá con otra.",
  cc_rejected_card_error: "No se pudo procesar la tarjeta. Probá de nuevo o con otra.",
};
const RECHAZO_GENERAL = "No se pudo aprobar el pago. Probá con otra tarjeta o pagá por transferencia.";

/** Para el historial del pedido en el back office: por qué no salió el pago, en criollo y con el código de Mercado Pago. */
const MOTIVOS_ADMIN: Record<string, string> = {
  cc_rejected_high_risk: "antifraude de Mercado Pago",
  rejected_high_risk: "antifraude de Mercado Pago",
  cc_rejected_blacklist: "Mercado Pago tiene bloqueada la tarjeta o el comprador",
  cc_rejected_other_reason: "el banco lo rechazó sin dar motivo",
  cc_rejected_call_for_authorize: "el banco pide que el cliente autorice el pago",
  cc_rejected_insufficient_amount: "sin saldo o límite",
  cc_rejected_card_disabled: "tarjeta inactiva",
  cc_rejected_max_attempts: "demasiados intentos con la tarjeta",
  cc_rejected_duplicated_payment: "pago duplicado",
  cc_rejected_3ds_challenge: "no pasó la validación del banco (3DS)",
  cc_rejected_bad_filled_card_number: "número de tarjeta mal cargado",
  cc_rejected_bad_filled_date: "vencimiento mal cargado",
  cc_rejected_bad_filled_security_code: "código de seguridad mal cargado",
  cc_rejected_bad_filled_other: "datos de la tarjeta mal cargados",
  cc_rejected_invalid_installments: "cuotas no permitidas",
  cc_rejected_card_type_not_allowed: "tipo de tarjeta no permitido",
  cc_amount_rate_limit_exceeded: "supera el límite de la tarjeta",
  cc_rejected_card_error: "error al procesar la tarjeta",
};

/** Deja anotado en el historial del pedido un pago que no salió, para saber el motivo sin adivinar. Nunca tira error. */
async function anotarRechazo(pedidoId: string, detalle: { codigo?: string; pago?: string | number; monto?: number; error?: string }) {
  try {
    const motivo = detalle.codigo ? `${MOTIVOS_ADMIN[detalle.codigo] ?? "otro motivo"} (${detalle.codigo})` : (detalle.error ?? "error al conectar con Mercado Pago");
    await supabaseServidor().from("eventos").insert({ pedido_id: pedidoId, tipo: "pago_rechazado", detalle: { motivo, ...detalle } });
  } catch (err) {
    console.error("[mercadopago] anotarRechazo", err);
  }
}

/** Cobra el pedido con lo elegido en los campos de Mercado Pago (tarjeta o cupón en efectivo) y deja el pedido como corresponde. */
export async function pagarPedidoMP(e: EntornoMP, token: string, datos: DatosTarjetaMP | DatosEfectivoMP, sesion?: string): Promise<ResultadoTarjetaMP> {
  const c = await pedidoACobrar(token, "mercadopago");
  if (!c.ok) return { estado: "rechazado", error: c.error };
  if (!("token" in datos)) return pagarEnEfectivo(e, c.pedido, datos);
  let pago;
  try {
    pago = await crearPago(e, c.pedido, datos, sesion);
  } catch (err) {
    console.error("[mercadopago] crearPago", err);
    const datosMal = err instanceof ErrorMP && err.status === 400;
    await anotarRechazo(c.pedido.id, { monto: c.pedido.total, error: `Mercado Pago respondió con error${err instanceof ErrorMP ? ` ${err.status}` : ""}: ${String(err instanceof Error ? err.message : err).slice(0, 300)}` });
    return { estado: "rechazado", error: datosMal ? "Revisá los datos de la tarjeta y probá de nuevo." : "No pudimos procesar el pago. Probá de nuevo en un momento." };
  }
  if (pago.status === "pending" && pago.status_detail === "pending_challenge" && pago.three_ds_info) {
    return { estado: "desafio", pagoId: String(pago.id), url: pago.three_ds_info.external_resource_url, creq: pago.three_ds_info.creq };
  }
  if (pago.status === "rejected" || pago.status === "cancelled") {
    await anotarRechazo(c.pedido.id, { codigo: pago.status_detail, pago: pago.id, monto: c.pedido.total });
    return { estado: "rechazado", error: RECHAZOS[pago.status_detail] ?? RECHAZO_GENERAL };
  }
  // Aprobado o en revisión: lo confirma lo que diga Mercado Pago al releer el pago (igual que su aviso).
  return resultadoDe(await procesarPagoMP(e, String(pago.id), token));
}

/** Genera el cupón para pagar en efectivo. Si ya hay uno vigente para el pedido, devuelve ese. */
async function pagarEnEfectivo(e: EntornoMP, p: PedidoACobrar, d: DatosEfectivoMP): Promise<ResultadoTarjetaMP> {
  const ya = await pendienteDe(e, p.id, p.token);
  if (ya?.tipo === "cupon") return { estado: "cupon", cupon: ya.cupon };
  if (ya?.tipo === "aprobado") return { estado: "aprobado" };
  if (ya?.tipo === "revision") return { estado: "en_revision" };
  let pago;
  try {
    pago = await crearPagoEfectivo(e, p, d, new Date(Date.now() + HORAS_CUPON * 3600_000));
  } catch (err) {
    console.error("[mercadopago] crearPagoEfectivo", err);
    const datosMal = err instanceof ErrorMP && err.status === 400;
    return { estado: "rechazado", error: datosMal ? "Revisá tu nombre y DNI y probá de nuevo." : "No pudimos generar el cupón. Probá de nuevo en un momento." };
  }
  const r = await procesarPagoMP(e, String(pago.id), p.token);
  if (r.estado === "cupon") return { estado: "cupon", cupon: r.cupon };
  if (r.estado === "rechazado") return { estado: "rechazado", error: "No pudimos generar el cupón. Probá de nuevo o elegí otro medio." };
  return resultadoDe(r);
}

/** El cliente prefiere no usar el cupón (por ejemplo, para pagar con tarjeta): se anula en Mercado Pago. */
export async function anularCuponMP(e: EntornoMP, token: string, pagoId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const c = await pedidoACobrar(token, "mercadopago");
  if (!c.ok) return c;
  try {
    const pago = await buscarPago(e, pagoId);
    if (pago.external_reference !== c.pedido.id) return { ok: false, error: "No encontramos ese cupón." };
    if (cuponDe(pago)) await cancelarPago(e, pagoId);
    return { ok: true };
  } catch (err) {
    if (err instanceof ErrorMP && err.status === 404) return { ok: false, error: "No encontramos ese cupón." };
    console.error("[mercadopago] anularCuponMP", err);
    return { ok: false, error: "No pudimos anular el cupón. Probá de nuevo en un momento." };
  }
}

/** Anula los cupones sin pagar de un pedido (cuando pasa a transferencia). Si falla, solo queda registrado. */
export async function anularCuponesDelPedido(e: EntornoMP, pedidoId: string) {
  try {
    for (const pago of await pagosDelPedido(e, pedidoId)) if (cuponDe(pago)) await cancelarPago(e, pago.id);
  } catch (err) {
    console.error("[mercadopago] anularCuponesDelPedido", err);
  }
}

/** Estado de un pago después del desafío del banco (los campos lo consultan cada pocos segundos). */
export async function estadoPagoMP(e: EntornoMP, token: string, pagoId: string): Promise<ResultadoTarjetaMP | { estado: "esperando" }> {
  const r = await procesarPagoMP(e, pagoId, token);
  if (r.estado === "ajeno") return { estado: "rechazado", error: "No encontramos ese pago." };
  if (r.estado === "desafio") return { estado: "esperando" };
  if (r.estado === "cupon") return { estado: "cupon", cupon: r.cupon };
  if (r.estado === "rechazado") {
    const pago = await buscarPago(e, pagoId);
    await anotarRechazo(r.pedidoId, { codigo: pago.status_detail, pago: pago.id });
    return { estado: "rechazado", error: RECHAZOS[pago.status_detail] ?? RECHAZO_GENERAL };
  }
  return resultadoDe(r);
}

function resultadoDe(r: Procesado): ResultadoTarjetaMP {
  if (r.estado === "aprobado") return { estado: "aprobado" };
  if (r.estado === "cupon") return { estado: "cupon", cupon: r.cupon };
  if (r.estado === "en_revision" || r.estado === "revisar" || r.estado === "desafio") return { estado: "en_revision" };
  return { estado: "rechazado", error: RECHAZO_GENERAL };
}
