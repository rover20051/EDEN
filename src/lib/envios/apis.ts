import "server-only";
import type { IdEmpresa } from "@/lib/envios/empresas";

// Cotización en vivo con la API de cada empresa. Cada una se activa sola cuando están sus credenciales en Vercel
// (ver README, sección Envíos). Ninguna clave va en el código. Si una API tarda o falla, el checkout usa la tabla
// por provincia de esa empresa: por eso acá los errores se tiran y `cotizar.ts` decide.

/** El paquete armado con todas las piezas del pedido. */
export type Bulto = { peso_g: number; largo: number; ancho: number; alto: number; /** Valor declarado, en pesos. */ valor: number };
export type Cotizada = { servicio: "domicilio" | "sucursal"; precio: number; dias: { min: number; max: number } | null };
type Cotizador = { configurada: () => boolean; cotizar: (origen: string, destino: string, b: Bulto) => Promise<Cotizada[]> };

const ESPERA_MS = 6000;
const env = (k: string) => process.env[k]?.trim() ?? "";
const pesos = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.ceil(n) : null;
};
const diasDe = (min: unknown, max: unknown) => {
  const a = Number(min);
  const b = Number(max);
  return Number.isFinite(a) && Number.isFinite(b) && a > 0 && b >= a ? { min: a, max: b } : null;
};

async function pedir(url: string, init: RequestInit = {}) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(ESPERA_MS), cache: "no-store" });
  if (!r.ok) throw new Error(`${new URL(url).host} respondió ${r.status}`);
  return r;
}

/** Se queda con la más barata de cada servicio (domicilio / sucursal). */
function masBaratas(lista: Cotizada[]) {
  const mejor = new Map<Cotizada["servicio"], Cotizada>();
  for (const c of lista) if (!mejor.has(c.servicio) || c.precio < mejor.get(c.servicio)!.precio) mejor.set(c.servicio, c);
  return [...mejor.values()];
}

// ── Correo Argentino · API MiCorreo ──────────────────────────────────────────────────────────────────────
// Según el manual «Correo Argentino: API MiCorreo» (18/05/2026). Credenciales, que da Correo Argentino para cada
// ambiente (prueba y producción por separado): usuario y clave de la API (CORREO_ARGENTINO_USUARIO y
// CORREO_ARGENTINO_CLAVE) y el número de cliente de MiCorreo (CORREO_ARGENTINO_CUSTOMER_ID). Si no está el número,
// se averigua una vez con el mail y la clave de la cuenta de MiCorreo (CORREO_ARGENTINO_EMAIL y
// CORREO_ARGENTINO_PASSWORD). CORREO_ARGENTINO_PRUEBA=1 usa el ambiente de prueba. Ojo: Correo cotiza desde la
// sucursal de la cuenta de MiCorreo, aunque igual pide el C. P. de origen.
const correoBase = () =>
  env("CORREO_ARGENTINO_PRUEBA") === "1" ? "https://apitest.correoargentino.com.ar/micorreo/v1" : "https://api.correoargentino.com.ar/micorreo/v1";
let correoToken: { valor: string; vence: number } | null = null;
let correoCliente: string | null = null;

/** Límites de /rates: 1 a 50.000 g, cada lado hasta 200 cm y la suma de los tres hasta 300 cm, todo en enteros. */
export function medidasCorreo(b: Bulto) {
  const d = { weight: Math.ceil(b.peso_g), height: Math.ceil(b.alto), width: Math.ceil(b.ancho), length: Math.ceil(b.largo) };
  const lados = [d.height, d.width, d.length];
  const entra = d.weight >= 1 && d.weight <= 50000 && lados.every((l) => l >= 1 && l <= 200) && lados.reduce((x, y) => x + y, 0) <= 300;
  return entra ? d : null;
}

