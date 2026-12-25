import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { bajaEnResend, cartasConfiguradas, enviarBroadcast, mandarCartaSuelta } from "@/lib/cartas";
import { faltaColumnaFoto, faltaColumnaHora, hojaWeb, mesArgentina, nombreMes, publicadaEnWeb, romano, tituloHtml } from "@/lib/carta-formato";
import { mailCarta } from "@/lib/mails/plantillas";
import { supabaseServidor } from "@/lib/supabase/servidor";
import { esVistaPrevia } from "@/lib/vista-previa";

// Cartas del jardín (pedido de Mich y Federico): salen por mail a toda la base el día y la hora que se eligen al
// programarlas (sale_at), o en el momento con «Mandar ahora». Las que se programaron antes de que se pudiera elegir (sin
// sale_at) siguen como siempre: el día 1 de su mes a las 9, o en la próxima hora si el mes ya empezó.
// Puede haber varias por mes: cada una sale una sola vez. Quien se suscribe recibe al toque la última que salió ese mes.
// Aparecen en la web cuando ya salieron por mail, desde el día 5 (las de «Mandar ahora», en el momento). Se escriben en
// Back office → Cartas y salen solo si están programadas.

export type CartaMes = {
  id: string;
  asunto: string;
  titulo: string;
  cuerpo: string;
  mes: string;
  numero: number;
  estado: string;
  programada: boolean;
  foto_path?: string | null;
  epigrafe?: string | null;
  sale_at?: string | null;
  web_al_salir?: boolean;
};

const COLUMNAS_BASE = "id, asunto, titulo, cuerpo, mes, numero, estado, programada";
/** Con la foto y el epígrafe de cada carta (migración 0026). */
export const COLUMNAS_FOTO = "foto_path, epigrafe";
/** Cuándo sale cada carta y si aparece en la web en el momento (migración 0029). */
export const COLUMNAS_HORA = "sale_at, web_al_salir";

/**
 * Consulta las cartas con la foto, el epígrafe y la hora de salida; si la base todavía no tiene esas columnas, repite
 * sin ellas (así nada deja de andar entre que se publica el código y se corre la migración).
 */
export async function conFotoSiHay<R extends { error: { code?: string; message?: string } | null }>(consulta: (columnas: string) => PromiseLike<R>, base: string): Promise<R> {
  let r = await consulta(`${base}, ${COLUMNAS_FOTO}, ${COLUMNAS_HORA}`);
  if (faltaColumnaHora(r.error)) r = await consulta(`${base}, ${COLUMNAS_FOTO}`);
  return faltaColumnaFoto(r.error) ? await consulta(base) : r;
}
/** Un envío con error se reintenta en las corridas siguientes, hasta este total. */
const MAX_INTENTOS = 3;
/** Reintentos por corrida, entre todas las cartas del mes. */
const REINTENTOS_POR_CORRIDA = 30;
/** Envíos sueltos por día (al suscribirse): deja lugar en Resend para los mails de los pedidos. Lo que pase el tope sale en las horas siguientes. */
const TOPE_DIARIO = 60;

const sitio = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://casaeden.com.ar").replace(/\/+$/, "");

function firma(email: string) {
  const clave = process.env.CRON_SECRET;
  return clave ? createHmac("sha256", clave).update(`baja-cartas:${email}`).digest("base64url").slice(0, 32) : null;
}

/** Link personal para darse de baja (firmado: nadie puede dar de baja a otra persona). */
export function linkBaja(email: string, api = false) {
  const t = firma(email);
  return t ? `${sitio()}${api ? "/api/cartas/baja" : "/baja"}?e=${encodeURIComponent(email)}&t=${t}` : null;
}

export function bajaValida(email: string, t: string) {
  const f = firma(email);
  return Boolean(f && t && t.length === f.length && timingSafeEqual(Buffer.from(f), Buffer.from(t)));
}

/** Da de baja de las cartas (en nuestra lista y en Resend). */
export async function darDeBaja(email: string): Promise<boolean> {
  const { error } = await supabaseServidor().from("suscriptores").update({ baja_at: new Date().toISOString() }).eq("email", email).is("baja_at", null);
  if (error) return false;
  await bajaEnResend(email);
  return true;
}

export const mailDeCarta = (c: Pick<CartaMes, "asunto" | "titulo" | "cuerpo" | "mes" | "numero" | "foto_path" | "epigrafe">, baja?: string) =>
  mailCarta({ asunto: c.asunto, titulo: c.titulo, cuerpo: c.cuerpo, numero: c.numero, mes: c.mes, foto_path: c.foto_path, epigrafe: c.epigrafe }, baja);

