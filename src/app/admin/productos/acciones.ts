"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Resultado } from "@/app/admin/actions";
import { requireAdmin } from "@/lib/auth";
import { CATEGORIA_NUEVA, type TipoProducto } from "@/lib/categorias";
import { aPesos } from "@/lib/format";
import { MAX_FOTO_BYTES, MAX_FOTOS_EXTRA, MIME_FOTO, tipoRealFoto, urlFotoPublica } from "@/lib/fotos";
import { esHoja, nombreVariante } from "@/lib/hojas";

/** Resultado con el id de lo que se creó (para ofrecer el paso siguiente, ej. cargar su primera tanda). */
export type ResultadoAlta = (Resultado & { id?: string }) | null;

type Supa = Awaited<ReturnType<typeof requireAdmin>>["supabase"];

const ok = (mensaje?: string, id?: string) => ({ ok: true as const, mensaje, id });
const fallo = (error: string) => ({ ok: false as const, error });
const primerError = (e: z.ZodError) => e.issues[0]?.message ?? "Datos inválidos";

const texto = (form: FormData, k: string) => String(form.get(k) ?? "").trim();
const opcional = (max: number, msg: string) =>
  z
    .string()
    .trim()
    .max(max, msg)
    .transform((v) => v || null);

/** "Biblia Jardín" → "biblia-jardin" */
function aSlug(nombre: string) {
  return (
    nombre
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50) || "producto"
  );
}

/** Slug libre en la tabla: "biblia-jardin", y si ya existe "biblia-jardin-2", "-3"… */
async function slugLibre(supabase: Supa, tabla: "productos" | "packs", nombre: string) {
  const base = aSlug(nombre);
  const { data } = await supabase.from(tabla).select("slug").like("slug", `${base}%`);
  const usados = new Set((data ?? []).map((r) => r.slug as string));
  if (!usados.has(base)) return base;
  for (let n = 2; ; n++) if (!usados.has(`${base}-${n}`)) return `${base}-${n}`;
}

// ───────────── Fotos ─────────────

/**
 * Sube la foto del formulario (campo "foto") al bucket público "productos".
 * Devuelve el path guardado, null si no vino foto, o un error legible.
 */
