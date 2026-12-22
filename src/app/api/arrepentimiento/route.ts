import { randomInt } from "node:crypto";
import { after } from "next/server";
import { z } from "zod";
import { notificarArrepentimiento } from "@/lib/mensajes";
import { controlPublico, respuesta } from "@/lib/publico";
import { supabaseServidor } from "@/lib/supabase/servidor";
import { esVistaPrevia } from "@/lib/vista-previa";

// Botón de arrepentimiento (Disposición 954/2025): sin registro ni trámites, y con un código en el momento.
// No tiene campo trampa para robots: si el navegador lo completara solo, la persona recibiría un código que nadie guardó.
const schema = z.object({
  nombre: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().max(160).pipe(z.email()),
  pedido: z.string().trim().max(20).optional(),
  motivo: z.string().trim().max(500).optional(),
});

const LETRAS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // sin las que se confunden al leerlas en voz alta (0/O, 1/I/L)
const nuevoCodigo = () => `ARR-${Array.from({ length: 6 }, () => LETRAS[randomInt(LETRAS.length)]).join("")}`;

// Más de esto en un rato huele a robot: se guardan igual, pero sin mails ni avisos (comparten cupo con los de pedidos).
// Se cuenta por pedido, y los que no coinciden con ninguno van aparte: así la basura no tapa a una compra de verdad.
const AVISOS_MAXIMO = 5;
const AVISOS_VENTANA = 15 * 60_000;

export async function POST(req: Request) {
  const rechazo = controlPublico(req, 4096);
  if (rechazo) return rechazo;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return respuesta({ error: "Revisá tu nombre y tu mail" }, 400);
  if (esVistaPrevia()) return respuesta({ ok: true, codigo: "ARR-PRUEBA" }); // vista previa: no guarda nada
  const { nombre, email, pedido, motivo } = parsed.data;

  const sb = supabaseServidor();
  // El pedido se asocia solo si es de ese mail. La respuesta es la misma en todos los casos: acá no se revela quién compró.
  const { data: clientes } = await sb.from("clientes").select("id").eq("email", email);
  const ids = (clientes ?? []).map((c) => c.id as string);
  const { data: pedidos } = ids.length
    ? await sb.from("pedidos").select("id, numero, estado").in("cliente_id", ids).eq("tipo", "venta")
    : { data: [] };
  // Si escribió un número, tiene que ser ese. Sin número, su compra paga (o la que esté esperando el pago), y solo si es una:
  // con varias, elegir mal haría devolver la que no es.
  const numero = Number((pedido ?? "").replace(/\D/g, "")) || null;
  const vigentes = (pedidos ?? []).filter((p) => p.estado !== "cancelado");
  const pagas = vigentes.filter((p) => p.estado !== "pendiente_pago");
  const posibles = pagas.length ? pagas : vigentes;
  const elegido = (numero ? pedidos?.find((p) => p.numero === numero) : posibles.length === 1 ? posibles[0] : null) ?? null;

  let codigo = nuevoCodigo();
  const fila = { nombre, email, numero_pedido: pedido || null, motivo: motivo || null, pedido_id: elegido?.id ?? null };
  let { error } = await sb.from("arrepentimientos").insert({ ...fila, codigo });
  if (error?.code === "23505") {
    codigo = nuevoCodigo();
    ({ error } = await sb.from("arrepentimientos").insert({ ...fila, codigo }));
  }
  if (error) {
    console.error("[arrepentimiento]", error.message);
    return respuesta({ error: "No pudimos registrarlo. Probá de nuevo o escribinos a hola@casaeden.com.ar." }, 503);
  }

  after(async () => {
    const desde = new Date(Date.now() - AVISOS_VENTANA).toISOString();
    const recientes = sb.from("arrepentimientos").select("*", { count: "exact", head: true }).gte("created_at", desde);
    const { count } = await (elegido ? recientes.eq("pedido_id", elegido.id) : recientes.is("pedido_id", null));
    if ((count ?? 0) > AVISOS_MAXIMO) return;
    await notificarArrepentimiento({ codigo, nombre, email, numero: (elegido?.numero as number | undefined) ?? null, esCliente: ids.length > 0 });
  });
  return respuesta({ ok: true, codigo });
}
