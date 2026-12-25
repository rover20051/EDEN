import { enviarCartasProgramadas } from "@/lib/carta-del-mes";

// Vercel Cron cada 5 minutos (ver vercel.json): las cartas salen a la hora que se eligió al programarlas. Va aparte del
// cron de cada hora, que además manda los recordatorios de pedidos y los reintentos.
export const maxDuration = 120;

export async function GET(req: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || req.headers.get("authorization") !== `Bearer ${secreto}`) return new Response("No autorizado", { status: 401 });
  return Response.json({ enviadas: await enviarCartasProgramadas() });
}