async function subirFoto(supabase: Supa, form: FormData, carpeta: "productos" | "packs", slug: string) {
  const archivo = form.get("foto");
  if (!(archivo instanceof File) || archivo.size === 0) return { path: null };
  if (archivo.size > MAX_FOTO_BYTES) return { error: "La foto pesa más de 5 MB" };
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const ext = tipoRealFoto(bytes);
  if (!ext) return { error: "La foto tiene que ser JPG, PNG o WebP" };
  const path = `${carpeta}/${slug}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage
    .from("productos")
    .upload(path, bytes, { contentType: MIME_FOTO[ext], cacheControl: "31536000", upsert: false });
  if (error) return { error: `No se pudo subir la foto: ${error.message}` };
  return { path };
}

/** Borra una foto vieja del bucket (solo las que subimos nosotros). Si falla no corta nada. */
async function borrarFoto(supabase: Supa, path: string | null | undefined) {
  if (!path || !/^(productos|packs)\/[a-z0-9-]+\.(jpg|png|webp)$/.test(path)) return;
  await supabase.storage.from("productos").remove([path]);
}

function refrescar() {
  revalidatePath("/admin", "layout");
}

// ───────────── Productos ─────────────

const camposProducto = {
  nombre: z.string().trim().min(2, "Falta el nombre").max(60, "El nombre es muy largo"),
  verbo: opcional(30, "El verbo puede tener hasta 30 letras"),
  descripcion: opcional(300, "La descripción puede tener hasta 300 letras"),
};

/** Texto de varias líneas: sin espacios de más ni renglones vacíos. */
const renglones = (v: string) =>
  v
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");

const fichaSchema = z.object({
  frase: z.string().transform(renglones).pipe(z.string().max(600, "La frase de la ficha puede tener hasta 600 letras")),
  medidas: z.string().transform(renglones).pipe(z.string().max(200, "Las medidas pueden tener hasta 200 letras")),
});

/** Frase y medidas de la ficha: solo vienen en el formulario de las Biblias. Sin esos campos no se tocan. */
function leerFicha(form: FormData): { ok: true; datos: { frase?: string | null; medidas?: string | null } } | { ok: false; error: string } {
  if (!form.has("frase") && !form.has("medidas")) return { ok: true, datos: {} };
  const parsed = fichaSchema.safeParse({ frase: String(form.get("frase") ?? ""), medidas: String(form.get("medidas") ?? "") });
  if (!parsed.success) return { ok: false, error: primerError(parsed.error) };
  return { ok: true, datos: { frase: parsed.data.frase || null, medidas: parsed.data.medidas || null } };
}

const nuevoProductoSchema = z.object({
  ...camposProducto,
  categoria: z.string().trim().min(1, "Elegí una categoría"),
  categoria_nueva: opcional(40, "El nombre de la categoría es muy largo"),
  diseno: opcional(40, "El diseño es muy largo"),
  color: opcional(30, "Color inválido"),
  hoja: z.enum(["rayado", "liso"]).nullable(),
  precio: z.number().int().positive("Falta el precio"),
  precio_anterior: z.number().int().positive().nullable(),
  etiqueta: opcional(30, "La etiqueta puede tener hasta 30 letras"),
  activo: z.boolean(),
});

/** De lo elegido en "Categoría" salen el tipo y la categoría del producto. Una categoría nueva se crea acá; si ya existía, se reusa. */
async function resolverCategoria(
  supabase: Supa,
  elegida: string,
  nueva: string | null,
): Promise<{ tipo: TipoProducto; categoria: string | null } | { error: string }> {
  if (elegida === "biblia" || elegida === "journal") return { tipo: elegida, categoria: null };
  if (elegida !== CATEGORIA_NUEVA) {
    const { data } = await supabase.from("categorias").select("slug").eq("slug", elegida).maybeSingle();
    return data ? { tipo: "otro", categoria: data.slug } : { error: "Esa categoría ya no existe" };
  }
  if (!nueva) return { error: "Escribí el nombre de la categoría nueva" };
  const slug = aSlug(nueva);
  if (/^biblias?$/.test(slug)) return { tipo: "biblia", categoria: null };
  if (/^journals?$/.test(slug)) return { tipo: "journal", categoria: null };
  const { data: existente } = await supabase.from("categorias").select("slug").eq("slug", slug).maybeSingle();
  if (existente) return { tipo: "otro", categoria: slug };
  const { data: ultima } = await supabase.from("categorias").select("orden").order("orden", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("categorias").insert({ slug, nombre: nueva, orden: (ultima?.orden ?? 0) + 1 });
  return error ? { error: error.message } : { tipo: "otro", categoria: slug };
}

/** Alta de un producto con su foto. Queda con stock 0 hasta que se cargue su primera tanda. */
export async function crearProducto(_prev: ResultadoAlta, form: FormData): Promise<ResultadoAlta> {
  const parsed = nuevoProductoSchema.safeParse({
    nombre: texto(form, "nombre"),
    categoria: texto(form, "categoria"),
    categoria_nueva: texto(form, "categoria_nueva"),
    diseno: texto(form, "diseno"),
    color: texto(form, "color"),
    hoja: esHoja(texto(form, "hoja")) ? texto(form, "hoja") : null,
    precio: aPesos(form.get("precio")) ?? 0,
    precio_anterior: aPesos(form.get("precio_anterior")),
    etiqueta: texto(form, "etiqueta"),
    descripcion: texto(form, "descripcion"),
    verbo: texto(form, "verbo"),
    activo: form.get("activo") === "on",
  });
  if (!parsed.success) return fallo(primerError(parsed.error));
  const d = parsed.data;
  const ficha = leerFicha(form);
  if (!ficha.ok) return fallo(ficha.error);

  const { supabase } = await requireAdmin();
  const destino = await resolverCategoria(supabase, d.categoria, d.categoria_nueva);
  if ("error" in destino) return fallo(destino.error);
  if (destino.tipo !== "otro" && !d.diseno) return fallo("Falta el diseño");
  const diseno = d.diseno ?? d.nombre;

  // El color solo aplica a Biblias y Journals; el nombre lo lleva al final para que se vea en pedidos, mails y etiquetas.
  let color: { id: string; nombre: string } | null = null;
  if (destino.tipo !== "otro" && d.color) {
    const { data } = await supabase.from("colores").select("id, nombre").eq("id", d.color).maybeSingle();
    if (!data) return fallo("Ese color no existe");
    color = data;
  }
  // Las hojas (rayado / liso) solo aplican a los journals con color.
  const hoja = destino.tipo === "journal" && color ? d.hoja : null;
  const nombre = color ? nombreVariante(d.nombre.split(" · ")[0], color.nombre, hoja) : d.nombre;

  // La web une cada producto con su par (Biblia ↔ Journal) y con sus fotos por tipo + diseño + color (+ hojas): no puede repetirse.
  let repetidos = supabase.from("productos").select("nombre").eq("tipo", destino.tipo).ilike("diseno", diseno.replace(/[\\%_]/g, "\\$&"));
  if (destino.categoria) repetidos = repetidos.eq("categoria", destino.categoria);
  if (color) repetidos = repetidos.eq("color", color.id);
  if (hoja) repetidos = repetidos.eq("hoja", hoja);
  const { data: mismos } = await repetidos;
  if (mismos?.length) return fallo(`Ya existe ${mismos[0].nombre} con el diseño ${diseno}`);

  const slug = await slugLibre(supabase, "productos", nombre);
  const foto = await subirFoto(supabase, form, "productos", slug);
  if ("error" in foto) return fallo(foto.error as string);

  const { data: ultimo } = await supabase.from("productos").select("orden").order("orden", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await supabase
    .from("productos")
    .insert({
      slug,
      nombre,
      tipo: destino.tipo,
      ...(color ? { color: color.id } : {}),
      ...(hoja ? { hoja } : {}),
      ...(destino.categoria ? { categoria: destino.categoria } : {}),
      diseno,
      precio: d.precio,
      precio_anterior: d.precio_anterior && d.precio_anterior > d.precio ? d.precio_anterior : null,
      etiqueta: d.etiqueta,
      descripcion: d.descripcion,
      verbo: d.verbo ? d.verbo.toUpperCase() : null,
      ...(destino.tipo === "biblia" ? ficha.datos : {}),
      foto_path: foto.path,
      activo: d.activo,
      orden: (ultimo?.orden ?? 0) + 1,
    })
    .select("id")
    .single();
  if (error) {
    await borrarFoto(supabase, foto.path);
    return fallo(error.message);
  }
  refrescar();
  return ok(`${d.nombre} creado`, data.id);
}

const editarProductoSchema = z.object({ id: z.uuid("Producto inválido"), ...camposProducto });

/** Edita los textos y la foto de un producto (precio, etiqueta y "en web" se guardan desde la tabla). */
export async function editarProducto(_prev: ResultadoAlta, form: FormData): Promise<ResultadoAlta> {
  const parsed = editarProductoSchema.safeParse({
    id: texto(form, "id"),
    nombre: texto(form, "nombre"),
    descripcion: texto(form, "descripcion"),
    verbo: texto(form, "verbo"),
  });
  if (!parsed.success) return fallo(primerError(parsed.error));
  const d = parsed.data;
  const ficha = leerFicha(form);
  if (!ficha.ok) return fallo(ficha.error);

  const { supabase } = await requireAdmin();
  const { data: actual, error: e1 } = await supabase.from("productos").select("slug, foto_path").eq("id", d.id).single();
  if (e1 || !actual) return fallo("No encontramos el producto");

  // Con color, el nombre termina siempre en su color (y en sus hojas): así se ve en pedidos, mails y etiquetas.
  const { data: variante } = await supabase.from("productos").select("color:colores(nombre)").eq("id", d.id).maybeSingle();
  const color = (variante?.color as unknown as { nombre: string } | null | undefined)?.nombre;
  // Aparte: sin la migración 0019 no hay hojas.
  const { data: conHoja } = await supabase.from("productos").select("hoja").eq("id", d.id).maybeSingle();
  const hoja = esHoja(conHoja?.hoja) ? conHoja.hoja : null;
  const nombre = color ? nombreVariante(d.nombre.split(" · ")[0], color, hoja) : d.nombre;

  const foto = await subirFoto(supabase, form, "productos", actual.slug);
  if ("error" in foto) return fallo(foto.error as string);
  const quitar = form.get("quitar_foto") === "on";
  const foto_path = foto.path ?? (quitar ? null : actual.foto_path);

  const { error } = await supabase
    .from("productos")
    .update({ nombre, descripcion: d.descripcion, verbo: d.verbo ? d.verbo.toUpperCase() : null, ...ficha.datos, foto_path })
    .eq("id", d.id);
  if (error) {
    await borrarFoto(supabase, foto.path);
    return fallo(error.message);
  }
  if (foto_path !== actual.foto_path) await borrarFoto(supabase, actual.foto_path);
  refrescar();
  return ok("Producto guardado", d.id);
}

// ───────────── Fotos extra de un producto (galería de la ficha) ─────────────
// Se suben de a una (cada foto ya viene achicada del navegador y Next corta los envíos de más de ~1 MB).

const PATH_FOTO = /^productos\/[a-z0-9-]+\.(jpg|png|webp)$/;

export type FotoExtra = { path: string; url: string };
export type ResultadoFotos = { ok: true; fotos: FotoExtra[]; mensaje?: string } | { ok: false; error: string };

const conUrls = (paths: string[]): FotoExtra[] => paths.map((path) => ({ path, url: urlFotoPublica(path) as string }));

async function fotosExtraDe(supabase: Supa, id: string) {
  const { data, error } = await supabase.from("productos").select("slug, fotos_extra").eq("id", id).single();
  if (error || !data) return { error: error?.message.includes("fotos_extra") ? "Falta correr la migración 0016 en Supabase" : "No encontramos el producto" };
  return { slug: data.slug as string, fotos: ((data.fotos_extra as string[] | null) ?? []).filter((p) => PATH_FOTO.test(p)) };
}

/** Suma una foto al final de la galería del producto (campo "foto", ya achicada). */
export async function agregarFotoExtra(form: FormData): Promise<ResultadoFotos> {
  const id = texto(form, "id");
  if (!z.uuid().safeParse(id).success) return fallo("Producto inválido");
  const { supabase } = await requireAdmin();
  const actual = await fotosExtraDe(supabase, id);
  if ("error" in actual) return fallo(actual.error as string);
  if (actual.fotos.length >= MAX_FOTOS_EXTRA) return fallo(`Hasta ${MAX_FOTOS_EXTRA} fotos extra por producto`);
  const foto = await subirFoto(supabase, form, "productos", `${actual.slug}-extra`);
  if ("error" in foto) return fallo(foto.error as string);
  if (!foto.path) return fallo("No llegó ninguna foto");
  const fotos = [...actual.fotos, foto.path];
  const { error } = await supabase.from("productos").update({ fotos_extra: fotos }).eq("id", id);
  if (error) {
    await borrarFoto(supabase, foto.path);
    return fallo(error.message);
  }
  refrescar();
  return { ok: true, fotos: conUrls(fotos), mensaje: "Foto agregada" };
}

/** Quita una foto de la galería y la borra del bucket. */
export async function quitarFotoExtra(id: string, path: string): Promise<ResultadoFotos> {
  if (!z.uuid().safeParse(id).success || !PATH_FOTO.test(path)) return fallo("Foto inválida");
  const { supabase } = await requireAdmin();
  const actual = await fotosExtraDe(supabase, id);
  if ("error" in actual) return fallo(actual.error as string);
  if (!actual.fotos.includes(path)) return { ok: true, fotos: conUrls(actual.fotos) };
  const fotos = actual.fotos.filter((p) => p !== path);
  const { error } = await supabase.from("productos").update({ fotos_extra: fotos }).eq("id", id);
  if (error) return fallo(error.message);
  await borrarFoto(supabase, path);
  refrescar();
  return { ok: true, fotos: conUrls(fotos), mensaje: "Foto quitada" };
}

/** Mueve una foto un lugar antes (-1) o después (+1) en la galería. */
export async function moverFotoExtra(id: string, path: string, hacia: -1 | 1): Promise<ResultadoFotos> {
  if (!z.uuid().safeParse(id).success || !PATH_FOTO.test(path) || (hacia !== -1 && hacia !== 1)) return fallo("Foto inválida");
  const { supabase } = await requireAdmin();
  const actual = await fotosExtraDe(supabase, id);
  if ("error" in actual) return fallo(actual.error as string);
  const fotos = [...actual.fotos];
  const i = fotos.indexOf(path);
  const j = i + hacia;
  if (i < 0 || j < 0 || j >= fotos.length) return { ok: true, fotos: conUrls(fotos) };
  [fotos[i], fotos[j]] = [fotos[j], fotos[i]];
  const { error } = await supabase.from("productos").update({ fotos_extra: fotos }).eq("id", id);
  if (error) return fallo(error.message);
  refrescar();
  return { ok: true, fotos: conUrls(fotos) };
}

// ───────────── Packs ─────────────

const packSchema = z.object({
  id: z.union([z.literal(""), z.uuid()]),
  nombre: z.string().trim().min(2, "Falta el nombre del pack").max(60, "El nombre es muy largo"),
  descripcion: opcional(300, "La descripción puede tener hasta 300 letras"),
  precio: z.number().int().positive("Falta el precio del pack"),
  precio_anterior: z.number().int().positive().nullable(),
  etiqueta: opcional(30, "La etiqueta puede tener hasta 30 letras"),
  activo: z.boolean(),
  orden: z.number().int().min(0).max(9999),
  items: z
    .array(z.object({ producto_id: z.uuid(), cantidad: z.number().int().min(1).max(20) }))
    .min(1, "Elegí al menos un producto para el pack")
    .max(20),
});

function leerItems(form: FormData) {
  try {
    const v = JSON.parse(texto(form, "items") || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** Crea o edita un pack (precio propio, su stock sale del de sus productos). */
export async function guardarPack(_prev: ResultadoAlta, form: FormData): Promise<ResultadoAlta> {
  const parsed = packSchema.safeParse({
    id: texto(form, "id"),
    nombre: texto(form, "nombre"),
    descripcion: texto(form, "descripcion"),
    precio: aPesos(form.get("precio")) ?? 0,
    precio_anterior: aPesos(form.get("precio_anterior")),
    etiqueta: texto(form, "etiqueta"),
    activo: form.get("activo") === "on",
    orden: aPesos(form.get("orden")) ?? 0,
    items: leerItems(form),
  });
  if (!parsed.success) return fallo(primerError(parsed.error));
  const { id, items, ...d } = parsed.data;
  if (new Set(items.map((i) => i.producto_id)).size !== items.length) return fallo("Hay un producto repetido en el pack");

  const { supabase } = await requireAdmin();
  const { data: prods } = await supabase.from("productos").select("id").in("id", items.map((i) => i.producto_id));
  if ((prods ?? []).length !== items.length) return fallo("Algún producto del pack ya no existe");

  const anterior = id ? await supabase.from("packs").select("slug, foto_path").eq("id", id).single() : null;
  if (anterior && (anterior.error || !anterior.data)) return fallo("No encontramos el pack");
  const slug = anterior?.data?.slug ?? (await slugLibre(supabase, "packs", d.nombre));

  const foto = await subirFoto(supabase, form, "packs", slug);
  if ("error" in foto) return fallo(foto.error as string);
  const fotoVieja = anterior?.data?.foto_path ?? null;
  const foto_path = foto.path ?? (form.get("quitar_foto") === "on" ? null : fotoVieja);

  const fila = { ...d, precio_anterior: d.precio_anterior && d.precio_anterior > d.precio ? d.precio_anterior : null, foto_path };
  let packId = id;
  if (id) {
    const { error } = await supabase.from("packs").update(fila).eq("id", id);
    if (error) {
      await borrarFoto(supabase, foto.path);
      return fallo(error.message);
    }
  } else {
    const { data, error } = await supabase.from("packs").insert({ ...fila, slug }).select("id").single();
    if (error) {
      await borrarFoto(supabase, foto.path);
      return fallo(error.message);
    }
    packId = data.id;
  }

  // Reemplaza lo que incluye. Si el alta falla, vuelve a dejar lo que tenía.
  const { data: previos } = await supabase.from("pack_items").select("producto_id, cantidad").eq("pack_id", packId);
  const { error: eBorrar } = await supabase.from("pack_items").delete().eq("pack_id", packId);
  if (eBorrar) return fallo(eBorrar.message);
  const { error: eItems } = await supabase.from("pack_items").insert(items.map((i) => ({ ...i, pack_id: packId })));
  if (eItems) {
    if (previos?.length) await supabase.from("pack_items").insert(previos.map((i) => ({ ...i, pack_id: packId })));
    return fallo(eItems.message);
  }

  if (foto_path !== fotoVieja) await borrarFoto(supabase, fotoVieja);
  refrescar();
  return ok(id ? "Pack guardado" : `${d.nombre} creado`, packId);
}

/** Borra un pack. Si ya se vendió alguno, lo deja inactivo (el historial de pedidos lo necesita). */
export async function borrarPack(id: string): Promise<Resultado> {
  if (!z.uuid().safeParse(id).success) return fallo("Pack inválido");
  const { supabase } = await requireAdmin();
  const { data: pack } = await supabase.from("packs").select("foto_path").eq("id", id).single();
  const { error } = await supabase.from("packs").delete().eq("id", id);
  if (error) {
    if (error.code !== "23503") return fallo(error.message);
    const { error: e2 } = await supabase.from("packs").update({ activo: false }).eq("id", id);
    if (e2) return fallo(e2.message);
    refrescar();
    return ok("Ya tiene pedidos: lo dejamos inactivo para no perder el historial");
  }
  await borrarFoto(supabase, pack?.foto_path);
  refrescar();
  return ok("Pack borrado");
}
