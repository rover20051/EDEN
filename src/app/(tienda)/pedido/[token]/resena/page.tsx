import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { numeroPedido } from "@/lib/format";
import { TOKEN_EJEMPLO } from "@/lib/mails/plantillas";
import { supabaseServidor } from "@/lib/supabase/servidor";
import { FormResena } from "./form-resena";

export const metadata: Metadata = { title: "Tu reseña · Edén", robots: { index: false } };

// Se llega desde el mail «Tu pedido llegó». Es privada como la página del pedido (el link lleva su código).
// Nada de lo que se escribe acá se muestra en la web hasta que el back office lo publique.

const ERRORES: Record<string, string> = {
  datos: "Faltó la puntuación o el texto. Probá de nuevo.",
  foto: "La foto tiene que ser JPG, PNG o WebP y pesar menos de 5 MB.",
  guardar: "No pudimos guardar tu reseña. Probá de nuevo en un rato.",
  "no-llego": "Vas a poder dejar tu reseña cuando tu pedido figure como entregado.",
};

export default async function Resena({ params, searchParams }: PageProps<"/pedido/[token]/resena">) {
  const { token } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(token)) notFound();
  if (token === TOKEN_EJEMPLO) return <VistaPrueba enviada={!!sp.prueba} token={token} />;
  const sb = supabaseServidor();
  const { data: pedido } = await sb.from("pedidos").select("id, numero, estado, tipo, clientes(nombre)").eq("token_publico", token).maybeSingle();
  if (!pedido || pedido.tipo === "salida") notFound();
  const { data: ya } = await sb.from("resenas").select("id").eq("pedido_id", pedido.id).maybeSingle();
  const cliente = (Array.isArray(pedido.clientes) ? pedido.clientes[0] : pedido.clientes) as { nombre?: string } | null;
  const nombre = (cliente?.nombre ?? "").trim().split(/\s+/)[0] ?? "";
  const error = typeof sp.error === "string" ? ERRORES[sp.error] : undefined;
  const volver = (
    <Link href={`/pedido/${token}`} className="italic text-tenue underline underline-offset-4 hover:text-tinta">
      Ver mi pedido
    </Link>
  );

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <p className="font-maquina text-sm uppercase tracking-[0.25em] text-oro">Pedido {numeroPedido(pedido.numero)}</p>
      {sp.listo || ya ? (
        <>
          <h1 className="font-mano text-5xl leading-none text-musgo">¡Gracias{nombre ? `, ${nombre}` : ""}!</h1>
          <p>Ya recibimos tu reseña. La leemos con mucho cariño y nos ayuda a que más personas conozcan Edén.</p>
          {volver}
        </>
      ) : pedido.estado !== "entregado" ? (
        <>
          <h1 className="font-mano text-5xl leading-none text-musgo">Todavía no llegó</h1>
          <p>Vas a poder contarnos qué te pareció cuando tu pedido figure como entregado.</p>
          {volver}
        </>
      ) : (
        <>
          <h1 className="font-mano text-5xl leading-none text-musgo">¿Qué te pareció?</h1>
          <p>Contanos en dos líneas cómo te fue con tu pedido. Si querés, sumá una foto.</p>
          {error && <p className="rounded-xl border border-error/40 px-4 py-3 text-base text-error">{error}</p>}
          <FormResena token={token} nombre={nombre} />
        </>
      )}
    </div>
  );
}

/** Lo que abre el link de reseña de un mail de prueba (pedido de ejemplo): el mismo formulario, sin guardar nada. */
function VistaPrueba({ enviada, token }: { enviada: boolean; token: string }) {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <p className="rounded-xl border border-oro/50 px-4 py-3 text-base">
        Vista de prueba: así ve esta página quien recibe el mail «Tu pedido llegó». Lo que mandes acá no se guarda.
      </p>
      <p className="font-maquina text-sm uppercase tracking-[0.25em] text-oro">Pedido {numeroPedido(12)}</p>
      {enviada ? (
        <>
          <h1 className="font-mano text-5xl leading-none text-musgo">¡Gracias, Lucía!</h1>
          <p>Ya recibimos tu reseña. La leemos con mucho cariño y nos ayuda a que más personas conozcan Edén.</p>
        </>
      ) : (
        <>
          <h1 className="font-mano text-5xl leading-none text-musgo">¿Qué te pareció?</h1>
          <p>Contanos en dos líneas cómo te fue con tu pedido. Si querés, sumá una foto.</p>
          <FormResena token={token} nombre="Lucía" />
        </>
      )}
    </div>
  );
}