/** Cuándo vence el token: el "exp" del JWT; si no se puede leer, "expires" (hora de Argentina); si no, 30 minutos. */
export function venceTokenCorreo(token: string, expires: string | undefined, ahora = Date.now()) {
  try {
    const exp = Number(JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")).exp);
    if (Number.isFinite(exp) && exp > 0) return exp * 1000;
  } catch {
    // sigue con "expires"
  }
  const t = expires ? Date.parse(`${expires.trim().replace(" ", "T")}-03:00`) : NaN;
  return Number.isFinite(t) ? t : ahora + 30 * 60_000;
}

async function pedirCorreo(ruta: string, cuerpo: unknown, reintento = true): Promise<unknown> {
  const token = await tokenCorreo();
  const r = await fetch(`${correoBase()}${ruta}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(ESPERA_MS),
    cache: "no-store",
  });
  // Token vencido o rechazado: se pide uno nuevo una sola vez.
  if (r.status === 401 && reintento) {
    correoToken = null;
    return pedirCorreo(ruta, cuerpo, false);
  }
  if (!r.ok) {
    const d = (await r.json().catch(() => null)) as { message?: unknown } | null;
    throw new Error(`Correo Argentino ${ruta} respondió ${r.status}${d?.message ? `: ${String(d.message).slice(0, 120)}` : ""}`);
  }
  return r.json();
}

async function tokenCorreo() {
  if (correoToken && correoToken.vence > Date.now() + 60_000) return correoToken.valor;
  const basic = Buffer.from(`${env("CORREO_ARGENTINO_USUARIO")}:${env("CORREO_ARGENTINO_CLAVE")}`).toString("base64");
  const r = await pedir(`${correoBase()}/token`, { method: "POST", headers: { Authorization: `Basic ${basic}` } });
  const d = (await r.json()) as { token?: string; expires?: string };
  if (!d.token) throw new Error("Correo Argentino no devolvió el token");
  correoToken = { valor: d.token, vence: venceTokenCorreo(d.token, d.expires) };
  return d.token;
}

async function clienteCorreo() {
  const fijo = env("CORREO_ARGENTINO_CUSTOMER_ID");
  if (fijo) return fijo;
  if (correoCliente) return correoCliente;
  const d = (await pedirCorreo("/users/validate", { email: env("CORREO_ARGENTINO_EMAIL"), password: env("CORREO_ARGENTINO_PASSWORD") })) as {
    customerId?: string | number;
  };
  if (!d.customerId) throw new Error("Correo Argentino no devolvió el número de cliente");
  // Es texto con ceros adelante ("0090000025"): no se pasa a número.
  correoCliente = String(d.customerId);
  return correoCliente;
}

type TarifaCorreo = { deliveredType?: string; productType?: string; price?: unknown; deliveryTimeMin?: unknown; deliveryTimeMax?: unknown };

/** Lee la respuesta de /rates: una tarifa por servicio (D domicilio, S sucursal) y producto (Clásico, Expreso). */
export function leerTarifasCorreo(d: unknown): Cotizada[] {
  const lista: Cotizada[] = [];
  for (const x of ((d as { rates?: TarifaCorreo[] } | null)?.rates ?? []) as TarifaCorreo[]) {
    const precio = pesos(x.price);
    const servicio = x.deliveredType === "S" ? "sucursal" : x.deliveredType === "D" ? "domicilio" : null;
    if (precio && servicio) lista.push({ servicio, precio, dias: diasDe(x.deliveryTimeMin, x.deliveryTimeMax) });
  }
  // Si trae Clásico y Expreso, queda el más barato de cada servicio.
  return masBaratas(lista);
}

const correoArgentino: Cotizador = {
  configurada: () =>
    Boolean(env("CORREO_ARGENTINO_USUARIO") && env("CORREO_ARGENTINO_CLAVE")) &&
    Boolean(env("CORREO_ARGENTINO_CUSTOMER_ID") || (env("CORREO_ARGENTINO_EMAIL") && env("CORREO_ARGENTINO_PASSWORD"))),
  async cotizar(origen, destino, b) {
    const dimensions = medidasCorreo(b);
    // Fuera de los límites de Correo: el checkout usa su tabla por provincia.
    if (!dimensions) throw new Error("El paquete supera los límites de Correo Argentino");
    const customerId = await clienteCorreo();
    // Sin deliveredType, Correo devuelve a domicilio y a sucursal en la misma respuesta.
    const d = await pedirCorreo("/rates", { customerId, postalCodeOrigin: origen, postalCodeDestination: destino, dimensions });
    return leerTarifasCorreo(d);
  },
};

// ── Andreani ─────────────────────────────────────────────────────────────────────────────────────────────
// Credenciales: número de cliente y número de contrato (uno para envíos a domicilio y, si lo tienen, otro para
// envíos a sucursal), que da el ejecutivo de cuenta de Andreani. Usuario y clave de la API son opcionales para
// cotizar. ANDREANI_PRUEBA=1 usa el ambiente de prueba.
const andreaniBase = () => (env("ANDREANI_PRUEBA") === "1" ? "https://apisqa.andreani.com" : "https://apis.andreani.com");
let andreaniToken: { valor: string; vence: number } | null = null;

async function tokenAndreani() {
  if (!env("ANDREANI_USUARIO") || !env("ANDREANI_CLAVE")) return null;
  if (andreaniToken && andreaniToken.vence > Date.now()) return andreaniToken.valor;
  const basic = Buffer.from(`${env("ANDREANI_USUARIO")}:${env("ANDREANI_CLAVE")}`).toString("base64");
  const r = await pedir(`${andreaniBase()}/login`, { headers: { Authorization: `Basic ${basic}` } });
  const valor = r.headers.get("x-authorization-token");
  if (!valor) throw new Error("Andreani no devolvió el token");
  andreaniToken = { valor, vence: Date.now() + 12 * 60 * 60_000 };
  return valor;
}

const andreani: Cotizador = {
  configurada: () => Boolean(env("ANDREANI_CLIENTE") && (env("ANDREANI_CONTRATO_DOMICILIO") || env("ANDREANI_CONTRATO_SUCURSAL"))),
  async cotizar(_origen, destino, b) {
    const token = await tokenAndreani();
    const contratos = [
      ["domicilio", env("ANDREANI_CONTRATO_DOMICILIO")],
      ["sucursal", env("ANDREANI_CONTRATO_SUCURSAL")],
    ].filter(([, c]) => c) as [Cotizada["servicio"], string][];
    const lista = await Promise.all(
      contratos.map(async ([servicio, contrato]): Promise<Cotizada | null> => {
        const q = new URLSearchParams({
          cpDestino: destino,
          contrato,
          cliente: env("ANDREANI_CLIENTE"),
          "bultos[0][valorDeclarado]": String(b.valor),
          "bultos[0][volumen]": String(b.largo * b.ancho * b.alto),
          "bultos[0][kilos]": String(b.peso_g / 1000),
        });
        const r = await pedir(`${andreaniBase()}/v1/tarifas?${q}`, { headers: token ? { "x-authorization-token": token } : {} });
        const d = (await r.json()) as { tarifaConIva?: { total?: unknown } };
        const precio = pesos(d.tarifaConIva?.total);
        return precio ? { servicio, precio, dias: null } : null;
      }),
    );
    return lista.filter((c): c is Cotizada => c !== null);
  },
};

// ── OCA · e-Pak ──────────────────────────────────────────────────────────────────────────────────────────
// Credenciales: CUIT de la cuenta y número de operativa (uno para puerta a puerta y, si lo tienen, otro para
// puerta a sucursal), que da OCA al abrir la cuenta de e-Pak.
const oca: Cotizador = {
  configurada: () => Boolean(env("OCA_CUIT") && (env("OCA_OPERATIVA_DOMICILIO") || env("OCA_OPERATIVA_SUCURSAL"))),
  async cotizar(origen, destino, b) {
    const operativas = [
      ["domicilio", env("OCA_OPERATIVA_DOMICILIO")],
      ["sucursal", env("OCA_OPERATIVA_SUCURSAL")],
    ].filter(([, o]) => o) as [Cotizada["servicio"], string][];
    const lista = await Promise.all(
      operativas.map(async ([servicio, operativa]) => {
        const q = new URLSearchParams({
          PesoTotal: String(b.peso_g / 1000),
          VolumenTotal: String((b.largo * b.ancho * b.alto) / 1_000_000),
          CodigoPostalOrigen: origen,
          CodigoPostalDestino: destino,
          CantidadPaquetes: "1",
          ValorDeclarado: String(b.valor),
          Cuit: env("OCA_CUIT"),
          Operativa: operativa,
        });
        const r = await pedir(`https://webservice.oca.com.ar/ePak_tracking/Oep_TrackEPak.asmx/Tarifar_Envio_Corporativo?${q}`);
        const xml = await r.text();
        const precio = pesos(xml.match(/<Total>([\d.,]+)<\/Total>/i)?.[1]);
        const plazo = Number(xml.match(/<PlazoEntrega>(\d+)<\/PlazoEntrega>/i)?.[1]);
        return precio ? { servicio, precio, dias: plazo > 0 ? { min: plazo, max: plazo } : null } : null;
      }),
    );
    return lista.filter((c): c is Cotizada => c !== null);
  },
};

export const COTIZADORES: Partial<Record<IdEmpresa, Cotizador>> = {
  correo_argentino: correoArgentino,
  andreani,
  oca,
};

/** Para el back office: qué empresas tienen sus credenciales cargadas en Vercel (nunca muestra las claves). */
export const conCredenciales = (id: IdEmpresa) => Boolean(COTIZADORES[id]?.configurada());
