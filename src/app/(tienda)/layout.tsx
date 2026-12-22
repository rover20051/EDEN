import type { Viewport } from "next";
import Link from "next/link";
import Script from "next/script";

// "cover": la página llega hasta los bordes del iPhone y cada parte se corre con env(safe-area-inset-*),
// así la barra de pagar del celular no queda debajo de la rayita de inicio.
export const viewport: Viewport = {
  themeColor: "#fefdf4",
  viewportFit: "cover",
};

// Margen lateral que respeta la muesca del iPhone acostado.
const lados =
  "pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))] md:pl-[max(2.5rem,env(safe-area-inset-left))] md:pr-[max(2.5rem,env(safe-area-inset-right))]";

/** Marco de las páginas públicas de la tienda: mismo papel, letra y logo que la web. */
export default function TiendaLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col text-[1.15rem] leading-relaxed">
      {/* Google Analytics y píxel de Meta: solo cargan si están configurados en Vercel (ver src/app/medicion.js) */}
      <Script src="/medicion.js" strategy="afterInteractive" />
      <header className="border-b border-borde">
        {/* A la vista desde el primer acceso, también si entran directo a una página de la tienda (Disposición 954/2025) */}
        <p className="bg-cafe pt-[env(safe-area-inset-top)] text-center text-[0.95rem] text-papel">
          <Link href="/arrepentimiento" className="inline-flex min-h-9 items-center px-3 underline underline-offset-4">
            Botón de arrepentimiento
          </Link>
        </p>
        <div className={`mx-auto flex max-w-6xl items-center justify-between py-4 ${lados}`}>
          <Link href="/" aria-label="Edén, volver al inicio" className="block">
            <span
              className="block aspect-[1140/520] w-24 bg-cafe [mask:url(/marca/logo.png)_center/contain_no-repeat] [-webkit-mask:url(/marca/logo.png)_center/contain_no-repeat]"
              aria-hidden
            />
          </Link>
          <Link href="/#tienda" className="-mr-2 inline-flex min-h-11 items-center px-2 italic text-tenue underline-offset-4 hover:underline">
            ← Volver al jardín
          </Link>
        </div>
      </header>
      <main className={`mx-auto w-full max-w-6xl flex-1 py-10 md:py-14 ${lados}`}>{children}</main>
      <footer className={`border-t border-borde pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center text-base italic text-tenue ${lados}`}>
        Edén · Biblias artesanales de cuero, hechas a mano en Argentina.
        <Link href="/privacidad" className="mx-auto mt-1 flex min-h-11 w-fit items-center px-2 underline underline-offset-4 hover:text-tinta">
          Privacidad y cookies
        </Link>
      </footer>
    </div>
  );
}
