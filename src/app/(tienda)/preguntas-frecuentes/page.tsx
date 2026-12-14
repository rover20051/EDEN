import type { Metadata } from "next";
import Link from "next/link";
import { SITIO, catalogoParaSeo, jsonLd, migasLd, organizacion, preguntas } from "@/lib/seo";

// Preguntas frecuentes y «quiénes somos» en HTML, con datos que la tienda ya publica.
// Es lo que más citan los asistentes de IA cuando alguien pregunta dónde comprar.
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Preguntas frecuentes · Edén, Biblias de cuero hechas a mano",
  description:
    "Qué es Edén, quiénes lo hacen, cómo son las Biblias de cuero NVI, diseños, precios, envíos a todo el país (gratis a CABA), medios de pago y contacto.",
  alternates: { canonical: `${SITIO}/preguntas-frecuentes` },
  openGraph: { url: `${SITIO}/preguntas-frecuentes`, siteName: "Edén", locale: "es_AR", type: "website", images: [`${SITIO}/img/compartir.jpg`] },
};

export default async function Preguntas() {
  const { cat, grupos } = await catalogoParaSeo();
  const lista = preguntas(cat, grupos);
  const ld = {
    "@graph": [
      organizacion(),
      migasLd([
        { nombre: "Edén", url: `${SITIO}/` },
        { nombre: "Preguntas frecuentes", url: `${SITIO}/preguntas-frecuentes` },
      ]),
      {
        "@type": "FAQPage",
        mainEntity: lista.map((x) => ({ "@type": "Question", name: x.p, acceptedAnswer: { "@type": "Answer", text: x.r } })),
      },
    ],
  };

  return (
    <article className="mx-auto max-w-3xl">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(ld) }} />
      <nav aria-label="Migas" className="mb-6 text-base italic text-tenue">
        <Link href="/">Edén</Link> / Preguntas frecuentes
      </nav>
      <h1 className="font-mano text-5xl leading-none text-musgo">Preguntas frecuentes</h1>
      <div className="mt-8">
        {lista.map((x) => (
          <section key={x.p} className="border-b border-borde py-5">
            <h2 className="text-2xl">{x.p}</h2>
            <p className="mt-2">{x.r}</p>
          </section>
        ))}
      </div>
      <p className="mt-10 flex flex-wrap gap-6">
        <Link href="/coleccion" className="underline underline-offset-4">
          Ver toda la colección
        </Link>
        <Link href="/#tienda" className="underline underline-offset-4">
          Ir a la tienda
        </Link>
      </p>
    </article>
  );
}
