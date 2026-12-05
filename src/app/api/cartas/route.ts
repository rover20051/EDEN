import { cartasDeLaWeb } from "@/lib/carta-del-mes";

// Cartas del jardín que ya se ven en la web (cada una desde el día 5 de su mes). La portada (public/index.html)
// las pide al abrir y arma cada carta con el mismo diseño de la Carta I. Las de meses que no llegaron no salen de acá.
export const dynamic = "force-dynamic";

export async function GET() {
  const cartas = await cartasDeLaWeb().catch(() => []);
  return Response.json({ cartas }, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } });
}
