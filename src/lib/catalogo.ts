import "server-only";
import { categoriasDeProductos, type Categoria, type TipoProducto } from "@/lib/categorias";
import { urlFotoPublica, urlFotoTienda } from "@/lib/fotos";
import { supabaseServidor } from "@/lib/supabase/servidor";
import { MAXIMO_POR_PERSONA } from "@/lib/pack";
import { esHoja } from "@/lib/hojas";
import { normalizarWhatsApp } from "@/lib/telefono";

export type ProductoPublico = {
  slug: string;
  nombre: string;
  tipo: TipoProducto;
  /** Solo en tipo "otro": la web arma una fila por categoría. */
  categoria: Categoria | null;
  diseno: string;
  /** Color de esta variante (id de `colores`). null: sin colores, o sin la migración 0015. */
  color: string | null;
  /** Journals: "rayado" o "liso" (cada uno es su propio producto). null: sin hojas, o sin la migración 0019. */
  hoja: "rayado" | "liso" | null;
  precio: number;
  precio_anterior: number | null;
  etiqueta: string | null;
  descripcion: string | null;
  verbo: string | null;
  /** Foto subida desde el back office (null = la web usa sus fotos de siempre). */
  foto_url: string | null;
  /** Fotos extra para la galería de la ficha, en orden. Falta sin la migración 0016. */
  fotos?: string[];
  /** Ficha de la Biblia: frase debajo del nombre y medidas (una por línea). Faltan si no corrió la migración 0012. */
  frase?: string | null;
  medidas?: string | null;
  activo: boolean;
  stock: number;
};

/** Pack: precio propio, sin stock propio (alcanza mientras alcancen sus productos). En el carrito se identifica como "pack:<slug>". */
export type PackPublico = {
  slug: string;
  nombre: string;
  descripcion: string | null;
  precio: number;
  precio_anterior: number | null;
  etiqueta: string | null;
  foto_url: string | null;
  activo: boolean;
  stock: number;
  items: { slug: string; cantidad: number }[];
};

export type CatalogoPublico = {
  precio_set: number;
  /** Aviso de la barra de arriba de la web (Ajustes). Falta si no corrió la migración 0012: la web deja el suyo. */
  aviso_barra?: string | null;
  /** Colores de las Biblias y Journals, en el orden en que se muestran. */
  colores: { id: string; nombre: string; hex: string }[];
  productos: ProductoPublico[];
  packs: PackPublico[];
  /** WhatsApp de Edén (Ajustes → «WhatsApp de Edén»), solo números con código de país (ej. "5491122334455"). null = sin cargar. */
  whatsapp: string | null;
  /** Envío por provincia (null = a coordinar) y desde qué monto es gratis. */
  envio: { tarifas: Record<string, number>; gratis_desde: number | null };
};

export { PREFIJO_PACK } from "@/lib/pack";

/** URL pública de una foto del bucket "productos" (las fotos extra de la galería: la portada solo acepta esas). */
export const urlFoto = (path: string | null) => urlFotoPublica(path);

type FilaProducto = {
  id: string;
  slug: string;
  nombre: string;
  tipo: TipoProducto;
  diseno: string;
  precio: number;
  precio_anterior: number | null;
  etiqueta: string | null;
  activo: boolean;
  descripcion?: string | null;
  verbo?: string | null;
  foto_path?: string | null;
};

type FilaPack = {
  slug: string;
  nombre: string;
  descripcion: string | null;
  precio: number;
  precio_anterior: number | null;
  etiqueta: string | null;
  foto_path: string | null;
  activo: boolean;
  pack_items: { cantidad: number; producto_id: string }[] | null;
};

/**
 * Stock que alcanza para armar un pack: el mínimo entre sus productos (según cuántas unidades lleva de cada uno).
 * Sin productos no hay pack.
 */
export function stockDePack(items: { producto_id: string; cantidad: number }[], disponibles: Map<string, number>) {
  if (!items.length) return 0;
  return Math.max(0, Math.min(...items.map((i) => Math.floor((disponibles.get(i.producto_id) ?? 0) / i.cantidad))));
}

const COLUMNAS_BASE = "id, slug, nombre, tipo, diseno, precio, precio_anterior, etiqueta, activo";

/**
 * Lo que la web pública puede saber del catálogo: precio, stock y si está a la venta. Nunca costos.
 * El stock va hasta MAXIMO_POR_PERSONA, que es lo que el carrito deja pedir.
 */
