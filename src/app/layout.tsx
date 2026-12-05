import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Caveat, Cormorant_Garamond, Courier_Prime, EB_Garamond, Italiana, Literata } from "next/font/google";
import { SCRIPT_BARRA } from "@/components/barra-script";
import "./globals.css";

const cormorant = Cormorant_Garamond({ variable: "--font-cormorant", subsets: ["latin"], weight: ["400", "500", "600", "700"], style: ["normal", "italic"] });
const courier = Courier_Prime({ variable: "--font-courier", subsets: ["latin"], weight: ["400", "700"] });
const italiana = Italiana({ variable: "--font-italiana", subsets: ["latin"], weight: "400" });
// Letra a mano de Edén (títulos y nombres, como en el carrito de la web)
const caveat = Caveat({ variable: "--font-caveat", subsets: ["latin"], weight: ["400", "500", "600"] });
// Back office (diseño de Stitch)
const garamond = EB_Garamond({ variable: "--font-garamond", subsets: ["latin"], weight: ["400", "500", "600"] });
const literata = Literata({ variable: "--font-literata", subsets: ["latin"], weight: ["400", "500", "600"], style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: "Edén",
  description: "Biblias artesanales de cuero, hechas a mano en Argentina.",
  // La web pública (public/index.html) lleva las mismas etiquetas: las pone montar-landing.
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/marca/favicon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/marca/favicon-180.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#f3ebe0",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" suppressHydrationWarning className={`${cormorant.variable} ${caveat.variable} ${courier.variable} ${italiana.variable} ${garamond.variable} ${literata.variable} h-full`}>
      <body className="min-h-full">
        {/* Preferencia de la barra lateral del /admin, aplicada antes de pintar (sin parpadeo) */}
        <Script id="barra-lateral" strategy="beforeInteractive" dangerouslySetInnerHTML={{ __html: SCRIPT_BARRA }} />
        {children}
      </body>
    </html>
  );
}
