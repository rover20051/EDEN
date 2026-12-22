import type { Metadata } from "next";
import Link from "next/link";
import { pixelMeta } from "@/lib/medicion-meta";
import { EMAIL, SITIO } from "@/lib/seo";
import { ElegirCookies } from "./cookies";

// Qué datos guarda la tienda, con quién los comparte y cómo decir que no a las cookies de medición. Se llega desde el pie:
// la web no muestra cartel para aceptar cookies. Si se suma un servicio que recibe datos de la gente, actualizar acá.
// La parte de Meta aparece solo con el píxel cargado en Vercel.

export const metadata: Metadata = {
  title: "Privacidad y cookies · Edén",
  description: "Qué datos guarda Edén, para qué los usa, con quién los comparte y cómo pedir que los corrijamos o borremos.",
  alternates: { canonical: `${SITIO}/privacidad` },
};

const Seccion = ({ id, titulo, children }: { id?: string; titulo: string; children: React.ReactNode }) => (
  <section id={id} className="scroll-mt-6 border-b border-borde py-5 [&_li]:mt-1.5 [&_p+p]:mt-3 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
    <h2 className="mb-2 text-2xl">{titulo}</h2>
    {children}
  </section>
);
const correo = (
  <a href={`mailto:${EMAIL}`} className="underline underline-offset-4">
    {EMAIL}
  </a>
);

export default function Privacidad() {
  const conMeta = Boolean(pixelMeta());
  return (
    <article className="mx-auto max-w-3xl">
      <nav aria-label="Migas" className="mb-6 text-base italic text-tenue">
        <Link href="/">Edén</Link> / Privacidad y cookies
      </nav>
      <h1 className="font-mano text-5xl leading-none text-musgo">Privacidad y cookies</h1>
      <p className="mt-6">
        Edén es una tienda online de Biblias y journals de cuero. Acá te contamos qué datos tuyos guardamos, para qué los usamos y cómo pedirnos que los
        corrijamos o borremos. Ante cualquier duda, escribinos a {correo}.
      </p>

      <div className="mt-6">
        <Seccion titulo="Qué datos guardamos">
          <ul>
            <li>
              Si comprás: tu nombre, mail, WhatsApp y dirección de entrega, y lo que quieras agregar en la nota o en el mensaje de un regalo. Sin los
              datos de contacto y entrega no podemos tomar el pedido.
            </li>
            <li>Si completás otro formulario de la tienda, como el de contacto, el de las Cartas del jardín o el de aviso de una pieza: lo que escribas ahí.</li>
            <li>Si dejás una reseña: tu nombre, el texto y la foto que subas.</li>
            <li>
              Junto con tu pedido: de dónde llegaste a la tienda (por ejemplo, Instagram o un buscador) y el identificador de medición que Google
              {conMeta ? " y Meta dejan en tu navegador, con el tipo de navegador que usás" : " deja en tu navegador"}.
            </li>
          </ul>
        </Seccion>

        <Seccion titulo="Para qué los usamos">
          <p>
            Para preparar, cobrar y enviar tu pedido, avisarte cómo viene, responderte y llevar nuestras cuentas. Las Cartas del jardín te llegan solo si te
            anotaste, y cada una trae un link para darte de baja.
          </p>
        </Seccion>

        <Seccion titulo="Con quién los compartimos">
          <p>No vendemos tus datos. Los ve el equipo de Edén y, cada uno para su parte, estos servicios:</p>
          <ul>
            <li>
              Mercado Pago o Nave, que cobran. El formulario de la tarjeta es de ellos y puede tener su propia medición. Los datos de tu tarjeta les llegan
              directo: no los vemos ni los guardamos.
            </li>
            <li>Quien lleva tu pedido, que recibe lo necesario para entregarlo.</li>
            <li>Supabase (donde están guardados los pedidos), Vercel (donde está publicada la tienda) y Resend (que manda los mails).</li>
            <li>Google{conMeta && " y Meta"}, para medir las visitas{conMeta && " y los anuncios"}. Más abajo te contamos cómo decir que no.</li>
          </ul>
          <p>Algunos de estos servicios guardan la información fuera de la Argentina.</p>
        </Seccion>

        <Seccion id="cookies" titulo={conMeta ? "Cookies de Google y de Meta" : "Cookies de Google"}>
          <p>
            Usamos Google Analytics para saber cuánta gente entra, desde dónde llega, qué páginas mira y qué se vende.
            {conMeta && " Y el píxel de Meta (Facebook e Instagram) para saber si nuestros anuncios funcionan."}
          </p>
          {conMeta && (
            <>
              <p>
                Meta y otros terceros pueden usar cookies, píxeles y tecnologías parecidas para juntar información de este sitio y de otros lugares de
                internet, y con eso medir y elegir qué anuncios mostrarte.
              </p>
              <p>
                A Meta le llega qué páginas de la tienda viste, si agregaste una pieza al carrito, nos escribiste por WhatsApp desde un producto o te
                anotaste a las Cartas o a una lista de espera y, cuando se confirma tu pago, que hubo una compra y de cuánto fue, con el identificador que
                dejó en tu navegador. Como cualquier página que visitás, también ve tu dirección IP y qué navegador usás. No le mandamos tu nombre,
                mail, teléfono ni domicilio, ni le decimos qué compraste. Su píxel no está en la página donde completás tus datos y pagás, ni en la de
                tu pedido.
              </p>
            </>
          )}
          <p>
            Si no querés que usemos estas cookies, tocá el botón. Vale para este navegador, de acá en adelante, y la tienda funciona igual. Las compras las
            seguimos contando en Google Analytics, sin tu nombre ni tus datos de contacto.
          </p>
          <ElegirCookies />
          {conMeta && (
            <p>
              Para cambiar qué anuncios ves en general, entrá a las preferencias de anuncios de{" "}
              <a href="https://accountscenter.facebook.com/ad_preferences" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                Facebook e Instagram
              </a>{" "}
              o a{" "}
              <a href="https://www.aboutads.info/choices" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
                aboutads.info
              </a>
              .
            </p>
          )}
        </Seccion>

        <Seccion titulo="Tus derechos">
          <p>
            Podés pedirnos ver tus datos, corregirlos o que los borremos, escribiendo a {correo}. Si querés verlos, te respondemos dentro de los 10 días
            corridos; si hay que corregirlos o borrarlos, dentro de los 5 días hábiles. Lo que la ley nos obligue a conservar, como el registro de una venta,
            lo guardamos el tiempo que corresponda.
          </p>
          <p className="text-base italic text-tenue">
            La Agencia de Acceso a la Información Pública, en su carácter de Órgano de Control de la Ley N° 25.326, tiene la atribución de atender las denuncias
            y reclamos que interpongan quienes resulten afectados en sus derechos por incumplimiento de las normas vigentes en materia de protección de datos
            personales.
          </p>
        </Seccion>
      </div>
    </article>
  );
}
