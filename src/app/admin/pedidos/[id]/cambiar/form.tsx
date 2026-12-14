"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { cambiarProductosPedido, type CambioProductos } from "@/app/admin/actions";
import { claseBoton } from "@/components/estilos";
import { nombreTipo, type TipoProducto } from "@/lib/categorias";
import { ars, numeroPedido } from "@/lib/format";

export type ProductoCambio = {
  id: string;
  nombre: string;
  diseno: string;
  tipo: TipoProducto;
  categoria: string | null;
  precio: number;
  activo: boolean;
  /** Disponibles hoy (sin contar lo que ya tiene este pedido). */
  stock: number;
};
export type LineaPedido = {
  id: string;
  producto_id: string;
  cantidad: number;
  precio_unitario: number;
  /** Nombre del pack si la línea es una pieza de un pack. */
  pack: string | null;
  /** Precio especial: no entra en el Set. */
  especial: boolean;
};
type Linea = { clave: string; id?: string; producto_id: string; cantidad: number; precio: number; pack: string | null; especial: boolean; original?: string };

const etiquetaChica = "font-label-sm text-[10px] uppercase tracking-wider text-outline";
const campo =
  "w-full rounded-full bg-surface-container-lowest px-3 py-2 font-body-sm text-base text-primary shadow-xs focus:outline-none focus:ring-1 focus:ring-secondary md:py-1.5 md:text-body-sm";

/** Descuento del Set sobre Biblias y Journals sueltos (fuera de packs y sin precio especial), igual que la base. */
function descuentoSet(lineas: Linea[], tipoDe: (id: string) => TipoProducto | undefined, precioSet: number) {
  const sueltas = lineas.filter((l) => !l.pack && !l.especial);
  const de = (t: TipoProducto) => sueltas.filter((l) => tipoDe(l.producto_id) === t);
  const pares = Math.min(
    de("biblia").reduce((n, l) => n + l.cantidad, 0),
    de("journal").reduce((n, l) => n + l.cantidad, 0),
  );
  if (pares <= 0 || precioSet <= 0) return 0;
  const minimo = (t: TipoProducto) => Math.min(...de(t).map((l) => l.precio));
  return Math.max(0, pares * (minimo("biblia") + minimo("journal") - precioSet));
}

function Contador({ valor, max, nombre, onCambiar, fijo }: { valor: number; max: number; nombre: string; onCambiar: (delta: number) => void; fijo?: boolean }) {
  if (fijo) return <span className="w-16 shrink-0 text-center font-code-num text-sm text-outline md:text-xs">{valor} u.</span>;
  return (
    <div className="flex shrink-0 items-center gap-1 rounded-full bg-surface-container-lowest/80 p-0.5 shadow-xs">
      <button
        type="button"
        aria-label={`Restar ${nombre}`}
        disabled={valor <= 1}
        onClick={() => onCambiar(-1)}
        className="flex h-9 w-9 items-center justify-center rounded-full font-code-num text-base text-primary transition-colors hover:bg-surface-dim disabled:text-outline md:h-6 md:w-6 md:text-xs"
      >
        −
      </button>
      <span className="w-5 text-center font-code-num text-sm text-primary md:w-4 md:text-xs">{valor}</span>
      <button
        type="button"
        aria-label={`Sumar ${nombre}`}
        disabled={valor >= max}
        onClick={() => onCambiar(1)}
        className="flex h-9 w-9 items-center justify-center rounded-full bg-primary font-code-num text-base text-on-primary transition-colors hover:bg-primary-container disabled:opacity-30 md:h-6 md:w-6 md:text-xs"
      >
        +
      </button>
    </div>
  );
}

