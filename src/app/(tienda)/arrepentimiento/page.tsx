import type { Metadata } from "next";
import Link from "next/link";
import { linkWhatsApp } from "@/lib/format";
import { EMAIL, SITIO } from "@/lib/seo";
import { supabaseServidor } from "@/lib/supabase/servidor";
import { FormArrepentimiento } from "./form";

// Botón de arrepentimiento y política de cambios. Lo piden la Disposición 954/2025, el art. 34 de la Ley 24.240 y los
// arts. 1110 a 1116 del Código Civil y Comercial.

export const metadata: Metadata = {
  title: "Botón de arrepentimiento · Edén",
  description: "Si te arrepentiste de tu compra en Edén, tenés 10 días corridos desde que la recibís. Sin registrarte, sin explicar el motivo y sin costo.",
  alternates: { canonical: `${SITIO}/arrepentimiento` },
};

const titulo = "mt-10 text-2xl";

export default async function Arrepentimiento({ searchParams }: PageProps<"/arrepentimiento">) {
  const { pedido } = await searchParams;
  const { data: aj } = await supabaseServidor().from("ajustes").select("whatsapp_contacto").eq("id", 1).maybeSingle();
  const wa = linkWhatsApp(aj?.whatsapp_contacto as string | null, "Hola, tengo una consulta sobre un cambio o una devolución.");
  return (
    <article className="mx-auto max-w-xl">
      <nav aria-label="Migas" className="mb-6 text-base italic text-tenue">
        <Link href="/">Edén</Link> / Botón de arrepentimiento
      </nav>
      <h1 className="font-mano text-5xl leading-none text-musgo">Botón de arrepentimiento</h1>
      <p className="mt-6 mb-8">
        Si te arrepentiste de tu compra, completá estos datos. Tenés <strong className="font-semibold">10 días corridos desde que la recibís</strong>. No hace
        falta que te registres ni que nos expliques el motivo, y no te cuesta nada: el envío de vuelta lo pagamos nosotras.
      </p>
      <FormArrepentimiento pedidoInicial={typeof pedido === "string" ? pedido.slice(0, 20) : ""} />

      <h2 className={titulo}>Cómo sigue</h2>
      <ol className="mt-2 list-decimal pl-6 [&_li]:mt-1.5">
        <li>Te damos un código en el momento, en esta misma pantalla.</li>
        <li>Te escribimos para coordinar cómo vuelve la pieza, que tiene que estar sin usar. Si todavía no salió de acá, cancelamos el envío.</li>
        <li>
          Te devolvemos todo lo que pagaste, por el mismo medio, cuando recibimos la pieza o apenas cancelamos el envío. Con tarjeta, el banco lo acredita
          según sus tiempos. Si fue por transferencia, va a la cuenta que nos digas.
        </li>
      </ol>

      <h2 className={titulo}>Si tu pieza llegó con un problema</h2>
      <p className="mt-2">Escribinos con una foto y lo resolvemos. Tenés seis meses de garantía legal desde que la recibís.</p>

      <h2 className={titulo}>Atención a clientes</h2>
      <p className="mt-2">
        Por consultas o reclamos, escribinos a{" "}
        <a className="underline underline-offset-4" href={`mailto:${EMAIL}`}>
          {EMAIL}
        </a>
        {wa && (
          <>
            {" "}
            o por{" "}
            <a className="underline underline-offset-4" href={wa} target="_blank" rel="noopener">
              WhatsApp
            </a>
          </>
        )}
        .
      </p>
    </article>
  );
}
