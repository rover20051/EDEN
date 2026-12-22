import "server-only";
import { catalogoPublico, type CatalogoPublico, type ProductoPublico } from "@/lib/catalogo";
import { urlCompleta } from "@/lib/fotos";

// Datos que la web le muestra a Google y a los asistentes de IA (ChatGPT, Gemini, Perplexity, Claude).
// Todo sale de la base (catálogo público) o de textos que ya están en la portada: nada inventado.

export const SITIO = "https://casaeden.com.ar";
export const ORG_ID = `${SITIO}/#edén`;
export const INSTAGRAM = "https://www.instagram.com/casa__edenn/";
export const EMAIL = "hola@casaeden.com.ar";
export const FOTO_GENERAL = `${SITIO}/img/compartir.jpg`;

/** Datos fijos de las Biblias (portada: «Tapa / Hecha / Versión / Medidas»). */
export const FICHA_BIBLIA = {
  tapa: "Cuero, con detalle dorado",
  hecha: "A mano, en Argentina",
  version: "Nueva Versión Internacional (NVI), en español",
  medidas: "23 × 15 × 2,3 cm",
};

/**
 * Diseño de tapa de cada Biblia, tal como lo muestra su ficha en la portada («Diseño de tapa», FICHAS en public/index.html).
 * Los diseños que no figuran ahí todavía dicen «Por confirmar» en la ficha, así que acá no llevan nada.
 */
export const TAPAS: Record<string, string> = {
  origen: "Ventana en dorado",
  anaj: "Flores en dorado",
  habitacion: "Casita en dorado",
};

/** Texto de los journals en el catálogo de la portada (public/index.html, el mismo para los cinco diseños). */
export const TEXTO_JOURNAL = "Para escribir lo que Él te va diciendo en el camino.";

