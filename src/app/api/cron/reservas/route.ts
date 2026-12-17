import { notificarReservasVencidas, recordarPedidosSinPagar } from "@/lib/mensajes";
import { enviarCartaDelMes } from "@/lib/carta-del-mes";

// Vercel Cron (ver vercel.json) manda CRON_SECRET en el encabezado: nadie más puede dispararlo.
export const maxDuration = 120;

export async function GET(req: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || req.headers.get("authorization") !== `Bearer ${secreto}`) return new Response("No autorizado", { status: 401 });
  const enviados = await notificarReservasVencidas();
  // Pedidos reservados que todavía no se pagaron: un recordatorio antes de que venza la reserva.
  const recordatorios = await recordarPedidosSinPagar();
  // De paso, la carta del mes: el día 1 a las 9 sale a todos (solo manda entre las 9 y las 21).
  const carta = await enviarCartaDelMes();
  return Response.json({ enviados, recordatorios, carta });
}
