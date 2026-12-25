"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Resultado } from "@/app/admin/actions";
import { requireAdmin } from "@/lib/auth";
import { faltaColumnaFoto, mesArgentina, nombreMes } from "@/lib/carta-formato";
import { MAX_FOTO_BYTES, MIME_FOTO, tipoRealFoto } from "@/lib/fotos";
import { traerBajas } from "@/lib/cartas";
import { mandarPrueba } from "@/lib/mails/envio";
import { type DatosCarta, mailCarta } from "@/lib/mails/plantillas";
import { casillasPrueba } from "@/lib/mails/remitentes";
import { esVistaPrevia } from "@/lib/vista-previa";

export type ResultadoCarta = (Resultado & { id?: string }) | null;

const schema = z.object({
  id: z.union([z.literal(""), z.uuid()]),
  asunto: z.string().trim().min(1, "Falta el asunto").max(120, "El asunto es muy largo"),
  titulo: z.string().trim().min(1, "Falta el título").max(120, "El título es muy largo"),
  cuerpo: z.string().trim().min(1, "Falta el texto de la carta").max(20000, "La carta es muy larga"),
  /** Mes de la carta ("2027-01-01"). Puede haber varias en el mismo mes. Vacío = sin mes. */
  mes: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-01$/, "Elegí el mes")]),
  numero: z.union([z.literal(""), z.coerce.number().int("El número va sin decimales").min(1, "El número empieza en 1").max(999)]),
  /** Lo que va debajo de la foto (como «Jardín, Edén / Colección I · De regreso al jardín»). Vacío = el de siempre. */
  epigrafe: z.string().trim().max(200, "El epígrafe es muy largo"),
});

type Supa = Awaited<ReturnType<typeof requireAdmin>>["supabase"];
const RUTA_FOTO = /^cartas\/[a-z0-9-]+\.(jpg|png|webp)$/;
const SIN_MIGRACION = "Para guardar la foto y el epígrafe falta correr la migración 0026_carta_foto.sql en Supabase";
const SIN_VARIAS = "Para tener varias cartas en el mismo mes falta correr la migración 0028_varias_cartas_por_mes.sql en Supabase";