/** "Salmo 27" → "salmo-27", "Habitación" → "habitacion". */
export function slugDe(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export type Variante = ProductoPublico & { colorNombre: string | null; hojaNombre: string | null; disponible: boolean };

/** Un diseño de Biblia o de Journal con todas sus variantes (color y hoja). */
export type Grupo = {
  slug: string;
  tipo: "biblia" | "journal";
  diseno: string;
  nombre: string;
  descripcion: string | null;
  frase: string | null;
  fotos: string[];
  precioDesde: number;
  precioHasta: number;
  disponible: boolean;
  variantes: Variante[];
};

const ORDEN_TIPO = { biblia: 0, journal: 1 } as const;

/** Agrupa los productos activos por tipo y diseño, en el orden del back office. */
export function gruposDe(cat: CatalogoPublico): Grupo[] {
  const colorNombre = new Map(cat.colores.map((c) => [c.id, c.nombre]));
  const grupos = new Map<string, Grupo>();
  for (const p of cat.productos) {
    if (!p.activo || (p.tipo !== "biblia" && p.tipo !== "journal")) continue;
    const slug = `${p.tipo}-${slugDe(p.diseno)}`;
    let g = grupos.get(slug);
    if (!g) {
      g = {
        slug,
        tipo: p.tipo,
        diseno: p.diseno,
        nombre: `${p.tipo === "biblia" ? "Biblia" : "Journal"} ${p.diseno}`,
        descripcion: null,
        frase: null,
        fotos: [],
        precioDesde: p.precio,
        precioHasta: p.precio,
        disponible: false,
        variantes: [],
      };
      grupos.set(slug, g);
    }
    const disponible = p.stock > 0;
    // Google y el JSON-LD piden la dirección completa de la foto (la tienda usa /img/bo/…)
    const foto_url = p.foto_url ? urlCompleta(p.foto_url, SITIO) : null;
    const fotos = (p.fotos ?? []).map((f) => urlCompleta(f, SITIO));
    g.variantes.push({
      ...p,
      foto_url,
      fotos,
      colorNombre: p.color ? (colorNombre.get(p.color) ?? null) : null,
      hojaNombre: p.hoja === "rayado" ? "Rayado" : p.hoja === "liso" ? "Liso" : null,
      disponible,
    });
    g.descripcion ||= p.descripcion?.trim() || null;
    g.frase ||= p.frase?.trim() || null;
    for (const f of [foto_url, ...fotos]) if (f && !g.fotos.includes(f)) g.fotos.push(f);
    g.precioDesde = Math.min(g.precioDesde, p.precio);
    g.precioHasta = Math.max(g.precioHasta, p.precio);
    g.disponible ||= disponible;
  }
  const lista = [...grupos.values()];
  // Los journals no tienen texto propio en la base: llevan el del diseño que eligieron Mich y Nari para su Biblia
  // (la frase de la ficha y la línea corta), porque son la misma tapa de la colección.
  for (const g of lista) {
    if (g.tipo !== "journal") continue;
    const biblia = lista.find((b) => b.tipo === "biblia" && slugDe(b.diseno) === slugDe(g.diseno));
    if (!biblia) continue;
    g.descripcion ||= biblia.descripcion;
    g.frase ||= biblia.frase;
  }
  return lista.sort((a, b) => ORDEN_TIPO[a.tipo] - ORDEN_TIPO[b.tipo]);
}

/** Un texto de la base en una sola línea (las frases de las fichas traen párrafos con \n). */
const enUnaLinea = (t: string | null | undefined) => (t ?? "").replace(/\s*\n+\s*/g, " ").trim();

/** La línea corta y la frase de la ficha del diseño, juntas: los textos de cada diseño, tal como están en la tienda. */
export function textoDelDiseno(g: Grupo, v?: Variante) {
  const corta = enUnaLinea(v?.descripcion) || enUnaLinea(g.descripcion);
  const frase = enUnaLinea(v?.frase) || enUnaLinea(g.frase);
  return [corta, frase].filter(Boolean).join(" ");
}

/**
 * Descripción de un producto para Google (archivo de Merchant Center y datos estructurados) y para /llms.txt:
 * primero lo que es (los datos que ya muestra la ficha), después el texto del diseño. Nada escrito de nuevo.
 */
export function descripcionDe(g: Grupo, v?: Variante) {
  const tapa = TAPAS[slugDe(g.diseno)];
  const hoja = v?.hojaNombre ?? null;
  const ficha =
    g.tipo === "biblia"
      ? `Biblia ${g.diseno} de Edén: tapa de ${FICHA_BIBLIA.tapa.toLowerCase()}${tapa ? ` (diseño de tapa: ${tapa.toLowerCase()})` : ""}, hecha a mano en Argentina. ${FICHA_BIBLIA.version}. Medidas: ${FICHA_BIBLIA.medidas}.`
      : `Journal ${g.diseno} de Edén, de la misma colección que las Biblias.${hoja ? ` Hoja ${hoja === "Rayado" ? "rayada" : "lisa"}.` : ""} ${TEXTO_JOURNAL}`;
  return [ficha, textoDelDiseno(g, v)].filter(Boolean).join(" ");
}

/** Catálogo para las páginas públicas. Si la base no responde, las páginas muestran solo los textos fijos. */
export async function catalogoParaSeo(): Promise<{ cat: CatalogoPublico | null; grupos: Grupo[] }> {
  try {
    const cat = await catalogoPublico();
    return { cat, grupos: gruposDe(cat) };
  } catch (error) {
    // Al regenerar la página (cada hora), si falla la lectura conviene tirar el error:
    // así Next deja la última versión buena en vez de guardar una colección vacía.
    // Solo durante el build se sigue sin catálogo, para que un corte de Supabase no frene el deploy.
    if (process.env.NEXT_PHASE !== "phase-production-build") throw error;
    return { cat: null, grupos: [] };
  }
}

/** "Marrón · Rayado" */
export const etiquetaVariante = (v: Variante) => [v.colorNombre, v.hojaNombre].filter(Boolean).join(" · ") || v.nombre;

/** La organización: va en todas las páginas para que los buscadores unan la tienda con su Instagram. */
export function organizacion() {
  return {
    "@type": ["Organization", "OnlineStore"],
    "@id": ORG_ID,
    name: "Edén",
    alternateName: "Casa Edén",
    url: `${SITIO}/`,
    logo: `${SITIO}/marca/app-512.png`,
    image: FOTO_GENERAL,
    email: EMAIL,
    description: "Tienda online de Biblias de cuero hechas a mano en Argentina (NVI, en español) y journals de la misma colección.",
    sameAs: [INSTAGRAM],
    areaServed: { "@type": "Country", name: "Argentina" },
    address: { "@type": "PostalAddress", addressCountry: "AR" },
    founder: [
      { "@type": "Person", name: "Mich" },
      { "@type": "Person", name: "Nari" },
    ],
    contactPoint: { "@type": "ContactPoint", contactType: "customer service", email: EMAIL, availableLanguage: "es" },
  };
}

const DISPONIBLE = "https://schema.org/InStock";
const AGOTADO = "https://schema.org/OutOfStock";

/** Un diseño como ProductGroup con una variante (Product + Offer en ARS) por color y hoja. */
export function productoLd(g: Grupo) {
  const url = `${SITIO}/coleccion/${g.slug}`;
  const varia = ["https://schema.org/color", ...(g.tipo === "journal" ? ["https://schema.org/pattern"] : [])];
  return {
    "@type": "ProductGroup",
    "@id": `${url}#grupo`,
    productGroupID: g.slug,
    name: g.nombre,
    url,
    description: descripcionDe(g),
    image: g.fotos.length ? g.fotos : [FOTO_GENERAL],
    brand: { "@type": "Brand", name: "Edén" },
    category: g.tipo === "biblia" ? "Biblias" : "Journals",
    ...(g.tipo === "biblia" ? { material: "Cuero" } : {}),
    variesBy: varia,
    hasVariant: g.variantes.map((v) => ({
      "@type": "Product",
      sku: v.slug,
      name: v.nombre,
      url,
      image: v.foto_url ?? g.fotos[0] ?? FOTO_GENERAL,
      ...(v.colorNombre ? { color: v.colorNombre } : {}),
      ...(v.hojaNombre ? { pattern: v.hojaNombre } : {}),
      ...(g.tipo === "biblia" ? { material: "Cuero" } : {}),
      offers: {
        "@type": "Offer",
        url,
        price: v.precio,
        priceCurrency: "ARS",
        availability: v.disponible ? DISPONIBLE : AGOTADO,
        itemCondition: "https://schema.org/NewCondition",
        seller: { "@id": ORG_ID },
      },
    })),
  };
}

export function migasLd(pasos: { nombre: string; url: string }[]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: pasos.map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.nombre, item: p.url })),
  };
}

