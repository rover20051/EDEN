import { after } from "next/server";
import { z } from "zod";
import { anotarSuscriptor, sincronizarContacto } from "@/lib/cartas";
import { cartaAlSuscribirse } from "@/lib/carta-del-mes";
import { esVistaPrevia } from "@/lib/vista-previa";
import { controlPublico, respuesta } from "@/lib/publico";

// Suscripción a las Cartas del jardín desde la web. Se guarda acá siempre; a Resend se copia aparte.
const schema = z.object({
  email: z.string().trim().toLowerCase().max(160).pipe(z.email()),
  acepto: z.literal(true),
  /** Honeypot: un campo invisible que solo llenan los bots. */
  sitio: z.string().max(200).optional(),
});

export async function POST(req: Request) {
  const rechazo = controlPublico(req);
  if (rechazo) return rechazo;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return respuesta({ error: "Revisá el correo y aceptá recibir las cartas" }, 400);
  const { email, sitio } = parsed.data;
  if (sitio) return respuesta({ ok: true }); // bot: respondemos como si nada
  if (esVistaPrevia()) return respuesta({ ok: true }); // vista previa: no guarda nada

  if (!(await anotarSuscriptor(email, "web"))) return respuesta({ error: "No pudimos registrar tu correo" }, 503);

  // A Resend, y la carta de este mes le llega al toque (si ya salió a todos).
  after(async () => {
    await sincronizarContacto(email);
    await cartaAlSuscribirse(email);
  });
  return respuesta({ ok: true });
}
