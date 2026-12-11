import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TipoProducto } from "@/lib/categorias";
import { COTIZADORES, type Bulto, type Cotizada } from "@/lib/envios/apis";
import {
  EMPRESAS,
  PAQUETES_POR_DEFECTO,
  cp4,
  type ConfigEmpresa,
  type IdEmpresa,
  type Medidas,
  type OpcionEnvio,
  type Paquetes,
} from "@/lib/envios/empresas";

export type Piezas = Record<TipoProducto, number>;

export type AjustesEnvio = {
  /** false: falta correr la migración 0021; el checkout sigue con la tabla general por provincia. */
  porEmpresa: boolean;
  cpOrigen: string | null;
  paquetes: Paquetes;
  empresas: Partial<Record<IdEmpresa, ConfigEmpresa>>;
  /** Tabla general por provincia (la de siempre): respaldo cuando ninguna empresa llega. */
  tarifas: Record<string, number>;
  gratisDesde: number | null;
};

const medidas = (v: unknown, def: Medidas): Medidas => {
  const o = (v && typeof v === "object" ? v : {}) as Partial<Record<keyof Medidas, unknown>>;
  const n = (k: keyof Medidas) => (Number(o[k]) > 0 ? Number(o[k]) : def[k]);
  return { peso_g: n("peso_g"), largo: n("largo"), ancho: n("ancho"), alto: n("alto") };
};

export function leerPaquetes(v: unknown): Paquetes {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const d = PAQUETES_POR_DEFECTO;
  return {
    biblia: medidas(o.biblia, d.biblia),
    journal: medidas(o.journal, d.journal),
    otro: medidas(o.otro, d.otro),
    embalaje_g: o.embalaje_g != null && Number(o.embalaje_g) >= 0 ? Number(o.embalaje_g) : d.embalaje_g,
  };
}

export function leerEmpresas(v: unknown): Partial<Record<IdEmpresa, ConfigEmpresa>> {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, { activa?: unknown; tarifas?: unknown } | undefined>;
  const r: Partial<Record<IdEmpresa, ConfigEmpresa>> = {};
  for (const e of EMPRESAS) {
    const c = o[e.id];
    if (!c) continue;
    const tarifas: Record<string, number> = {};
    for (const [k, n] of Object.entries((c.tarifas as Record<string, unknown>) ?? {})) if (Number.isInteger(n) && (n as number) >= 0) tarifas[k] = n as number;
    r[e.id] = { activa: c.activa === true, tarifas };
  }
  return r;
}

export async function ajustesEnvio(sb: SupabaseClient): Promise<AjustesEnvio> {
  const { data, error } = await sb
    .from("ajustes")
    .select("envio_tarifas, envio_gratis_desde, envio_cp_origen, envio_paquetes, envio_empresas")
    .eq("id", 1)
    .maybeSingle();
  if (!error && data)
    return {
      porEmpresa: true,
      cpOrigen: cp4((data.envio_cp_origen as string | null) ?? ""),
      paquetes: leerPaquetes(data.envio_paquetes),
      empresas: leerEmpresas(data.envio_empresas),
      tarifas: (data.envio_tarifas as Record<string, number> | null) ?? {},
      gratisDesde: (data.envio_gratis_desde as number | null) ?? null,
    };
  // Sin la migración 0021: solo la tabla general.
  const { data: viejo } = await sb.from("ajustes").select("envio_tarifas, envio_gratis_desde").eq("id", 1).maybeSingle();
  return {
    porEmpresa: false,
    cpOrigen: null,
    paquetes: PAQUETES_POR_DEFECTO,
    empresas: {},
    tarifas: (viejo?.envio_tarifas as Record<string, number> | null) ?? {},
    gratisDesde: (viejo?.envio_gratis_desde as number | null) ?? null,
  };
}

