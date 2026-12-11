// Empresas de envío que puede ofrecer el checkout. Se usa en el navegador y en el servidor (sin claves).

import type { TipoProducto } from "@/lib/categorias";

/**
 * `api`: tiene cotización en vivo cuando están sus credenciales en Vercel. Sin credenciales, o si su API falla,
 * se usa la tabla por provincia de esa empresa (Ajustes → Envíos). Para sumar otra empresa: agregarla acá y,
 * si tiene API, su función en `src/lib/envios/apis.ts`.
 */
export const EMPRESAS = [
  { id: "correo_argentino", nombre: "Correo Argentino", api: true },
  { id: "andreani", nombre: "Andreani", api: true },
  { id: "oca", nombre: "OCA", api: true },
  { id: "via_cargo", nombre: "Vía Cargo", api: false },
] as const;

export type IdEmpresa = (typeof EMPRESAS)[number]["id"];
export const esEmpresa = (v: string): v is IdEmpresa => EMPRESAS.some((e) => e.id === v);
export const nombreEmpresa = (id: string) => EMPRESAS.find((e) => e.id === id)?.nombre ?? id;

/** Lo que se guarda por empresa en `ajustes.envio_empresas`. Tarifas: provincia → precio (sin clave = no llega). */
export type ConfigEmpresa = { activa: boolean; tarifas: Record<string, number> };

/** Una pieza de cada tipo, como sale embalada: gramos y centímetros. */
export type Medidas = { peso_g: number; largo: number; ancho: number; alto: number };
export type Paquetes = Record<TipoProducto, Medidas> & { embalaje_g: number };

/** Mientras no se carguen en Ajustes → Envíos. Las de la Biblia salen de su ficha (23 × 15 × 2,3 cm); el resto es estimado. */
export const PAQUETES_POR_DEFECTO: Paquetes = {
  biblia: { peso_g: 800, largo: 24, ancho: 16, alto: 3 },
  journal: { peso_g: 400, largo: 22, ancho: 16, alto: 2 },
  otro: { peso_g: 300, largo: 20, ancho: 15, alto: 3 },
  embalaje_g: 150,
};

/** Una opción para elegir en el checkout. `id` = "<empresa>:<domicilio|sucursal>" o "general". */
export type OpcionEnvio = {
  id: string;
  empresa: string;
  servicio: string;
  precio: number;
  /** Días hábiles que informa la empresa (solo en cotizaciones en vivo). */
  dias: { min: number; max: number } | null;
  /** La más barata: es la que queda gratis con "envío gratis desde". */
  masBarata: boolean;
};

export type ResultadoCotizacion =
  | { ok: true; opciones: OpcionEnvio[]; /** Sin opciones: el envío se coordina por WhatsApp. */ aCoordinar: boolean }
  | { ok: false; error: string };

/** C. P. argentino de 4 números a partir de lo que escribió la persona ("C1425ABC" → "1425"). */
export const cp4 = (v: string) => v.trim().match(/\d{4}/)?.[0] ?? null;
