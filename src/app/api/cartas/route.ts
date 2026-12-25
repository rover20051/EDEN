import { after } from "next/server";
import { cartasDeLaWeb, enviarCartaDelMes } from "@/lib/carta-del-mes";

// Cartas del jardín que ya se ven en la web (una vez que salieron por mail y desde el día 5 de su mes, salvo las de «Mandar ahora»). La portada (public/index.html)
// las pide al abrir y arma cada carta con el mismo diseño de la Carta I. Las de meses que no llegaron no salen de acá.
export const dynamic = "force-dynamic";

export async function GET() {
  const cartas = await cartasDeLaWeb().catch(() => []);
  // Respaldo del cron: si ya es hora de una carta y todavía no salió, sale ahora. Es seguro llamarlo de más:
  // cada carta se reserva antes de mandarla, así que nunca sale dos veces (la respuesta queda en caché 5 minutos).
  after(() => enviarCartaDelMes());
  return Response.json({ cartas }, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } });
}
