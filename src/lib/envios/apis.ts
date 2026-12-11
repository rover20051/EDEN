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
// Credenciales: usuario y clave de la API (las da Correo Argentino al pedir el acceso a la API de MiCorreo) y el
// número de cliente de MiCorreo (CORREO_ARGENTINO_CUSTOMER_ID). Si no está el número, se averigua con el mail y la
// clave de la cuenta de MiCorreo. CORREO_ARGENTINO_PRUEBA=1 usa el ambiente de prueba.
const correoBase = () =>
  env("CORREO_ARGENTINO_PRUEBA") === "1" ? "https://apitest.correoargentino.com.ar/micorreo/v1" : "https://api.correoargentino.com.ar/micorreo/v1";
let correoToken: { valor: string; vence: number } | null = null;
let correoCliente: string | null = null;

async function tokenCorreo() {
  if (correoToken && correoToken.vence > Date.now() + 60_000) return correoToken.valor;
  const basic = Buffer.from(`${env("CORREO_ARGENTINO_USUARIO")}:${env("CORREO_ARGENTINO_CLAVE")}`).toString("base64");
  const r = await pedir(`${correoBase()}/token`, { method: "POST", headers: { Authorization: `Basic ${basic}` } });
  const d = (await r.json()) as { token?: string; expires?: string };
  if (!d.token) throw new Error("Correo Argentino no devolvió el token");
  const vence = d.expires ? Date.parse(d.expires.replace(" ", "T")) : NaN;
  correoToken = { valor: d.token, vence: Number.isFinite(vence) ? vence : Date.now() + 30 * 60_000 };
  return d.token;
}

async function clienteCorreo(token: string) {
  const fijo = env("CORREO_ARGENTINO_CUSTOMER_ID");
  if (fijo) return fijo;
  if (correoCliente) return correoCliente;
  const r = await pedir(`${correoBase()}/users/validate`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email: env("CORREO_ARGENTINO_EMAIL"), password: env("CORREO_ARGENTINO_PASSWORD") }),
  });
  const d = (await r.json()) as { customerId?: string | number };
  if (!d.customerId) throw new Error("Correo Argentino no devolvió el número de cliente");
  correoCliente = String(d.customerId);
  return correoCliente;
}

const correoArgentino: Cotizador = {
  configurada: () =>
    Boolean(env("CORREO_ARGENTINO_USUARIO") && env("CORREO_ARGENTINO_CLAVE")) &&
    Boolean(env("CORREO_ARGENTINO_CUSTOMER_ID") || (env("CORREO_ARGENTINO_EMAIL") && env("CORREO_ARGENTINO_PASSWORD"))),
  async cotizar(origen, destino, b) {
    const token = await tokenCorreo();
    const customerId = await clienteCorreo(token);
    const r = await pedir(`${correoBase()}/rates`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId,
        postalCodeOrigin: origen,
        postalCodeDestination: destino,
        dimensions: { weight: b.peso_g, height: b.alto, width: b.ancho, length: b.largo },
      }),
    });
    const d = (await r.json()) as { rates?: { deliveredType?: string; price?: unknown; deliveryTimeMin?: unknown; deliveryTimeMax?: unknown }[] };
    const lista: Cotizada[] = [];
    for (const x of d.rates ?? []) {
      const precio = pesos(x.price);
      const servicio = x.deliveredType === "S" ? "sucursal" : x.deliveredType === "D" ? "domicilio" : null;
      if (precio && servicio) lista.push({ servicio, precio, dias: diasDe(x.deliveryTimeMin, x.deliveryTimeMax) });
    }
    return masBaratas(lista);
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
