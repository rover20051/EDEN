import { after } from "next/server";
import { z } from "zod";
import { cartaAlSuscribirse } from "@/lib/carta-del-mes";
import { anotarSuscriptor, sincronizarContacto } from "@/lib/cartas";
import { mandarAviso } from "@/lib/mails/envio";
import { esVistaPrevia } from "@/lib/vista-previa";
import { controlPublico, respuesta } from "@/lib/publico";
import { supabaseServidor } from "@/lib/supabase/servidor";
import { normalizarWhatsApp } from "@/lib/telefono";

// Formulario de contacto de la web: la consulta queda en el back office (Consultas) y avisa a las cuentas.
const schema = z.object({
  nombre: z.string().trim().max(80).optional(),
  correo: z.string().trim().toLowerCase().max(160).pipe(z.email()),
  telefono: z.string().trim().max(40).optional(),
  /** Código de país elegido al lado del teléfono (54 = Argentina). */
  pais: z.string().regex(/^(\d{1,4}|otro)$/).optional(),
  mensaje: z.string().trim().min(1).max(2000),
  /** Casilla «Quiero recibir las cartas y novedades»: sin marcar, el mail solo sirve para responder la consulta. */
  novedades: z.boolean().optional(),
  /** Honeypot: un campo invisible que solo llenan los bots. */
  _honey: z.string().max(200).optional(),
});

/** Lo que escribe la persona va dentro del HTML del aviso: se escapa. */
const ENTIDADES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ENTIDADES[c]);

// Más de esto en un rato huele a robot: se guardan igual, pero sin avisar (los avisos comparten cupo con los mails de pedidos).
const AVISOS_MAXIMO = 5;
const AVISOS_VENTANA = 15 * 60_000;

export async function POST(req: Request) {
  const rechazo = controlPublico(req, 12_288);
  if (rechazo) return rechazo;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return respuesta({ error: "Revisá tu correo y tu mensaje" }, 400);
  const { nombre, correo, mensaje, novedades, _honey } = parsed.data;
  if (_honey) return respuesta({ ok: true }); // bot: respondemos como si nada
  // El teléfono se guarda con código de país (+549…), así se puede responder por WhatsApp.
  const telefono = parsed.data.telefono ? normalizarWhatsApp(parsed.data.telefono, parsed.data.pais) : null;
  if (parsed.data.telefono && !telefono) return respuesta({ error: "Revisá el WhatsApp: elegí el país y escribí el código de área y el número." }, 400);
  if (esVistaPrevia()) return respuesta({ ok: true }); // vista previa: no guarda nada

  const { error } = await supabaseServidor()
    .from("consultas")
    .insert({ nombre: nombre || null, email: correo, telefono: telefono || null, mensaje, acepta_novedades: !!novedades });
  if (error) {
    console.error("consultas:", error.message);
    return respuesta({ error: "No pudimos enviarlo. Escribinos a hola@casaeden.com.ar." }, 503);
  }

  const texto = `Consulta desde la web · ${esc(nombre || correo)}\n${esc(correo)}${telefono ? ` · ${esc(telefono)}` : ""}\n\n${esc(mensaje)}`;
  if (novedades && (await anotarSuscriptor(correo, "contacto")))
    after(async () => {
      await sincronizarContacto(correo);
      await cartaAlSuscribirse(correo);
    });
  after(async () => {
    const desde = new Date(Date.now() - AVISOS_VENTANA).toISOString();
    const { count } = await supabaseServidor().from("consultas").select("*", { count: "exact", head: true }).gte("created_at", desde);
    if ((count ?? 0) <= AVISOS_MAXIMO) await mandarAviso({ pedidoId: null, tipo: "aviso_consulta", texto });
  });
  return respuesta({ ok: true });
}
