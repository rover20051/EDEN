import type { MetadataRoute } from "next";

// Los buscadores pueden recorrer la tienda, pero no el back office, el ingreso, el checkout ni los links de pedidos.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/login", "/checkout", "/pedido/", "/api/"],
    },
    sitemap: "https://casaeden.com.ar/sitemap.xml",
  };
}
