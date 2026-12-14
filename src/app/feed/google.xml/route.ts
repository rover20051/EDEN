import { FICHA_BIBLIA, FOTO_GENERAL, SITIO, catalogoParaSeo, type Grupo, type Variante } from "@/lib/seo";

// /feed/google.xml: lista de productos para Google Merchant Center (fichas gratuitas en Google Shopping).
// Una entrada por variante (color y hoja), con foto, precio y stock de la base. Google la lee una vez por día
// y la página se rehace cada hora, así que precios y stock quedan al día sin cargar nada a mano.
export const revalidate = 3600;

const xml = (texto: string) =>
  texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

const etiqueta = (nombre: string, valor: string | number | null | undefined) =>
  valor === null || valor === undefined || valor === "" ? "" : `      <g:${nombre}>${xml(String(valor))}</g:${nombre}>`;

/** Fotos de la variante; si no tiene (los journals lisos), las de la misma tapa y color, y si no, las del diseño. */
function fotosDe(v: Variante, g: Grupo): string[] {
  const propias = [v.foto_url, ...(v.fotos ?? [])].filter((f): f is string => !!f);
  if (propias.length) return propias;
  const mismaTapa = g.variantes.find((o) => o.color === v.color && o.foto_url);
  if (mismaTapa) return [mismaTapa.foto_url as string, ...(mismaTapa.fotos ?? [])];
  return g.fotos.length ? g.fotos : [FOTO_GENERAL];
}

/** Descripción cargada en el back office; si no hay, los datos fijos que ya muestra la portada. */
function descripcionDe(v: Variante, g: Grupo) {
  const cargada = v.descripcion?.trim() || g.descripcion;
  if (cargada) return cargada;
  if (g.tipo === "biblia")
    return `Biblia ${g.diseno} de Edén. Tapa de ${FICHA_BIBLIA.tapa.toLowerCase()}, hecha a mano en Argentina. ${FICHA_BIBLIA.version}. Medidas: ${FICHA_BIBLIA.medidas}.`;
  return `Journal ${g.diseno} de Edén, de la misma colección que las Biblias.${v.hojaNombre ? ` Hoja ${v.hojaNombre === "Rayado" ? "rayada" : "lisa"}.` : ""}`;
}

function item(v: Variante, g: Grupo) {
  const [foto, ...extras] = fotosDe(v, g);
  return [
    "    <item>",
    etiqueta("id", v.slug),
    etiqueta("title", v.nombre.replace(/ · /g, " - ")),
    etiqueta("description", descripcionDe(v, g)),
    etiqueta("link", `${SITIO}/coleccion/${g.slug}`),
    etiqueta("image_link", foto),
    ...extras.slice(0, 10).map((f) => etiqueta("additional_image_link", f)),
    etiqueta("availability", v.disponible ? "in_stock" : "out_of_stock"),
    etiqueta("price", `${v.precio.toFixed(2)} ARS`),
    etiqueta("brand", "Edén"),
    etiqueta("condition", "new"),
    etiqueta("identifier_exists", "no"),
    etiqueta("item_group_id", g.slug),
    etiqueta("product_type", g.tipo === "biblia" ? "Biblias" : "Journals"),
    etiqueta("color", v.colorNombre),
    etiqueta("pattern", v.hojaNombre),
    etiqueta("material", g.tipo === "biblia" ? "Cuero" : null),
    "    </item>",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function GET() {
  const { grupos } = await catalogoParaSeo();
  const cuerpo = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    "  <channel>",
    "    <title>Edén</title>",
    `    <link>${SITIO}/</link>`,
    "    <description>Biblias de cuero hechas a mano en Argentina y journals de la misma colección.</description>",
    ...grupos.flatMap((g) => g.variantes.map((v) => item(v, g))),
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
  return new Response(cuerpo, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