const horaArgentina = () => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Argentina/Buenos_Aires", hour: "numeric", hourCycle: "h23" }).format(new Date()));

/** Manda una carta a una persona (al suscribirse, o reintento). Reserva el envío antes: nunca sale dos veces. */
async function mandarA(c: CartaMes, email: string, previo?: { intentos: number }): Promise<boolean | null> {
  const sb = supabaseServidor();
  const reserva = previo
    ? await sb.from("carta_envios").update({ estado: "enviando", intentos: previo.intentos + 1, error: null }).eq("carta_id", c.id).eq("email", email).eq("estado", "error").select("email")
    : await sb.from("carta_envios").upsert({ carta_id: c.id, email, via: "suscripcion", estado: "enviando" }, { onConflict: "carta_id,email", ignoreDuplicates: true }).select("email");
  if (reserva.error || !reserva.data?.length) return null; // ya la tiene (o se le está mandando)
  const mail = mailDeCarta(c, linkBaja(email)!);
  const r = await mandarCartaSuelta({ para: email, asunto: mail.asunto, html: mail.html, baja: linkBaja(email, true)!, clave: `carta-${c.id}-${email}` });
  if ("id" in r) {
    await sb.from("carta_envios").update({ estado: "enviado", resend_id: r.id, enviado_at: new Date().toISOString() }).eq("carta_id", c.id).eq("email", email);
    return true;
  }
  await sb.from("carta_envios").update({ estado: "error", error: r.error.slice(0, 500) }).eq("carta_id", c.id).eq("email", email);
  console.error("[carta del mes] no salió una carta:", r.error);
  return false;
}

const listo = () => cartasConfiguradas() && Boolean(process.env.CRON_SECRET) && !esVistaPrevia();

/**
 * Alguien se suscribió: si este mes ya salió alguna carta a todos, le mandamos ahora la última (una sola, aunque haya
 * varias). Las que todavía no salieron le llegan con el envío a todos, como al resto. Nunca tira error.
 */
export async function cartaAlSuscribirse(email: string): Promise<void> {
  if (!listo()) return;
  try {
    const sb = supabaseServidor();
    const { data: s } = await sb.from("suscriptores").select("baja_at").eq("email", email).maybeSingle();
    if (!s || s.baja_at) return;
    const { data: fila } = await conFotoSiHay((cols) => sb.from("cartas").select(cols).eq("mes", mesArgentina()).eq("programada", true).eq("estado", "enviada").order("enviada_at", { ascending: false, nullsFirst: false }).limit(1).maybeSingle(), COLUMNAS_BASE);
    const data = fila as unknown as CartaMes | null;
    if (!data) return;
    const desde = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { count } = await sb.from("carta_envios").select("email", { count: "exact", head: true }).eq("via", "suscripcion").gte("created_at", desde);
    if ((count ?? 0) >= TOPE_DIARIO) {
      // Pasó el tope: queda anotado como pendiente y lo manda el cron en las próximas horas.
      await sb.from("carta_envios").upsert({ carta_id: data.id, email, via: "suscripcion", estado: "error", intentos: 0, error: "Tope diario: sale en las próximas horas" }, { onConflict: "carta_id,email", ignoreDuplicates: true });
      return;
    }
    await mandarA(data, email);
  } catch (e) {
    console.error("[carta del mes] cartaAlSuscribirse", e);
  }
}

/** ¿Ya le toca salir? Con día y hora elegidos, cuando llegan (a cualquier hora); sin ellos, en su mes entre las 9 y las 21. */
function leToca(c: Pick<CartaMes, "sale_at" | "mes">): boolean {
  if (c.sale_at) return Date.parse(c.sale_at) <= Date.now();
  const h = horaArgentina();
  return c.mes === mesArgentina() && h >= 9 && h < 21;
}

/** Manda una carta a toda la base y anota a quién le llegó, así quien se vuelva a suscribir no la recibe de nuevo. */
async function mandarATodos(cartaId: string) {
  const envio = await enviarBroadcast(cartaId);
  if (envio.ok) {
    const sb = supabaseServidor();
    const { data: lista } = await sb.from("suscriptores").select("email").is("baja_at", null).not("sincronizado_at", "is", null).limit(5000);
    const filas = (lista ?? []).map((s) => ({ carta_id: cartaId, email: s.email as string, via: "mes", estado: "enviado", enviado_at: new Date().toISOString() }));
    for (let i = 0; i < filas.length; i += 500) await sb.from("carta_envios").upsert(filas.slice(i, i + 500), { onConflict: "carta_id,email", ignoreDuplicates: true });
  } else console.error("[carta del mes] no salió el envío a todos:", envio.error);
  return envio;
}

