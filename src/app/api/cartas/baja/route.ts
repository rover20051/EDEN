import { bajaValida, darDeBaja } from "@/lib/carta-del-mes";

// Baja de un clic (encabezado List-Unsubscribe-Post de los mails de la serie): Gmail y Apple Mail la llaman con POST
// cuando la persona toca «Anular suscripción». El link está firmado, así que nadie puede dar de baja a otra persona.
export async function POST(req: Request) {
  const url = new URL(req.url);
  const email = (url.searchParams.get("e") ?? "").toLowerCase();
  if (!bajaValida(email, url.searchParams.get("t") ?? "")) return new Response("Link inválido", { status: 400 });
  await darDeBaja(email);
  return new Response("Listo", { status: 200 });
}