export async function catalogoPublico(): Promise<CatalogoPublico> {
  const sb = supabaseServidor();
  const [completo, { data: stock }, { data: ajustes }, packsRes, categorias, fichas, colores, variantes, extras, hojas] = await Promise.all([
    sb.from("productos").select(`${COLUMNAS_BASE}, descripcion, verbo, foto_path`).order("orden").order("slug"),
    sb.from("v_stock").select("producto_id, disponibles"),
    sb.from("ajustes").select("*").eq("id", 1).single(),
    sb
      .from("packs")
      .select("slug, nombre, descripcion, precio, precio_anterior, etiqueta, foto_path, activo, orden, pack_items(cantidad, producto_id)")
      .order("orden"),
    categoriasDeProductos(sb),
    // Aparte: sin la migración 0012 estas columnas no existen y el resto del catálogo tiene que seguir andando.
    sb.from("productos").select("id, frase, medidas"),
    // Aparte: sin la migración 0015 no hay colores.
    sb.from("colores").select("id, nombre, hex").order("orden"),
    sb.from("productos").select("id, color"),
    // Aparte: sin la migración 0016 no hay fotos extra.
    sb.from("productos").select("id, fotos_extra"),
    // Aparte: sin la migración 0019 no hay hojas (rayado / liso).
    sb.from("productos").select("id, hoja"),
  ]);
  const hojaDe = new Map((hojas.error ? [] : (hojas.data ?? [])).map((f) => [f.id as string, esHoja(f.hoja) ? f.hoja : null]));
  const fotosDe = extras.error
    ? null
    : new Map((extras.data ?? []).map((f) => [f.id as string, ((f.fotos_extra as string[] | null) ?? []).map((p) => urlFotoTienda(p)).filter((u): u is string => !!u)]));
  const colorDe = new Map((variantes.data ?? []).map((f) => [f.id as string, (f.color as string | null) ?? null]));
  const textosFicha = fichas.error
    ? null
    : new Map((fichas.data ?? []).map((f) => [f.id as string, { frase: (f.frase as string | null) ?? null, medidas: (f.medidas as string | null) ?? null }]));
  let productos = completo.data as FilaProducto[] | null;
  if (completo.error) {
    // Mientras no se corra la migración 0006 la tienda sigue andando con los datos de siempre (sin fotos ni packs).
    const base = await sb.from("productos").select(COLUMNAS_BASE).order("orden");
    if (base.error) throw new Error(base.error.message);
    productos = base.data as FilaProducto[];
  }
  const disp = new Map((stock ?? []).map((s) => [s.producto_id as string, Math.max(0, s.disponibles as number)]));
  const porId = new Map((productos ?? []).map((p) => [p.id, p]));
  const packs = (packsRes.error ? [] : (packsRes.data ?? [])) as FilaPack[];

  return {
    precio_set: (ajustes?.precio_set as number) ?? 0,
    ...(ajustes && "aviso_barra" in ajustes ? { aviso_barra: (ajustes.aviso_barra as string | null) ?? null } : {}),
    whatsapp: normalizarWhatsApp(ajustes?.whatsapp_contacto as string | null | undefined)?.slice(1) ?? null,
    colores: (colores.data ?? []) as CatalogoPublico["colores"],
    productos: (productos ?? []).map(({ id, foto_path, descripcion, verbo, ...p }) => ({
      ...p,
      color: colorDe.get(id) ?? null,
      hoja: hojaDe.get(id) ?? null,
      categoria: categorias.dePorId.get(id) ?? null,
      descripcion: descripcion ?? null,
      verbo: verbo ?? null,
      foto_url: urlFotoTienda(foto_path ?? null),
      ...(fotosDe ? { fotos: fotosDe.get(id) ?? [] } : {}),
      ...(textosFicha ? (textosFicha.get(id) ?? { frase: null, medidas: null }) : {}),
      stock: Math.min(MAXIMO_POR_PERSONA, disp.get(id) ?? 0),
    })),
    packs: packs.map(({ foto_path, pack_items, ...k }) => {
      const items = pack_items ?? [];
      const todosActivos = items.every((i) => porId.get(i.producto_id)?.activo);
      return {
        slug: k.slug,
        nombre: k.nombre,
        descripcion: k.descripcion,
        precio: k.precio,
        precio_anterior: k.precio_anterior,
        etiqueta: k.etiqueta,
        activo: k.activo && todosActivos && items.length > 0,
        foto_url: urlFotoTienda(foto_path),
        stock: Math.min(MAXIMO_POR_PERSONA, stockDePack(items, disp)),
        items: items.map((i) => ({ slug: porId.get(i.producto_id)?.slug as string, cantidad: i.cantidad })),
      };
    }),
    envio: {
      tarifas: (ajustes?.envio_tarifas as Record<string, number> | undefined) ?? {},
      gratis_desde: (ajustes?.envio_gratis_desde as number | null | undefined) ?? null,
    },
  };
}
