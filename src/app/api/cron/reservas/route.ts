import { notificarReservasVencidas } from "@/lib/mensajes";
import { avanzarSerie } from "@/lib/serie";

// Vercel Cron (ver vercel.json) manda CRON_SECRET en el encabezado: nadie más puede dispararlo.
export const maxDuration = 120;

export async function GET(req: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || req.headers.get("authorization") !== `Bearer ${secreto}`) return new Response("No autorizado", { status: 401 });
  const enviados = await notificarReservasVencidas();
  // De paso, la serie automática de las Cartas del jardín (solo manda entre las 9 y las 21).
  const serie = await avanzarSerie();
  return Response.json({ enviados, serie });
}
