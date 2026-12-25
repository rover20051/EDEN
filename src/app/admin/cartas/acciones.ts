"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Resultado } from "@/app/admin/actions";
import { requireAdmin } from "@/lib/auth";
import { mandarCartaAhora } from "@/lib/carta-del-mes";
import { faltaColumnaFoto, faltaColumnaHora, instanteArgentina, mesArgentina } from "@/lib/carta-formato";
import { MAX_FOTO_BYTES, MIME_FOTO, tipoRealFoto } from "@/lib/fotos";
import { traerBajas } from "@/lib/cartas";
import { fechaHora } from "@/lib/format";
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
  /** Mes de la carta ("2027-01-01"). Puede haber varias en el mismo mes. Vacío = sin mes. Al programarla toma el del día que sale. */
  mes: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-01$/, "Elegí el mes")]),
  numero: z.union([z.literal(""), z.coerce.number().int("El número va sin decimales").min(1, "El número empieza en 1").max(999)]),
  /** Lo que va debajo de la foto (como «Jardín, Edén / Colección I · De regreso al jardín»). Vacío = el de siempre. */
  epigrafe: z.string().trim().max(200, "El epígrafe es muy largo"),
});

type Supa = Awaited<ReturnType<typeof requireAdmin>>["supabase"];
const RUTA_FOTO = /^cartas\/[a-z0-9-]+\.(jpg|png|webp)$/;
const SIN_MIGRACION = "Para guardar la foto y el epígrafe falta correr la migración 0026_carta_foto.sql en Supabase";
const SIN_HORA = "Para elegir el día y la hora falta correr la migración 0029_carta_fecha_y_hora.sql en Supabase";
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

/**
 * Deja la carta programada para un instante. El mes de la carta (el que se lee en el mail y en la web) pasa a ser el de
 * ese día. Solo si todavía no salió. Devuelve el error, o null si quedó.
 */
async function ponerHora(supabase: Supa, id: string, sale: Date, webAlSalir: boolean): Promise<string | null> {
  const { data: c } = await supabase.from("cartas").select("numero, estado").eq("id", id).maybeSingle();
  if (!c) return "No encontramos la carta";
  if (c.estado !== "borrador") return "Esta carta ya salió por mail";
  if (!c.numero) return "Primero ponele el número a la carta y guardala";
  const { data, error } = await supabase
    .from("cartas")
    .update({ programada: true, sale_at: sale.toISOString(), web_al_salir: webAlSalir, mes: mesArgentina(sale), updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("estado", "borrador")
    .select("id")
    .maybeSingle();
  if (error) return faltaColumnaHora(error) ? SIN_HORA : error.code === "23505" ? SIN_VARIAS : error.message;
  return data ? null : "Esta carta ya salió por mail";
}

/** Programar (o cambiar el horario): sale sola por mail a todos el día y la hora elegidos, de Buenos Aires. */
export async function programarCarta(id: string, dia: string, hora: string): Promise<Resultado> {
  const { supabase } = await requireAdmin();
  const sale = instanteArgentina(String(dia), String(hora));
  if (!sale) return { ok: false, error: "Elegí el día y la hora" };
  if (sale.getTime() <= Date.now()) return { ok: false, error: "Ese horario ya pasó: elegí otro o tocá «Mandar ahora»" };
  if (sale.getTime() > Date.now() + 366 * 24 * 60 * 60 * 1000) return { ok: false, error: "Elegí un día dentro del próximo año" };
  // La vista previa usa la base real: programar ahí haría salir la carta de verdad desde la tienda publicada.
  if (esVistaPrevia()) return { ok: false, error: "En la vista previa no se programan cartas: saldrían de verdad" };
  const error = await ponerHora(supabase, id, sale, false);
  if (error) return { ok: false, error };
  refrescar();
  return { ok: true, mensaje: `Programada: sale el ${fechaHora(sale)}` };
}

/** Vuelve a borrador: no sale. Solo si todavía no salió. */
export async function desprogramarCarta(id: string): Promise<Resultado> {
  const { supabase } = await requireAdmin();
  const sacar = (d: Record<string, unknown>) => supabase.from("cartas").update({ ...d, programada: false, updated_at: new Date().toISOString() }).eq("id", id).eq("estado", "borrador").select("id").maybeSingle();
  let r = await sacar({ sale_at: null, web_al_salir: false });
  if (faltaColumnaHora(r.error)) r = await sacar({});
  if (r.error) return { ok: false, error: r.error.message };
  if (!r.data) return { ok: false, error: "Esta carta ya salió por mail: no se puede desprogramar" };
  refrescar();
  return { ok: true, mensaje: "Vuelve a borrador: no sale ni se ve en la web" };
}

/** Mandar ahora: sale por mail a todos en el momento y se ve en la web, sin esperar al día 5. */
export async function mandarAhora(id: string): Promise<Resultado> {
  const { supabase } = await requireAdmin();
  if (esVistaPrevia()) return { ok: false, error: "En la vista previa no se mandan cartas: saldrían de verdad" };
  const error = await ponerHora(supabase, id, new Date(), true);
  if (error) return { ok: false, error };
  const envio = await mandarCartaAhora(id);
  if (!envio.ok) {
    // Si seguro que no salió, vuelve a borrador para que no salga sola más tarde. Si quedó «enviando» o ya salió, no se toca.
    await supabase.from("cartas").update({ programada: false, sale_at: null, web_al_salir: false }).eq("id", id).eq("estado", "borrador");
    refrescar();
    return { ok: false, error: envio.error };
  }
  refrescar();
  return { ok: true, mensaje: `Salió por mail a ${envio.destinatarios} ${envio.destinatarios === 1 ? "persona" : "personas"}. En la web aparece en unos minutos` };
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