/** Todas las piezas en una caja: se suman pesos y altos, el largo y el ancho son los de la pieza más grande. */
export function armarBulto(piezas: Piezas, paquetes: Paquetes, valor: number): Bulto {
  let peso = paquetes.embalaje_g;
  let largo = 0;
  let ancho = 0;
  let alto = 0;
  for (const tipo of ["biblia", "journal", "otro"] as const) {
    const n = piezas[tipo];
    if (!n) continue;
    const m = paquetes[tipo];
    peso += m.peso_g * n;
    largo = Math.max(largo, m.largo);
    ancho = Math.max(ancho, m.ancho);
    alto += m.alto * n;
  }
  return { peso_g: Math.ceil(peso), largo: Math.ceil(largo), ancho: Math.ceil(ancho), alto: Math.min(150, Math.ceil(alto)), valor: Math.max(0, Math.round(valor)) };
}

// Las cotizaciones en vivo se guardan 15 minutos por servidor: elegir y confirmar no vuelve a llamar a la empresa.
const MEMORIA_MS = 15 * 60_000;
const memoria = new Map<string, { hasta: number; lista: Cotizada[] }>();

async function enVivo(id: IdEmpresa, origen: string, destino: string, b: Bulto): Promise<Cotizada[] | null> {
  const cotizador = COTIZADORES[id];
  if (!cotizador?.configurada()) return null;
  const clave = [id, origen, destino, b.peso_g, b.largo, b.ancho, b.alto, b.valor].join("|");
  const guardada = memoria.get(clave);
  if (guardada && guardada.hasta > Date.now()) return guardada.lista;
  try {
    const lista = await cotizador.cotizar(origen, destino, b);
    if (lista.length) {
      if (memoria.size > 500) memoria.clear();
      memoria.set(clave, { hasta: Date.now() + MEMORIA_MS, lista });
    }
    return lista;
  } catch (e) {
    console.error("cotizar envío", id, e instanceof Error ? e.message : e);
    return null;
  }
}

const SERVICIO = { domicilio: "A domicilio", sucursal: "A sucursal" } as const;

/**
 * Opciones de envío para un destino, de la más barata a la más cara. Por cada empresa activa: cotización en vivo
 * si tiene credenciales; si no, o si su API falla, la tabla por provincia de esa empresa. Si ninguna llega, la tabla
 * general por provincia; y si tampoco, se coordina por WhatsApp. El "envío gratis desde" no se aplica acá: lo aplican
 * el checkout (para mostrarlo) y la base (al crear el pedido) a la opción más barata.
 */
export async function cotizarEnvios(
  aj: AjustesEnvio,
  destino: { cp: string; provincia: string },
  piezas: Piezas,
  valor: number,
): Promise<{ opciones: OpcionEnvio[]; aCoordinar: boolean }> {
  const cp = cp4(destino.cp);
  const opciones: Omit<OpcionEnvio, "masBarata">[] = [];

  if (aj.porEmpresa) {
    const bulto = armarBulto(piezas, aj.paquetes, valor);
    const porEmpresa = await Promise.all(
      EMPRESAS.filter((e) => aj.empresas[e.id]?.activa).map(async (e) => {
        const vivo = aj.cpOrigen && cp ? await enVivo(e.id, aj.cpOrigen, cp, bulto) : null;
        if (vivo?.length)
          return vivo.map((c) => ({ id: `${e.id}:${c.servicio}`, empresa: e.nombre, servicio: SERVICIO[c.servicio], precio: c.precio, dias: c.dias }));
        const tabla = aj.empresas[e.id]?.tarifas[destino.provincia];
        return tabla == null ? [] : [{ id: `${e.id}:domicilio`, empresa: e.nombre, servicio: SERVICIO.domicilio, precio: tabla, dias: null }];
      }),
    );
    opciones.push(...porEmpresa.flat());
  }

  if (!opciones.length) {
    const general = aj.tarifas[destino.provincia];
    if (general != null) opciones.push({ id: "general", empresa: "Envío", servicio: SERVICIO.domicilio, precio: general, dias: null });
  }

  opciones.sort((a, b) => a.precio - b.precio || a.empresa.localeCompare(b.empresa));
  return { opciones: opciones.map((o, i) => ({ ...o, masBarata: i === 0 })), aCoordinar: opciones.length === 0 };
}