/** Sube la foto de la carta (campo "foto") al bucket "productos", carpeta cartas/. */
async function subirFotoCarta(supabase: Supa, form: FormData, numero: number | null) {
  const archivo = form.get("foto");
  if (!(archivo instanceof File) || archivo.size === 0) return { path: null };
  if (archivo.size > MAX_FOTO_BYTES) return { error: "La foto pesa más de 5 MB" };
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const ext = tipoRealFoto(bytes);
  if (!ext) return { error: "La foto tiene que ser JPG, PNG o WebP" };
  const path = `cartas/carta-${numero ?? "sin-numero"}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from("productos").upload(path, bytes, { contentType: MIME_FOTO[ext], cacheControl: "31536000", upsert: false });
  if (error) return { error: `No se pudo subir la foto: ${error.message}` };
  return { path };
}

/** Borra una foto vieja de carta. Si falla no corta nada. */
async function borrarFotoCarta(supabase: Supa, path: string | null | undefined) {
  if (path && RUTA_FOTO.test(path)) await supabase.storage.from("productos").remove([path]);
}

const refrescar = () => revalidatePath("/admin/cartas");

export async function guardarCarta(_prev: ResultadoCarta, form: FormData): Promise<ResultadoCarta> {
  const parsed = schema.safeParse(Object.fromEntries(["id", "asunto", "titulo", "cuerpo", "mes", "numero", "epigrafe"].map((k) => [k, String(form.get(k) ?? "")])));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const { id, mes, numero, epigrafe, ...d } = parsed.data;
  const fila: Record<string, unknown> = { ...d, mes: mes || null, numero: numero === "" ? null : numero };
  const { supabase } = await requireAdmin();
  const archivo = form.get("foto");
  const quitar = Boolean(form.get("quitar_foto"));
  const pideFoto = Boolean(epigrafe || quitar || (archivo instanceof File && archivo.size > 0));
  // ¿La base ya tiene foto_path y epigrafe (migración 0026)? Sin ellas, la carta se guarda igual si no se usaron.
  let columnas = true;
  let fotoAntes: string | null = null;
  if (id) {
    const leer = (cols: string) => supabase.from("cartas").select(cols).eq("id", id).maybeSingle();
    const primero = await leer("mes, numero, programada, estado, foto_path");
    columnas = !faltaColumnaFoto(primero.error);
    const antes = (columnas ? primero.data : (await leer("mes, numero, programada, estado")).data) as unknown as {
      mes: string | null;
      numero: number | null;
      programada: boolean;
      estado: string;
      foto_path?: string | null;
    } | null;
    if (antes && (antes.programada || antes.estado !== "borrador") && ((antes.mes ?? null) !== fila.mes || (antes.numero ?? null) !== fila.numero))
      return { ok: false, error: "Para cambiar el mes o el número, primero desprogramala (si ya salió por mail, no se puede)" };
    fotoAntes = antes?.foto_path ?? null;
  } else columnas = !faltaColumnaFoto((await supabase.from("cartas").select("foto_path").limit(1)).error);
  if (!columnas && pideFoto) return { ok: false, error: SIN_MIGRACION };

  const subida = columnas ? await subirFotoCarta(supabase, form, typeof fila.numero === "number" ? fila.numero : null) : { path: null };
  if ("error" in subida) return { ok: false, error: subida.error ?? "No se pudo subir la foto" };
  if (columnas) {
    fila.epigrafe = epigrafe || null;
    if (subida.path) fila.foto_path = subida.path;
    else if (quitar) fila.foto_path = null;
  }
  // Una carta ya enviada se puede corregir: el cambio se ve en la web (el mail ya salió).
  const r = id
    ? await supabase.from("cartas").update({ ...fila, updated_at: new Date().toISOString() }).eq("id", id).select("id, estado").maybeSingle()
    : await supabase.from("cartas").insert(fila).select("id, estado").single();
  if (r.error) {
    if (subida.path) await borrarFotoCarta(supabase, subida.path);
    return { ok: false, error: r.error.code === "23505" ? (r.error.message.includes("cartas_mes_key") ? SIN_VARIAS : "Ya hay otra carta con ese número") : r.error.message };
  }
  if (!r.data) return { ok: false, error: "No encontramos la carta" };
  // La foto anterior ya no la usa nadie (las rutas no se reusan).
  if (fotoAntes && (subida.path || quitar)) await borrarFotoCarta(supabase, fotoAntes);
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
  const leer = (cols: string) => supabase.from("cartas").select(cols).eq("id", id).maybeSingle();
  const primero = await leer("asunto, titulo, cuerpo, mes, numero, foto_path, epigrafe");
  const carta = (faltaColumnaFoto(primero.error) ? (await leer("asunto, titulo, cuerpo, mes, numero")).data : primero.data) as unknown as DatosCarta | null;
  if (!carta) return { ok: false, error: "No encontramos la carta" };
  if (!casillasPrueba().length) return { ok: false, error: "Falta MAIL_PRUEBA_A con las casillas de prueba" };
  const { asunto, html } = mailCarta(carta, `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/`);
  const fallos = await mandarPrueba({ tipo: "carta", asunto, html });
  return fallos ? { ok: false, error: `Fallaron ${fallos} envíos. Mirá el detalle en Mails y avisos.` } : { ok: true, mensaje: `Prueba enviada a ${casillasPrueba().length} casillas` };
}

/** Programar: la carta sale sola el día 1 de su mes a las 9, o en la próxima hora (entre las 9 y las 21) si el mes ya empezó. */
export async function programarCarta(id: string, programada: boolean): Promise<Resultado> {
  const { supabase } = await requireAdmin();
  const { data: c } = await supabase.from("cartas").select("mes, numero, estado").eq("id", id).maybeSingle();
  if (!c) return { ok: false, error: "No encontramos la carta" };
  if (programada && (!c.mes || !c.numero)) return { ok: false, error: "Para programarla, elegí el mes y el número de la carta" };
  // El cron solo mira el mes en curso: una carta de un mes que ya pasó no saldría nunca.
  if (programada && c.estado === "borrador" && c.mes < mesArgentina()) return { ok: false, error: `${nombreMes(c.mes)} ya pasó: para mandarla, elegí ${nombreMes(mesArgentina())} y guardá la carta` };
  // La vista previa usa la base real: programar ahí haría salir la carta de verdad desde la tienda publicada.
  if (programada && esVistaPrevia()) return { ok: false, error: "En la vista previa no se programan cartas: saldrían de verdad" };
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

