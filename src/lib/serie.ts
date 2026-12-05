import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { bajaEnResend, cartasConfiguradas, mandarCartaSuelta, traerBajas } from "@/lib/cartas";
import { mailCarta } from "@/lib/mails/plantillas";
import { supabaseServidor } from "@/lib/supabase/servidor";
import { esVistaPrevia } from "@/lib/vista-previa";

// Serie automática de las Cartas del jardín (pedido de Mich): bienvenida el día de la suscripción, la Carta I a los
// 5 días y después las que siguen, de a una. Los pasos viven en `serie_cartas` y se prenden desde el back office.
// Cada persona avanza sola: el próximo paso sale `dias` después del anterior que le llegó.

export type PasoSerie = { paso: number; asunto: string; titulo: string; cuerpo: string; carta_web: number | null; dias: number; activa: boolean };
type Envio = { email: string; paso: number; estado: "enviando" | "enviado" | "error"; intentos: number; enviado_at: string | null; created_at: string };

const DIA_MS = 24 * 60 * 60 * 1000;
/** Tope por corrida: deja lugar en Resend para los mails de los pedidos. */
const MAX_POR_CORRIDA = 40;
/** Un envío con error se reintenta en las corridas siguientes, hasta este total. */
const MAX_INTENTOS = 3;

const sitio = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://casaeden.com.ar").replace(/\/+$/, "");

/** Sin la clave de las cartas o sin el secreto para firmar las bajas, la serie no manda nada. */
export const serieConfigurada = () => cartasConfiguradas() && Boolean(process.env.CRON_SECRET);

/** Link a una carta de la web (lo abre directo: casaeden.com.ar/#carta-1). */
export const enlaceCarta = (n: number | null) => (n ? `${sitio()}/#carta-${n}` : null);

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

/** Da de baja de todas las cartas (la serie y los envíos a todos). */
export async function darDeBaja(email: string): Promise<boolean> {
  const { error } = await supabaseServidor().from("suscriptores").update({ baja_at: new Date().toISOString() }).eq("email", email).is("baja_at", null);
  if (error) return false;
  await bajaEnResend(email);
  return true;
}

export function mailDePaso(p: Pick<PasoSerie, "asunto" | "titulo" | "cuerpo" | "carta_web">, baja: string) {
  return mailCarta({ asunto: p.asunto, titulo: p.titulo, cuerpo: p.cuerpo, numero: p.carta_web, enlace: enlaceCarta(p.carta_web) }, baja);
}

/** Hora de Buenos Aires: la serie solo manda entre las 9 y las 21. */
const horaArgentina = () => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Argentina/Buenos_Aires", hour: "numeric", hourCycle: "h23" }).format(new Date()));

/**
 * Qué paso le toca a cada persona y cuándo. Puro, para poder probarlo: recibe los pasos en orden, lo que ya le llegó
 * y desde cuándo está en la serie. Devuelve el paso si ya es hora, o null.
 */
export function pasoQueToca(pasos: PasoSerie[], envios: Envio[], desde: string, ahora = Date.now()): PasoSerie | null {
  const porPaso = new Map(envios.map((e) => [e.paso, e]));
  let base = new Date(desde).getTime();
  for (const p of pasos) {
    const e = porPaso.get(p.paso);
    if (e?.estado === "enviado") {
      base = new Date(e.enviado_at ?? e.created_at).getTime();
      continue;
    }
    if (e?.estado === "error" && e.intentos >= MAX_INTENTOS) continue; // no hubo forma: se sigue con el próximo
    if (e?.estado === "enviando") return null; // otra corrida lo está mandando
    if (!p.activa) return null; // la serie espera a que este paso esté listo
    return ahora >= base + p.dias * DIA_MS ? p : null;
  }
  return null; // ya recibió todo lo que hay
}

/**
 * Manda lo que toca. Lo llama el cron (cada hora) y la suscripción de la web (solo para esa persona, así la bienvenida
 * llega al toque). Nunca tira error.
 */
export async function avanzarSerie(solo?: string): Promise<{ enviados: number; errores: number }> {
  const r = { enviados: 0, errores: 0 };
  if (!serieConfigurada() || esVistaPrevia()) return r;
  if (!solo) {
    const h = horaArgentina();
    if (h < 9 || h >= 21) return r;
  }
  try {
    const sb = supabaseServidor();
    const { data: dPasos, error } = await sb.from("serie_cartas").select("paso, asunto, titulo, cuerpo, carta_web, dias, activa").order("paso");
    if (error || !dPasos?.some((p) => p.activa)) return r; // sin la migración o con todo apagado: nada
    const pasos = dPasos as PasoSerie[];

    const leer = async () => {
      let q = sb.from("suscriptores").select("email, serie_desde").is("baja_at", null).not("serie_desde", "is", null).limit(2000);
      if (solo) q = q.eq("email", solo);
      return ((await q).data ?? []) as { email: string; serie_desde: string }[];
    };
    let personas = await leer();
    if (!personas.length) return r;

    const enviosDe = async (emails: string[]) => {
      const { data } = await sb.from("serie_envios").select("email, paso, estado, intentos, enviado_at, created_at").in("email", emails);
      const m = new Map<string, Envio[]>();
      for (const e of (data ?? []) as Envio[]) m.set(e.email, [...(m.get(e.email) ?? []), e]);
      return m;
    };
    let envios = await enviosDe(personas.map((p) => p.email));
    let pendientes = personas.map((p) => ({ email: p.email, paso: pasoQueToca(pasos, envios.get(p.email) ?? [], p.serie_desde) })).filter((x) => x.paso);
    if (!pendientes.length) return r;

    // Antes de mandar, se traen las bajas hechas desde los envíos a todos (link de Resend).
    if (!solo) {
      await traerBajas().catch(() => 0);
      personas = await leer();
      envios = await enviosDe(personas.map((p) => p.email));
      pendientes = personas.map((p) => ({ email: p.email, paso: pasoQueToca(pasos, envios.get(p.email) ?? [], p.serie_desde) })).filter((x) => x.paso);
    }

    for (const { email, paso } of pendientes.slice(0, MAX_POR_CORRIDA)) {
      const p = paso!;
      const previo = (envios.get(email) ?? []).find((e) => e.paso === p.paso);
      // Se "reserva" el envío antes de mandarlo: si dos corridas se cruzan, solo una lo manda.
      const reserva = previo
        ? await sb.from("serie_envios").update({ estado: "enviando", intentos: previo.intentos + 1, error: null }).eq("email", email).eq("paso", p.paso).eq("estado", "error").select("paso")
        : await sb.from("serie_envios").upsert({ email, paso: p.paso, estado: "enviando" }, { onConflict: "email,paso", ignoreDuplicates: true }).select("paso");
      if (reserva.error || !reserva.data?.length) continue;

      const baja = linkBaja(email)!;
      const mail = mailDePaso(p, baja);
      const res = await mandarCartaSuelta({ para: email, asunto: mail.asunto, html: mail.html, baja: linkBaja(email, true)!, clave: `serie-${p.paso}-${email}` });
      if ("id" in res) {
        await sb.from("serie_envios").update({ estado: "enviado", resend_id: res.id, enviado_at: new Date().toISOString() }).eq("email", email).eq("paso", p.paso);
        r.enviados++;
      } else {
        await sb.from("serie_envios").update({ estado: "error", error: res.error.slice(0, 500) }).eq("email", email).eq("paso", p.paso);
        console.error("[serie] no salió un paso:", res.error);
        r.errores++;
      }
    }
  } catch (e) {
    console.error("[serie] avanzarSerie", e);
  }
  return r;
}