export function FormCambiarProductos({
  pedidoId,
  numero,
  cliente,
  salida,
  lineas: iniciales,
  productos,
  precioSet,
  totales,
}: {
  pedidoId: string;
  numero: number;
  cliente: string;
  salida: boolean;
  lineas: LineaPedido[];
  productos: ProductoCambio[];
  precioSet: number;
  totales: { total: number; descuento: number; descuento_set: number; envio_cobrado: number; cobrado: number };
}) {
  const originales: Linea[] = iniciales.map((i) => ({
    clave: i.id,
    id: i.id,
    producto_id: i.producto_id,
    cantidad: i.cantidad,
    precio: i.precio_unitario,
    pack: i.pack,
    especial: i.especial,
    original: i.producto_id,
  }));
  const [lineas, setLineas] = useState<Linea[]>(originales);
  const [nuevo, setNuevo] = useState("");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();

  const porId = new Map(productos.map((p) => [p.id, p]));
  const tipoDe = (id: string) => porId.get(id)?.tipo;
  const unidades = (ls: Linea[], id: string) => ls.filter((l) => l.producto_id === id).reduce((n, l) => n + l.cantidad, 0);
  /** Lo que queda para sumar de un producto: el stock de hoy, más lo que este pedido ya tenía, menos lo que usa ahora. */
  const libres = (id: string) => (porId.get(id)?.stock ?? 0) + unidades(originales, id) - unidades(lineas, id);
  const nombre = (id: string) => porId.get(id)?.nombre ?? "Producto";

  const cambiar = (clave: string, cambio: Partial<Linea>) => setLineas((ls) => ls.map((l) => (l.clave === clave ? { ...l, ...cambio } : l)));
  const sacar = (clave: string) => setLineas((ls) => ls.filter((l) => l.clave !== clave));
  const agregar = () => {
    const p = porId.get(nuevo);
    if (!p) return;
    setLineas((ls) => {
      const ya = ls.find((l) => !l.id && l.producto_id === p.id);
      if (ya) return ls.map((l) => (l === ya ? { ...l, cantidad: l.cantidad + 1 } : l));
      return [...ls, { clave: `nueva-${p.id}-${ls.length}`, producto_id: p.id, cantidad: 1, precio: salida ? 0 : p.precio, pack: null, especial: false }];
    });
    setNuevo("");
  };

  /** Otros modelos por los que se puede cambiar una línea: mismo tipo (o misma categoría). */
  const modelos = (l: Linea) => {
    const actual = porId.get(l.original ?? l.producto_id);
    return productos.filter(
      (p) => p.tipo === actual?.tipo && p.categoria === actual?.categoria && (p.activo || salida || p.id === l.original || p.id === l.producto_id),
    );
  };
  const paraAgregar = productos.filter((p) => p.activo || (salida && p.stock > 0));

  // Vista previa del total (la base hace la cuenta final, con las mismas reglas).
  const subtotal = salida ? 0 : lineas.reduce((s, l) => s + l.cantidad * l.precio, 0);
  const descSetNuevo = salida
    ? 0
    : Math.min(Math.max(0, totales.descuento_set - descuentoSet(originales, tipoDe, precioSet) + descuentoSet(lineas, tipoDe, precioSet)), subtotal);
  const descuento = salida ? 0 : Math.min(totales.descuento, subtotal - descSetNuevo);
  const total = salida ? 0 : subtotal - descSetNuevo - descuento + totales.envio_cobrado;
  const diferencia = total - totales.cobrado;

  const sinStock = [...new Set(lineas.map((l) => l.producto_id))].filter((id) => libres(id) < 0);
  const igual =
    lineas.length === originales.length &&
    lineas.every((l) => {
      const o = originales.find((x) => x.id && x.id === l.id);
      return o && o.producto_id === l.producto_id && o.cantidad === l.cantidad;
    });

  function guardar() {
    if (lineas.length === 0) return setError("El pedido tiene que quedar con al menos un producto");
    if (sinStock.length) return setError(`No hay stock de ${nombre(sinStock[0])}`);
    const datos: CambioProductos = {
      items: lineas.map((l) => (l.id ? { id: l.id, producto_id: l.producto_id, cantidad: l.cantidad } : { producto_id: l.producto_id, cantidad: l.cantidad })),
      motivo: motivo.trim() || undefined,
    };
    setError(null);
    iniciar(async () => {
      const r = await cambiarProductosPedido(pedidoId, datos);
      if (r && !r.ok) setError(r.error);
    });
  }

  const opcion = (p: ProductoCambio, l?: Linea) => {
    const quedan = libres(p.id) + (l && l.producto_id === p.id ? l.cantidad : 0);
    return (
      <option key={p.id} value={p.id} disabled={quedan <= 0 && p.id !== l?.producto_id}>
        {l ? p.diseno : p.nombre}
        {quedan <= 0 ? " · sin stock" : ` · quedan ${quedan}`}
        {!salida && !l ? ` · ${ars(p.precio)}` : ""}
      </option>
    );
  };

  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-3 pb-4">
      <header className="flex flex-col gap-0.5 border-b border-primary/10 pb-2.5">
        <span className="font-label-sm text-label-sm uppercase tracking-[0.14em] text-secondary">
          {numeroPedido(numero)} · {cliente}
        </span>
        <h1 className="font-headline-xl text-[28px] uppercase leading-none tracking-[0.08em] text-primary md:text-headline-xl">Cambiar productos</h1>
        <p className="font-caption-italic text-caption-italic italic text-on-surface-variant">
          Si se arrepintió o cambió el modelo. Lo que sale vuelve al stock y lo que entra se descuenta (de la tanda más vieja con lugar).
        </p>
      </header>

      <section className="flex flex-col gap-1.5 rounded-2xl bg-surface-container-low p-3 shadow-sm">
        <span className={etiquetaChica}>Lo que se lleva</span>
        {lineas.length === 0 && <p className="font-caption-italic text-caption-italic italic text-outline">Sin productos: agregá al menos uno.</p>}
        {lineas.map((l) => {
          const cambiado = l.id && l.original !== l.producto_id;
          return (
            <div key={l.clave} className="flex flex-col gap-1.5 rounded-lg bg-surface-container-highest/50 p-2 md:flex-row md:items-center md:justify-between">
              <div className="flex min-w-0 flex-col gap-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-headline-md text-[15px] leading-tight text-primary">{nombre(l.producto_id)}</span>
                  {l.pack && <span className="rounded-full bg-secondary-fixed/60 px-1.5 font-label-sm text-[9px] uppercase tracking-wider text-secondary">{l.pack}</span>}
                  {!l.id && <span className="rounded-full bg-tertiary-fixed px-1.5 font-label-sm text-[9px] uppercase tracking-wider text-tertiary">Nuevo</span>}
                  {cambiado && (
                    <span className="rounded-full bg-tertiary-fixed px-1.5 font-label-sm text-[9px] uppercase tracking-wider text-tertiary">Antes: {nombre(l.original!)}</span>
                  )}
                </div>
                {!salida && (
                  <span className="font-body-sm text-xs italic text-outline">
                    {ars(l.precio)} c/u{l.id ? " (lo cobrado)" : " (precio de hoy)"}
                  </span>
                )}
                {libres(l.producto_id) < 0 && <span className="font-body-sm text-xs italic text-error">No alcanza el stock</span>}
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label={`Modelo de ${nombre(l.producto_id)}`}
                  value={l.producto_id}
                  onChange={(e) => cambiar(l.clave, { producto_id: e.currentTarget.value })}
                  className="max-w-[16rem] rounded-full bg-surface-container-lowest px-3 py-2 font-body-sm text-base text-primary shadow-xs focus:outline-none focus:ring-1 focus:ring-secondary md:py-1 md:text-xs"
                >
                  {modelos(l).map((p) => opcion(p, l))}
                </select>
                <Contador
                  valor={l.cantidad}
                  max={l.cantidad + Math.max(0, libres(l.producto_id))}
                  nombre={nombre(l.producto_id)}
                  fijo={!!l.pack}
                  onCambiar={(d) => cambiar(l.clave, { cantidad: Math.max(1, l.cantidad + d) })}
                />
                {!l.pack && (
                  <button
                    type="button"
                    onClick={() => sacar(l.clave)}
                    aria-label={`Sacar ${nombre(l.producto_id)}`}
                    className="flex h-9 w-9 items-center justify-center rounded-full text-outline transition-colors hover:bg-error-container hover:text-error md:h-7 md:w-7"
                  >
                    <span className="ms text-[16px]">delete</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {lineas.some((l) => l.pack) && (
          <p className="font-caption-italic text-[12px] italic text-outline">Las piezas de un pack se pueden cambiar de modelo, pero no sacar ni cambiar de cantidad.</p>
        )}

        <div className="mt-1 flex flex-col gap-1.5 border-t border-primary/10 pt-2 md:flex-row md:items-center">
          <select aria-label="Producto para agregar" value={nuevo} onChange={(e) => setNuevo(e.currentTarget.value)} className={campo}>
            <option value="">Agregar otro producto…</option>
            {(["biblia", "journal", "otro"] as const).map((t) => {
              const grupo = paraAgregar.filter((p) => p.tipo === t);
              return grupo.length ? (
                <optgroup key={t} label={t === "otro" ? "Otros" : nombreTipo(t)}>
                  {grupo.map((p) => opcion(p))}
                </optgroup>
              ) : null;
            })}
          </select>
          <button type="button" onClick={agregar} disabled={!nuevo || libres(nuevo) <= 0} className={claseBoton("secundaria")}>
            <span className="ms text-[14px]">add</span>
            <span>Agregar</span>
          </button>
        </div>
      </section>

      <section className="flex flex-col gap-2 rounded-2xl bg-surface-container-low p-3 shadow-sm">
        <label className="flex flex-col gap-0.5">
          <span className={etiquetaChica}>Motivo (queda en el historial)</span>
          <input value={motivo} onChange={(e) => setMotivo(e.currentTarget.value)} maxLength={300} placeholder="Ej.: prefirió las hojas lisas" className={campo} />
        </label>

        {!salida && (
          <div className="flex flex-col gap-1 border-t border-primary/10 pt-2 font-body-sm text-body-sm">
            <div className="flex justify-between">
              <span className="text-outline">Total antes:</span>
              <span className="font-code-num text-code-num text-primary">{ars(totales.total)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-outline">Total nuevo:</span>
              <span className="font-code-num text-code-num font-bold text-primary">{ars(total)}</span>
            </div>
            {totales.cobrado > 0 && diferencia !== 0 && (
              <p className={`rounded-lg px-2 py-1 text-right font-label-sm text-label-sm ${diferencia > 0 ? "bg-secondary-fixed/40 text-secondary" : "bg-tertiary/10 text-tertiary"}`}>
                {diferencia > 0 ? `Falta cobrar ${ars(diferencia)}` : `Hay que devolver ${ars(-diferencia)}`} (se cobró {ars(totales.cobrado)})
              </p>
            )}
            <p className="text-right font-caption-italic text-[12px] italic text-outline">
              Mismo descuento y envío; el Set se vuelve a calcular. Los pagos no se tocan.
            </p>
          </div>
        )}

        {error && <p className="rounded-lg bg-error-container px-2 py-1 font-body-sm text-body-sm text-error">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Link href={`/admin/pedidos/${pedidoId}`} className={claseBoton("secundaria")}>
            Cancelar
          </Link>
          <button type="button" onClick={guardar} disabled={pendiente || igual || lineas.length === 0 || sinStock.length > 0} className={claseBoton("primaria")}>
            <span className="ms text-[14px]">swap_horiz</span>
            <span>{pendiente ? "Guardando…" : "Guardar cambios"}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
