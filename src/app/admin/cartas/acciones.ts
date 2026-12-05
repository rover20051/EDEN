"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Resultado } from "@/app/admin/actions";
import { requireAdmin } from "@/lib/auth";
import { enviarBroadcast, traerBajas } from "@/lib/cartas";
import { mandarPrueba } from "@/lib/mails/envio";
import { mailCarta, romano } from "@/lib/mails/plantillas";
import { mailDePaso } from "@/lib/serie";
import { casillasPrueba } from "@/lib/mails/remitentes";

export type ResultadoCarta = (Resultado & { id?: string }) | null;

const schema = z.object({
  id: z.union([z.literal(""), z.uuid()]),
  asunto: z.string().trim().min(1, "Falta el asunto").max(120, "El asunto es muy largo"),
  titulo: z.string().trim().min(1, "Falta el título").max(120, "El título es muy largo"),
  cuerpo: z.string().trim().min(1, "Falta el texto de la carta").max(20000, "La carta es muy larga"),
});

const refrescar = () => revalidatePath("/admin/cartas");

export async function guardarCarta(_prev: ResultadoCarta, form: FormData): Promise<ResultadoCarta> {
  const parsed = schema.safeParse(Object.fromEntries(["id", "asunto", "titulo", "cuerpo"].map((k) => [k, String(form.get(k) ?? "")])));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { id, ...d } = parsed.data;
  const { supabase } = await requireAdmin();
  const r = id
    ? await supabase.from("cartas").update({ ...d, updated_at: new Date().toISOString() }).eq("id", id).eq("estado", "borrador").select("id").maybeSingle()
    : await supabase.from("cartas").insert(d).select("id").single();
  if (r.error) return { ok: false, error: r.error.message };
  if (!r.data) return { ok: false, error: "Esta carta ya se envió: no se puede cambiar" };
  refrescar();
  return { ok: true, mensaje: "Borrador guardado", id: r.data.id };
}

export async function borrarCarta(id: string): Promise<Resultado> {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("cartas").delete().eq("id", id).eq("estado", "borrador");
  if (error) return { ok: false, error: error.message };
  refrescar();
  return { ok: true, mensaje: "Borrador eliminado" };
}

/** Prueba a las casillas de prueba, desde el mismo remitente. En la prueba, "Darme de baja" lleva a la web. */
export async function probarCarta(id: string): Promise<Resultado> {
  const { supabase } = await requireAdmin();
  const { data: carta } = await supabase.from("cartas").select("asunto, titulo, cuerpo").eq("id", id).maybeSingle();
  if (!carta) return { ok: false, error: "No encontramos la carta" };
  if (!casillasPrueba().length) return { ok: false, error: "Falta MAIL_PRUEBA_A con las casillas de prueba" };
  const { asunto, html } = mailCarta(carta, `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/`);
  const fallos = await mandarPrueba({ tipo: "carta", asunto, html });
  return fallos ? { ok: false, error: `Fallaron ${fallos} envíos. Mirá el detalle en Mails y avisos.` } : { ok: true, mensaje: `Prueba enviada a ${casillasPrueba().length} casillas` };
}

export async function enviarCarta(id: string): Promise<Resultado> {
  await requireAdmin();
  const r = await enviarBroadcast(id);
  refrescar();
  return r.ok ? { ok: true, mensaje: `Carta enviada a ${r.destinatarios} ${r.destinatarios === 1 ? "persona" : "personas"}` } : { ok: false, error: r.error };
}

