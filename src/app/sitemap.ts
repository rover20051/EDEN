import type { MetadataRoute } from "next";
import { SITIO, catalogoParaSeo } from "@/lib/seo";

// Mapa del sitio para Google y Bing: la portada, la colección, cada diseño y las preguntas frecuentes.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { grupos } = await catalogoParaSeo();
  return [
    { url: `${SITIO}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITIO}/coleccion`, changeFrequency: "weekly", priority: 0.9 },
    ...grupos.map((g) => ({
      url: `${SITIO}/coleccion/${g.slug}`,
      changeFrequency: "weekly" as const,
      priority: 0.8,
      ...(g.fotos.length ? { images: g.fotos.slice(0, 5) } : {}),
    })),
    { url: `${SITIO}/preguntas-frecuentes`, changeFrequency: "monthly", priority: 0.6 },
  ];
}
