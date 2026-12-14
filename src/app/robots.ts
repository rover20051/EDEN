import type { MetadataRoute } from "next";

// Los buscadores y los asistentes de IA pueden recorrer la tienda, pero no el back office, el ingreso,
// el checkout ni los links de pedidos.
const PRIVADO = ["/admin", "/login", "/checkout", "/pedido/", "/api/", "/baja"];

// Bots de IA nombrados a propósito: cuando un bot tiene su propio bloque, ignora el de "*", así que cada uno
// repite las mismas reglas. Buscadores de IA (citan la tienda en sus respuestas) y entrenamiento.
const IA = [
  "OAI-SearchBot",
  "ChatGPT-User",
  "GPTBot",
  "Claude-SearchBot",
  "Claude-User",
  "ClaudeBot",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
  "Bingbot",
  "DuckAssistBot",
  "Meta-ExternalAgent",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVADO },
      { userAgent: IA, allow: "/", disallow: PRIVADO },
    ],
    sitemap: "https://casaeden.com.ar/sitemap.xml",
    host: "https://casaeden.com.ar",
  };
}
