"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Resultado } from "@/app/admin/actions";
import { requireAdmin } from "@/lib/auth";
import { traerBajas } from "@/lib/cartas";
import { mandarPrueba } from "@/lib/mails/envio";
import { mailCarta } from "@/lib/mails/plantillas";
import { casillasPrueba } from "@/lib/mails/remitentes";

export type ResultadoCarta = (Resultado & { id?: string }) | null;

const schema = z.object({
  id: z.union([z.literal(""), z.uuid()]),
  asunto: z.string().trim().min(1, "Falta el asunto").max(120, "El asunto es muy largo"),
  titulo: z.string().trim().min(1, "Falta el título").max(120, "El título es muy largo"),
  cuerpo: z.string().trim().min(1, "Falta el texto de la carta").max(20000, "La carta es muy larga"),
  /** Mes de la carta ("2027-01-01"): el día 1 sale por mail y el 5 aparece en la web. Vacío = sin mes. */
  mes: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-01$/, "Elegí el mes")]),
  numero: z.union([z.literal(""), z.coerce.number().int("El número va sin decimales").min(1, "El número empieza en 1").max(999)]),
});

const refrescar = () => revalidatePath("/admin/cartas");

export async function guardarCarta(_prev: ResultadoCarta, form: FormData): Promise<ResultadoCarta> {
  const parsed = schema.safeParse(Object.fromEntries(["id", "asunto", "titulo", "cuerpo", "mes", "numero"].map((k) => [k, String(form.get(k) ?? "")])));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { id, mes, numero, ...d } = parsed.data;
  const fila = { ...d, mes: mes || null, numero: numero === "" ? null : numero };
  const { supabase } = await requireAdmin();
  if (id) {
    const { data: antes } = await supabase.from("cartas").select("mes, numero, programada, estado").eq("id", id).maybeSingle();
    if (antes && (antes.programada || antes.estado !== "borrador") && ((antes.mes ?? null) !== fila.mes || (antes.numero ?? null) !== fila.numero))
      return { ok: false, error: "Para cambiar el mes o el número, primero desprogramala (si ya salió por mail, no se puede)" };
  }
  // Una carta ya enviada se puede corregir: el cambio se ve en la web (el mail ya salió).
  const r = id
    ? await supabase.from("cartas").update({ ...fila, updated_at: new Date().toISOString() }).eq("id", id).select("id, estado").maybeSingle()
    : await supabase.from("cartas").insert(fila).select("id, estado").single();
  if (r.error) return { ok: false, error: r.error.code === "23505" ? "Ya hay otra carta con ese mes o ese número" : r.error.message };
  if (!r.data) return { ok: false, error: "No encontramos la carta" };
  refrescar();
  return { ok: true, mensaje: r.data.estado === "enviada" ? "Guardada: el cambio se ve en la web (el mail ya había salido)" : "Carta guardada", id: r.data.id };
}

export async function borrarCarta(id: string): Promise<Resultado> {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("cartas").delete().eq("id", id).eq("estado", "borrador").eq("programada", false);
  if (error) return { ok: false, error: error.message };
  refrescar();
  return { ok: true, mensaje: "Borrador eliminado" };
}

/** Prueba a las casillas de prueba, desde el mismo remitente. En la prueba, "Darme de baja" lleva a la web. */
export async function probarCarta(id: string): Promise<Resultado> {
  const { supabase } = await requireAdmin();
  const { data: carta } = await supabase.from("cartas").select("asunto, titulo, cuerpo, mes, numero").eq("id", id).maybeSingle();
  if (!carta) return { ok: false, error: "No encontramos la carta" };
  if (!casillasPrueba().length) return { ok: false, error: "Falta MAIL_PRUEBA_A con las casillas de prueba" };
  const { asunto, html } = mailCarta(carta, `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/`);
  const fallos = await mandarPrueba({ tipo: "carta", asunto, html });
  return fallos ? { ok: false, error: `Fallaron ${fallos} envíos. Mirá el detalle en Mails y avisos.` } : { ok: true, mensaje: `Prueba enviada a ${casillasPrueba().length} casillas` };
}

/** Programar: la carta sale sola el día 1 de su mes a las 9 (o en la próxima hora si el mes ya empezó) y el 5 aparece en la web. */
export async function programarCarta(id: string, programada: boolean): Promise<Resultado> {
  const { supabase } = await requireAdmin();
  const { data: c } = await supabase.from("cartas").select("mes, numero, estado").eq("id", id).maybeSingle();
  if (!c) return { ok: false, error: "No encontramos la carta" };
  if (programada && (!c.mes || !c.numero)) return { ok: false, error: "Para programarla, elegí el mes y el número de la carta" };
  if (!programada && c.estado !== "borrador") return { ok: false, error: "Esta carta ya salió por mail: no se puede desprogramar" };
  const { error } = await supabase.from("cartas").update({ programada, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  refrescar();
  return { ok: true, mensaje: programada ? "Programada" : "Vuelve a borrador: no sale ni se ve en la web" };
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

