import type { Metadata } from "next";
import Link from "next/link";
import { ars } from "@/lib/format";
import { FICHA_BIBLIA, SITIO, catalogoParaSeo, jsonLd, migasLd, organizacion, productoLd, type Grupo } from "@/lib/seo";

// Toda la colección en HTML (sin JavaScript), para que Google y los asistentes de IA puedan leer
// cada diseño con su precio y si hay stock. La compra sigue en la portada.
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Biblias de cuero y journals · Colección Edén",
  description:
    "Biblias de cuero hechas a mano en Argentina (NVI, en español) y journals de la misma colección. Diseños Origen, Anaj, Habitación, Salmo 27 y Jardín. Por ahora enviamos únicamente por moto, gratis a CABA.",
  alternates: { canonical: `${SITIO}/coleccion` },
  openGraph: { url: `${SITIO}/coleccion`, siteName: "Edén", locale: "es_AR", type: "website", images: [`${SITIO}/img/compartir.jpg`] },
};

function Fila({ g }: { g: Grupo }) {
  // La línea corta del diseño; si no tiene, el primer párrafo de la frase de su ficha
  const resumen = g.descripcion || g.frase?.split("\n")[0]?.trim() || null;
  return (
    <li className="border-b border-borde py-5">
      <h3 className="text-2xl">
        <Link href={`/coleccion/${g.slug}`} className="underline-offset-4 hover:underline">
          {g.nombre}
        </Link>
      </h3>
      {resumen && <p className="italic text-tenue">{resumen}</p>}
      <p>
        {g.precioDesde === g.precioHasta ? ars(g.precioDesde) : `${ars(g.precioDesde)} a ${ars(g.precioHasta)}`} ·{" "}
        {g.disponible ? "Con stock" : "Sin stock por ahora"} · {g.variantes.length} variantes
      </p>
    </li>
  );
}

export default async function Coleccion() {
  const { cat, grupos } = await catalogoParaSeo();
  const biblias = grupos.filter((g) => g.tipo === "biblia");
  const journals = grupos.filter((g) => g.tipo === "journal");
  const ld = {
    "@graph": [
      organizacion(),
      migasLd([
        { nombre: "Edén", url: `${SITIO}/` },
        { nombre: "Colección", url: `${SITIO}/coleccion` },
      ]),
      {
        "@type": "ItemList",
        name: "Colección Edén",
        itemListElement: grupos.map((g, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITIO}/coleccion/${g.slug}`, name: g.nombre })),
      },
      ...grupos.map(productoLd),
    ],
  };

  return (
    <article className="mx-auto max-w-3xl">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(ld) }} />
      <nav aria-label="Migas" className="mb-6 text-base italic text-tenue">
        <Link href="/">Edén</Link> / Colección
      </nav>
      <h1 className="font-mano text-5xl leading-none text-musgo">Colección Edén</h1>
      <p className="mt-4">
        Biblias de cuero hechas a mano en Argentina y journals de la misma colección. Por ahora enviamos únicamente por moto, gratis a CABA.
      </p>

      <section className="mt-10">
        <h2 className="font-maquina text-sm uppercase tracking-[0.25em] text-oro">Biblias</h2>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 text-base">
          <dt className="text-tenue">Tapa</dt>
          <dd>{FICHA_BIBLIA.tapa}</dd>
          <dt className="text-tenue">Hecha</dt>
          <dd>{FICHA_BIBLIA.hecha}</dd>
          <dt className="text-tenue">Versión</dt>
          <dd>{FICHA_BIBLIA.version}</dd>
          <dt className="text-tenue">Medidas</dt>
          <dd>{FICHA_BIBLIA.medidas}</dd>
        </dl>
        <ul className="mt-4">{biblias.map((g) => <Fila key={g.slug} g={g} />)}</ul>
      </section>

      {journals.length > 0 && (
        <section className="mt-10">
          <h2 className="font-maquina text-sm uppercase tracking-[0.25em] text-oro">Journals</h2>
          <p className="mt-3 text-base">Cada diseño viene con hoja rayada o lisa.</p>
          <ul className="mt-4">{journals.map((g) => <Fila key={g.slug} g={g} />)}</ul>
        </section>
      )}

      {cat?.precio_set ? (
        <p className="mt-10">
          <strong>Armá tu set:</strong> una Biblia y un journal juntos por {ars(cat.precio_set)}.
        </p>
      ) : null}

      <p className="mt-10 flex flex-wrap gap-6">
        <Link href="/#tienda" className="underline underline-offset-4">
          Comprar en la tienda
        </Link>
        <Link href="/preguntas-frecuentes" className="underline underline-offset-4">
          Envíos, pagos y preguntas frecuentes
        </Link>
      </p>
    </article>
  );
}
