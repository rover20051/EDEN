import type { MetadataRoute } from "next";

// Mapa del sitio para Google: por ahora la tienda es una sola página (public/index.html).
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: "https://casaeden.com.ar/", changeFrequency: "weekly", priority: 1 }];
}
