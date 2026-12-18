import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { bajaEnResend, cartasConfiguradas, enviarBroadcast, mandarCartaSuelta } from "@/lib/cartas";
import { faltaColumnaFoto, hojaWeb, mesArgentina, nombreMes, publicadaEnWeb, romano, tituloHtml } from "@/lib/carta-formato";
import { mailCarta } from "@/lib/mails/plantillas";
import { supabaseServidor } from "@/lib/supabase/servidor";
import { esVistaPrevia } from "@/lib/vista-previa";

// Carta del mes (pedido de Mich): el día 1 a las 9 sale a toda la base, quien se suscribe durante el mes la recibe
// al toque, y el día 5 aparece en la web. Las cartas se escriben en Back office → Cartas y salen solo si están programadas.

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
};

const COLUMNAS_BASE = "id, asunto, titulo, cuerpo, mes, numero, estado, programada";
/** Con la foto y el epígrafe de cada carta (migración 0026). */
export const COLUMNAS_FOTO = "foto_path, epigrafe";


/**
 * Consulta las cartas con la foto y el epígrafe; si la base todavía no tiene esas columnas, repite sin ellas
 * (así nada deja de andar entre que se publica el código y se corre la migración).
 */
export async function conFotoSiHay<R extends { error: { code?: string; message?: string } | null }>(consulta: (columnas: string) => PromiseLike<R>, base: string): Promise<R> {
  const r = await consulta(`${base}, ${COLUMNAS_FOTO}`);
  return faltaColumnaFoto(r.error) ? await consulta(base) : r;
}
/** Un envío con error se reintenta en las corridas siguientes, hasta este total. */
const MAX_INTENTOS = 3;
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
 * Alguien se suscribió: si la carta de este mes ya salió a todos, se la mandamos ahora. Si todavía no salió
 * (ej. se anotó el día 1 a la madrugada), le llega con el envío de las 9 como al resto. Nunca tira error.
 */
export async function cartaAlSuscribirse(email: string): Promise<void> {
  if (!listo()) return;
  try {
    const sb = supabaseServidor();
    const { data: s } = await sb.from("suscriptores").select("baja_at").eq("email", email).maybeSingle();
    if (!s || s.baja_at) return;
    const { data: fila } = await conFotoSiHay((cols) => sb.from("cartas").select(cols).eq("mes", mesArgentina()).eq("programada", true).eq("estado", "enviada").maybeSingle(), COLUMNAS_BASE);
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

/**
 * Cron de cada hora: el día 1 (o cuando se programe, si el mes ya empezó) manda la carta del mes a toda la base,
 * entre las 9 y las 21. Además reintenta los envíos sueltos que fallaron. Nunca tira error.
 */
export async function enviarCartaDelMes(): Promise<{ enviada: number | null; reintentos: number }> {
  const r = { enviada: null as number | null, reintentos: 0 };
  if (!listo()) return r;
  const h = horaArgentina();
  if (h < 9 || h >= 21) return r;
  try {
    const sb = supabaseServidor();
    const { data, error } = await conFotoSiHay((cols) => sb.from("cartas").select(cols).eq("mes", mesArgentina()).eq("programada", true).maybeSingle(), COLUMNAS_BASE);
    if (error || !data) return r; // sin la migración, o sin carta programada este mes
    const c = data as unknown as CartaMes;

    if (c.estado === "borrador") {
      const envio = await enviarBroadcast(c.id);
      if (envio.ok) {
        r.enviada = envio.destinatarios;
        // Se anota a quién le llegó, así quien se vuelva a suscribir este mes no la recibe de nuevo.
        const { data: lista } = await sb.from("suscriptores").select("email").is("baja_at", null).not("sincronizado_at", "is", null).limit(5000);
        const filas = (lista ?? []).map((s) => ({ carta_id: c.id, email: s.email as string, via: "mes", estado: "enviado", enviado_at: new Date().toISOString() }));
        for (let i = 0; i < filas.length; i += 500) await sb.from("carta_envios").upsert(filas.slice(i, i + 500), { onConflict: "carta_id,email", ignoreDuplicates: true });
      } else console.error("[carta del mes] no salió el envío del mes:", envio.error);
    }

    // Reintentos de los envíos sueltos que fallaron (solo de la carta de este mes).
    const { data: fallidos } = await sb.from("carta_envios").select("email, intentos").eq("carta_id", c.id).eq("estado", "error").lt("intentos", MAX_INTENTOS).limit(30);
    for (const f of fallidos ?? []) if (await mandarA(c, f.email as string, { intentos: f.intentos as number })) r.reintentos++;
  } catch (e) {
    console.error("[carta del mes] enviarCartaDelMes", e);
  }
  return r;
}

/** Cartas que ya se ven en la web (desde el día 5 de su mes), con su hoja armada. */
export async function cartasDeLaWeb(): Promise<{ n: number; numero: string; fecha: string; titulo: string; hoja: string }[]> {
  const sb = supabaseServidor();
  const { data, error } = await conFotoSiHay((cols) => sb.from("cartas").select(cols).eq("programada", true).not("mes", "is", null).not("numero", "is", null).order("numero"), "titulo, cuerpo, mes, numero");
  if (error) return [];
  return ((data ?? []) as unknown as Pick<CartaMes, "titulo" | "cuerpo" | "mes" | "numero" | "foto_path" | "epigrafe">[])
    .filter((c) => publicadaEnWeb(c.mes))
    .map((c) => ({ n: c.numero, numero: romano(c.numero), fecha: nombreMes(c.mes), titulo: tituloHtml(c.titulo), hoja: hojaWeb(c) }));
}
