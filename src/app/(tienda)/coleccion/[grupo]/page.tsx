import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ars, linkWhatsApp } from "@/lib/format";
import { FICHA_BIBLIA, FOTO_GENERAL, SITIO, TAPAS, TEXTO_JOURNAL, catalogoParaSeo, etiquetaVariante, jsonLd, migasLd, organizacion, productoLd, slugDe } from "@/lib/seo";
import { ConsultarWhatsApp } from "../../consultar-whatsapp";

// Ficha de un diseño (por ejemplo «Biblia Origen») en HTML, con cada color y hoja, su precio y si hay stock.
// Es la página que Google y los asistentes de IA pueden leer y citar; para comprar, el botón lleva a la tienda.
export const revalidate = 3600;

async function grupoDe(slug: string) {
  const { cat, grupos } = await catalogoParaSeo();
  return { cat, grupos, g: grupos.find((x) => x.slug === slug) };
}

export async function generateMetadata({ params }: PageProps<"/coleccion/[grupo]">): Promise<Metadata> {
  const { grupo } = await params;
  const { g } = await grupoDe(grupo);
  if (!g) return { title: "Colección · Edén" };
  const que =
    g.tipo === "biblia"
      ? `Biblia de cuero ${g.diseno}, hecha a mano en Argentina. NVI en español, ${FICHA_BIBLIA.medidas}.`
      : `Journal ${g.diseno} de la colección Edén, con hoja rayada o lisa.`;
  const description = `${que} ${ars(g.precioDesde)}. Envío gratis a CABA y envíos a todo el país.`;
  const url = `${SITIO}/coleccion/${g.slug}`;
  return {
    title: `${g.nombre}${g.tipo === "biblia" ? " · Biblia de cuero NVI" : ""} · Edén`,
    description,
    alternates: { canonical: url },
    openGraph: { url, siteName: "Edén", locale: "es_AR", type: "website", title: g.nombre, description, images: [g.fotos[0] ?? FOTO_GENERAL] },
  };
}

export default async function Diseno({ params }: PageProps<"/coleccion/[grupo]">) {
  const { grupo } = await params;
  const { cat, grupos, g } = await grupoDe(grupo);
  if (!g) notFound();
  const url = `${SITIO}/coleccion/${g.slug}`;
  const otros = grupos.filter((x) => x.slug !== g.slug);
  const tapa = TAPAS[slugDe(g.diseno)];
  // WhatsApp de Ajustes, con el producto ya nombrado en el mensaje
  const whatsapp = linkWhatsApp(cat?.whatsapp, `Hola, quiero consultar por ${g.tipo === "biblia" ? "la Biblia" : "el journal"} ${g.diseno}.`);
  const ld = {
    "@graph": [
      organizacion(),
      migasLd([
        { nombre: "Edén", url: `${SITIO}/` },
        { nombre: "Colección", url: `${SITIO}/coleccion` },
        { nombre: g.nombre, url },
      ]),
      productoLd(g),
    ],
  };

  return (
    <article className="mx-auto max-w-3xl">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(ld) }} />
      <nav aria-label="Migas" className="mb-6 text-base italic text-tenue">
        <Link href="/">Edén</Link> / <Link href="/coleccion">Colección</Link> / {g.nombre}
      </nav>
      <h1 className="font-mano text-5xl leading-none text-musgo">{g.nombre}</h1>
      {g.descripcion && <p className="mt-4 text-xl italic">{g.descripcion}</p>}
      {g.tipo === "journal" && <p className="mt-4 text-xl italic">{TEXTO_JOURNAL}</p>}
      {g.frase && g.frase.split("\n").map((l, i) => <p key={i} className="mt-3 text-tenue">{l}</p>)}

      {g.fotos[0] && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={g.fotos[0]} alt={`${g.nombre} de Edén`} className="mt-8 w-full max-w-md rounded-sm" loading="lazy" />
      )}

      {g.tipo === "biblia" && (
        <dl className="mt-8 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-tenue">Tapa</dt>
          <dd>{FICHA_BIBLIA.tapa}</dd>
          {tapa && (
            <>
              <dt className="text-tenue">Diseño de tapa</dt>
              <dd>{tapa}</dd>
            </>
          )}
          <dt className="text-tenue">Hecha</dt>
          <dd>{FICHA_BIBLIA.hecha}</dd>
          <dt className="text-tenue">Versión</dt>
          <dd>{FICHA_BIBLIA.version}</dd>
          <dt className="text-tenue">Medidas</dt>
          <dd>{FICHA_BIBLIA.medidas}</dd>
        </dl>
      )}

      <section className="mt-10">
        <h2 className="font-maquina text-sm uppercase tracking-[0.25em] text-oro">Variantes y precios</h2>
        <table className="mt-3 w-full text-left text-base">
          <thead>
            <tr className="border-b border-borde text-tenue">
              <th className="py-2 font-normal">{g.tipo === "journal" ? "Color y hoja" : "Color"}</th>
              <th className="py-2 font-normal">Precio</th>
              <th className="py-2 font-normal">Stock</th>
            </tr>
          </thead>
          <tbody>
            {g.variantes.map((v) => (
              <tr key={v.slug} className="border-b border-borde">
                <td className="py-2">{etiquetaVariante(v)}</td>
                <td className="py-2">{ars(v.precio)}</td>
                <td className="py-2">{v.disponible ? "Disponible" : "Agotado por ahora"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-base italic text-tenue">Precios en pesos argentinos.</p>
      </section>

      <section className="mt-10 text-base">
        <h2 className="font-maquina text-sm uppercase tracking-[0.25em] text-oro">Envío y pago</h2>
        <p className="mt-3">
          Envío gratis a CABA. Enviamos a todo el país: el costo del envío al resto de las provincias lo coordinamos por WhatsApp antes de despachar.
          Se paga con tarjeta o por transferencia bancaria.
          {cat?.precio_set ? ` Con «Armá tu set», una Biblia y un journal juntos cuestan ${ars(cat.precio_set)}.` : ""}
        </p>
      </section>

      <p className="mt-10 flex flex-wrap gap-6">
        <Link href="/#tienda" className="underline underline-offset-4">
          Comprar en la tienda
        </Link>
        {whatsapp && (
          <ConsultarWhatsApp
            href={whatsapp}
            producto={{ id: g.slug, nombre: g.nombre, precio: g.precioDesde }}
            className="underline underline-offset-4"
          />
        )}
        <Link href="/preguntas-frecuentes" className="underline underline-offset-4">
          Preguntas frecuentes
        </Link>
      </p>

      {otros.length > 0 && (
        <section className="mt-12 text-base">
          <h2 className="font-maquina text-sm uppercase tracking-[0.25em] text-oro">Más de la colección</h2>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
            {otros.map((o) => (
              <li key={o.slug}>
                <Link href={`/coleccion/${o.slug}`} className="underline-offset-4 hover:underline">
                  {o.nombre}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