/**
 * Manda a toda la base las cartas programadas a las que ya les toca, en orden de número. Si una falla, las demás salen
 * igual. Corre cada 5 minutos (/api/cron/cartas). Es seguro llamarla de más: cada carta se reserva antes de mandarla.
 * Nunca tira error. Devuelve a cuántas personas salió cada carta.
 */
export async function enviarCartasProgramadas(): Promise<number[]> {
  const enviadas: number[] = [];
  if (!listo()) return enviadas;
  try {
    const sb = supabaseServidor();
    const { data, error } = await conFotoSiHay((cols) => sb.from("cartas").select(cols).eq("programada", true).eq("estado", "borrador").order("numero"), COLUMNAS_BASE);
    if (error) return enviadas;
    for (const c of (data ?? []) as unknown as CartaMes[]) {
      if (!leToca(c)) continue;
      const envio = await mandarATodos(c.id);
      if (envio.ok) enviadas.push(envio.destinatarios);
    }
  } catch (e) {
    console.error("[carta del mes] enviarCartasProgramadas", e);
  }
  return enviadas;
}

/** «Mandar ahora» del back office: la carta ya quedó programada para este momento. */
export async function mandarCartaAhora(cartaId: string): Promise<{ ok: true; destinatarios: number } | { ok: false; error: string }> {
  if (!listo()) return { ok: false, error: "Faltan las claves para mandar las cartas" };
  return mandarATodos(cartaId);
}

/**
 * Cron de cada hora: manda las cartas a las que ya les toca y, entre las 9 y las 21, reintenta los envíos sueltos de
 * este mes que fallaron. Nunca tira error. `enviadas`: a cuántas personas salió cada carta.
 */
export async function enviarCartaDelMes(): Promise<{ enviadas: number[]; reintentos: number }> {
  const r = { enviadas: await enviarCartasProgramadas(), reintentos: 0 };
  const h = horaArgentina();
  if (!listo() || h < 9 || h >= 21) return r;
  try {
    const sb = supabaseServidor();
    const { data, error } = await conFotoSiHay((cols) => sb.from("cartas").select(cols).eq("mes", mesArgentina()).eq("programada", true).order("numero"), COLUMNAS_BASE);
    if (error || !data?.length) return r;
    // Solo de las cartas de este mes, y no a quien se dio de baja.
    const porId = new Map((data as unknown as CartaMes[]).map((c) => [c.id, c]));
    const { data: fallidos } = await sb.from("carta_envios").select("carta_id, email, intentos").in("carta_id", [...porId.keys()]).eq("estado", "error").lt("intentos", MAX_INTENTOS).limit(REINTENTOS_POR_CORRIDA);
    if (!fallidos?.length) return r;
    const { data: bajas } = await sb.from("suscriptores").select("email").in("email", [...new Set(fallidos.map((f) => f.email as string))]).not("baja_at", "is", null);
    const deBaja = new Set((bajas ?? []).map((b) => b.email as string));
    for (const f of fallidos) if (!deBaja.has(f.email as string) && (await mandarA(porId.get(f.carta_id as string)!, f.email as string, { intentos: f.intentos as number }))) r.reintentos++;
  } catch (e) {
    console.error("[carta del mes] enviarCartaDelMes", e);
  }
  return r;
}

/** Cartas que ya se ven en la web (una vez que salieron por mail y desde el día 5 de su mes, salvo las de «Mandar ahora»), con su hoja armada. */
export async function cartasDeLaWeb(): Promise<{ n: number; numero: string; fecha: string; titulo: string; hoja: string }[]> {
  const sb = supabaseServidor();
  const { data, error } = await conFotoSiHay((cols) => sb.from("cartas").select(cols).eq("programada", true).neq("estado", "borrador").not("mes", "is", null).not("numero", "is", null).order("numero"), "titulo, cuerpo, mes, numero");
  if (error) return [];
  return ((data ?? []) as unknown as Pick<CartaMes, "titulo" | "cuerpo" | "mes" | "numero" | "foto_path" | "epigrafe" | "web_al_salir">[])
    .filter((c) => publicadaEnWeb(c.mes, c.web_al_salir))
    .map((c) => ({ n: c.numero, numero: romano(c.numero), fecha: nombreMes(c.mes), titulo: tituloHtml(c.titulo), hoja: hojaWeb(c) }));
}