/** <script type="application/ld+json"> sin que un texto de la base pueda cerrar la etiqueta. */
export function jsonLd(datos: object) {
  return JSON.stringify({ "@context": "https://schema.org", ...datos }).replace(/</g, "\\u003c");
}

const pesos = (n: number) => `$${n.toLocaleString("es-AR")}`;

/**
 * Preguntas frecuentes con datos que la tienda ya publica (portada, checkout y back office).
 * Las usan /preguntas-frecuentes, su JSON-LD y /llms.txt. Si cambia algo acá, cambia en los tres.
 */
export function preguntas(cat: CatalogoPublico | null, grupos: Grupo[]): { p: string; r: string }[] {
  const biblias = grupos.filter((g) => g.tipo === "biblia");
  const journals = grupos.filter((g) => g.tipo === "journal");
  const disenos = [...new Set(grupos.map((g) => g.diseno))];
  const colores = cat?.colores.map((c) => c.nombre) ?? [];
  const rango = (gs: Grupo[]) => {
    if (!gs.length) return null;
    const min = Math.min(...gs.map((g) => g.precioDesde));
    const max = Math.max(...gs.map((g) => g.precioHasta));
    return min === max ? pesos(min) : `entre ${pesos(min)} y ${pesos(max)}`;
  };
  const lista: { p: string; r: string }[] = [
    {
      p: "¿Qué es Edén?",
      r: "Edén es una tienda online argentina de Biblias de cuero hechas a mano y journals de la misma colección. Su nombre habla de volver al jardín, al lugar de origen: su propósito es invitar a acercarse a la Palabra de Dios y hacerle lugar en lo cotidiano. Se compra en casaeden.com.ar.",
    },
    {
      p: "¿Quiénes están detrás de Edén?",
      r: "Mich y Nari. Se conocieron en Redding, California, y hoy una vive en Estados Unidos y la otra en Argentina. Crearon Edén juntas, con Jesús en el centro.",
    },
    {
      p: "¿Cómo son las Biblias de Edén?",
      r: `Tienen tapa de cuero con detalle dorado, están hechas a mano en Argentina y usan la Nueva Versión Internacional (NVI), en español. Miden ${FICHA_BIBLIA.medidas}.`,
    },
    { p: "¿Qué versión de la Biblia usan?", r: "La Nueva Versión Internacional (NVI), en español." },
  ];
  if (disenos.length)
    lista.push({
      p: "¿Qué diseños y colores hay?",
      r: `Los diseños de la colección son ${disenos.join(", ")}.${colores.length ? ` Cada uno viene en ${colores.join(", ")}.` : ""}${journals.length ? " Los journals se eligen con hoja rayada o lisa." : ""}`,
    });
  const pb = rango(biblias);
  const pj = rango(journals);
  if (pb || pj)
    lista.push({
      p: "¿Cuánto cuestan?",
      r: [
        pb && `Cada Biblia cuesta ${pb}.`,
        pj && `Cada journal cuesta ${pj}.`,
        cat?.precio_set ? `El set Biblia + Journal cuesta ${pesos(cat.precio_set)}.` : null,
        "Los precios son en pesos argentinos.",
      ]
        .filter(Boolean)
        .join(" "),
    });
  if (cat?.precio_set)
    lista.push({
      p: "¿Puedo armar un set de Biblia y journal?",
      r: `Sí. En «Armá tu set» elegís una Biblia y un journal, y el set cuesta ${pesos(cat.precio_set)}.`,
    });
  lista.push(
    {
      p: "¿Cómo hacen los envíos?",
      r: "Por ahora, Edén envía únicamente por moto. El envío es gratis a la Ciudad Autónoma de Buenos Aires (CABA). El día y el horario de entrega se coordinan por WhatsApp antes de despachar el pedido.",
    },
    { p: "¿Cómo se paga?", r: "Con tarjeta o por transferencia bancaria. El medio de pago se elige al finalizar el pedido en casaeden.com.ar." },
    {
      p: "¿Y si me arrepiento de la compra?",
      r: "Tenés 10 días corridos desde que la recibís, sin explicar el motivo y sin costo: el envío de vuelta lo paga Edén. Se pide con el botón de arrepentimiento, en casaeden.com.ar/arrepentimiento.",
    },
    {
      p: "¿Cómo me comunico con Edén?",
      r: `Por mail a ${EMAIL}, desde la página de contacto de casaeden.com.ar o por Instagram (@casa__edenn).`,
    },
  );
  return lista;
}
