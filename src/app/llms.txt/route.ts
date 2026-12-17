import { ars } from "@/lib/format";
import { EMAIL, FICHA_BIBLIA, INSTAGRAM, SITIO, catalogoParaSeo, descripcionDe, etiquetaVariante, preguntas } from "@/lib/seo";

// /llms.txt: resumen en texto plano para asistentes de IA (propuesta llmstxt.org). Sale del catálogo de la base,
// así precios y stock están siempre al día. Se rehace cada hora.
export const revalidate = 3600;

export async function GET() {
  const { cat, grupos } = await catalogoParaSeo();
  const l: string[] = [
    "# Edén",
    "",
    "> Edén (casaeden.com.ar) es una tienda online argentina de Biblias de cuero hechas a mano, en la Nueva Versión Internacional (NVI) en español, y journals de la misma colección. Por ahora enviamos únicamente por moto, gratis a CABA.",
    "",
    `- Biblias: tapa de ${FICHA_BIBLIA.tapa.toLowerCase()}; hechas a mano en Argentina; ${FICHA_BIBLIA.version}; ${FICHA_BIBLIA.medidas}.`,
    "- Hecho por Mich y Nari (una vive en Argentina y la otra en Estados Unidos).",
    `- Contacto: ${EMAIL} · Instagram @casa__edenn (${INSTAGRAM})`,
    "- Precios en pesos argentinos (ARS). Pago con tarjeta o transferencia bancaria.",
    "",
    "## Páginas",
    "",
    `- [Tienda](${SITIO}/): portada con el carrito y «Armá tu set»`,
    `- [Colección](${SITIO}/coleccion): todos los diseños con precio y stock`,
    `- [Preguntas frecuentes](${SITIO}/preguntas-frecuentes): envíos, pagos, versión, contacto`,
  ];
  if (grupos.length) {
    l.push("", "## Colección");
    for (const g of grupos) {
      const stock = g.variantes.filter((v) => v.disponible).map(etiquetaVariante);
      l.push(
        "",
        `### [${g.nombre}](${SITIO}/coleccion/${g.slug})`,
        "",
        descripcionDe(g),
        "",
        `- Precio: ${g.precioDesde === g.precioHasta ? ars(g.precioDesde) : `${ars(g.precioDesde)} a ${ars(g.precioHasta)}`}`,
        `- Con stock: ${stock.length ? stock.join(", ") : "ninguna variante por ahora"}`,
      );
    }
    if (cat?.precio_set) l.push("", `Set Biblia + Journal («Armá tu set»): ${ars(cat.precio_set)}.`);
  }
  l.push("", "## Preguntas frecuentes", "");
  for (const x of preguntas(cat, grupos)) l.push(`- **${x.p}** ${x.r}`);
  l.push("");
  return new Response(l.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" },
  });
}