export async function actualizarBajas(): Promise<Resultado> {
  await requireAdmin();
  try {
    const n = await traerBajas();
    refrescar();
    return { ok: true, mensaje: n ? `${n} ${n === 1 ? "baja nueva" : "bajas nuevas"}` : "No hay bajas nuevas" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

// ───────── Serie automática (bienvenida, Carta I a los 5 días y las que siguen) ─────────

const refrescarSerie = () => revalidatePath("/admin/cartas/serie");

const schemaPaso = z.object({
  paso: z.coerce.number().int().min(0),
  asunto: z.string().trim().min(1, "Falta el asunto").max(120, "El asunto es muy largo"),
  titulo: z.string().trim().min(1, "Falta el título").max(120, "El título es muy largo"),
  cuerpo: z.string().trim().min(1, "Falta el texto").max(20000, "El texto es muy largo"),
  carta_web: z.union([z.literal(""), z.coerce.number().int().min(1).max(50)]),
  dias: z.coerce.number({ message: "Poné cuántos días" }).int("Los días van sin decimales").min(0, "Los días no pueden ser negativos").max(365, "Hasta 365 días"),
});

export async function guardarPaso(_prev: Resultado | null, form: FormData): Promise<Resultado | null> {
  const parsed = schemaPaso.safeParse(Object.fromEntries(["paso", "asunto", "titulo", "cuerpo", "carta_web", "dias"].map((k) => [k, String(form.get(k) ?? "")])));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { paso, carta_web, ...d } = parsed.data;
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from("serie_cartas")
    .update({ ...d, carta_web: carta_web === "" ? null : carta_web, updated_at: new Date().toISOString() })
    .eq("paso", paso)
    .select("paso")
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: "No encontramos ese paso" };
  refrescarSerie();
  return { ok: true, mensaje: "Paso guardado" };
}

export async function prenderPaso(paso: number, activa: boolean): Promise<Resultado> {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("serie_cartas").update({ activa, updated_at: new Date().toISOString() }).eq("paso", paso);
  if (error) return { ok: false, error: error.message };
  refrescarSerie();
  return { ok: true, mensaje: activa ? "Paso prendido: empieza a salir en la próxima hora (de 9 a 21)" : "Paso apagado: la serie espera en este paso" };
}

export async function agregarPaso(): Promise<Resultado> {
  const { supabase } = await requireAdmin();
  const { data: ultimo } = await supabase.from("serie_cartas").select("paso, carta_web").order("paso", { ascending: false }).limit(1).maybeSingle();
  const paso = (ultimo?.paso ?? -1) + 1;
  const carta = (ultimo?.carta_web ?? 0) + 1;
  const { error } = await supabase.from("serie_cartas").insert({
    paso,
    asunto: `Carta ${romano(carta)}`,
    titulo: `Carta ${romano(carta)}`,
    cuerpo: "Escribí acá unas líneas que inviten a abrir la carta en la web.",
    carta_web: carta,
    dias: 7,
    activa: false,
  });
  if (error) return { ok: false, error: error.message };
  refrescarSerie();
  return { ok: true, mensaje: `Paso ${paso} agregado (apagado)` };
}

/** Solo se puede borrar el último paso, y si todavía no le llegó a nadie. */
export async function borrarPaso(paso: number): Promise<Resultado> {
  const { supabase } = await requireAdmin();
  const { data: ultimo } = await supabase.from("serie_cartas").select("paso").order("paso", { ascending: false }).limit(1).maybeSingle();
  if (ultimo?.paso !== paso) return { ok: false, error: "Solo se puede eliminar el último paso" };
  const { count } = await supabase.from("serie_envios").select("paso", { count: "exact", head: true }).eq("paso", paso);
  if (count) return { ok: false, error: "Este paso ya le llegó a alguien: apagalo en vez de eliminarlo" };
  const { error } = await supabase.from("serie_cartas").delete().eq("paso", paso);
  if (error) return { ok: false, error: error.message };
  refrescarSerie();
  return { ok: true, mensaje: "Paso eliminado" };
}

export async function probarPaso(paso: number): Promise<Resultado> {
  const { supabase } = await requireAdmin();
  const { data: p } = await supabase.from("serie_cartas").select("asunto, titulo, cuerpo, carta_web").eq("paso", paso).maybeSingle();
  if (!p) return { ok: false, error: "No encontramos ese paso" };
  if (!casillasPrueba().length) return { ok: false, error: "Falta MAIL_PRUEBA_A con las casillas de prueba" };
  const { asunto, html } = mailDePaso(p, `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/`);
  const fallos = await mandarPrueba({ tipo: "carta", asunto, html });
  return fallos ? { ok: false, error: `Fallaron ${fallos} envíos. Mirá el detalle en Mails y avisos.` } : { ok: true, mensaje: `Prueba enviada a ${casillasPrueba().length} casillas` };
}
