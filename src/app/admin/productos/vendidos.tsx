// Histórico de vendidos por modelo y color. Sale de los pedidos: no se carga a mano ni necesita migración.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { TipoProducto } from "@/lib/categorias";

const POR_PAGINA = 1000; // tope de filas por consulta de Supabase

/**
 * Unidades vendidas de cada producto desde el primer pedido. Misma regla que Números: ventas ya pagadas.
 * No cuentan los pendientes de pago, los cancelados ni las salidas sin cobro. null: la consulta falló (no es lo mismo que 0).
 */
export async function vendidosPorProducto(sb: SupabaseClient): Promise<Map<string, number> | null> {
  const suma = new Map<string, number>();
  for (let desde = 0; ; desde += POR_PAGINA) {
    const { data, error } = await sb
      .from("pedido_items")
      .select("id, producto_id, cantidad, pedido:pedidos!inner(estado, tipo)")
      .in("pedido.estado", ["pagado", "en_preparacion", "despachado", "entregado"])
      .eq("pedido.tipo", "venta")
      .order("id")
      .range(desde, desde + POR_PAGINA - 1);
    if (error) return null;
    for (const i of data) suma.set(i.producto_id, (suma.get(i.producto_id) ?? 0) + i.cantidad);
    if (data.length < POR_PAGINA) return suma;
  }
}

export type ProductoVendido = { id: string; nombre: string; tipo: TipoProducto; diseno: string; color: string | null; vendidas: number };
type Color = { id: string; nombre: string };

const GRUPOS: { tipo: TipoProducto; titulo: string }[] = [
  { tipo: "biblia", titulo: "Biblias" },
  { tipo: "journal", titulo: "Journals" },
  { tipo: "otro", titulo: "Otros" },
];
const SIN_COLOR = "";
const sumar = (l: ProductoVendido[]) => l.reduce((n, p) => n + p.vendidas, 0);

function Celda({ n, fuerte = false }: { n: number; fuerte?: boolean }) {
  return <td className={`px-3 py-1.5 text-center font-code-num text-code-num ${n ? "text-primary" : "text-outline"} ${fuerte ? "font-bold" : ""}`}>{n}</td>;
}

/** Tabla modelo × color. Los journals rayados y lisos van sumados (en el catálogo cada uno tiene su número). */
export function HistoricoVendidos({ productos, colores }: { productos: ProductoVendido[] | null; colores: Color[] }) {
  const conocidos = new Set(colores.map((c) => c.id));
  const colorDe = (p: ProductoVendido) => (p.color && conocidos.has(p.color) ? p.color : SIN_COLOR);
  const lista = productos ?? [];
  const columnas = lista.some((p) => colorDe(p) === SIN_COLOR && p.vendidas > 0) ? [...colores, { id: SIN_COLOR, nombre: "Sin color" }] : colores;
  const grupos = GRUPOS.map((g) => {
    const propios = lista.filter((p) => p.tipo === g.tipo);
    // Los "otros" no tienen diseño que los agrupe: cada producto es su propio modelo.
    const modelos = new Map<string, ProductoVendido[]>();
    for (const p of propios) {
      const modelo = g.tipo === "otro" ? p.nombre : p.diseno;
      modelos.set(modelo, [...(modelos.get(modelo) ?? []), p]);
    }
    return { ...g, propios, modelos: [...modelos].sort((a, b) => sumar(b[1]) - sumar(a[1])) };
  }).filter((g) => g.propios.length > 0);

  return (
    <div className="min-w-0 scroll-mt-20 overflow-hidden rounded-2xl bg-surface-container-lowest shadow-sm" id="vendidos">
      <div className="flex flex-col justify-between gap-1 bg-surface-container-low px-4 py-2 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <h2 className="font-headline-md text-headline-md uppercase text-primary">Histórico de vendidos</h2>
          {productos && (
            <span className="whitespace-nowrap rounded-full bg-surface-dim px-2 py-0.5 font-label-sm text-label-sm uppercase text-on-surface-variant">
              {sumar(lista)} {sumar(lista) === 1 ? "unidad" : "unidades"}
            </span>
          )}
        </div>
        <span className="font-caption-italic text-caption-italic text-outline">Se actualiza solo con cada pedido</span>
      </div>
      {!productos ? (
        <p className="px-4 py-3 font-body-sm text-body-sm text-error">No pudimos leer los pedidos. Actualizá la página para volver a intentar.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="bg-surface-container-high/60 font-label-sm text-label-sm uppercase tracking-wider text-outline">
                <th className="px-3 py-2">Modelo</th>
                {columnas.map((c) => (
                  <th key={c.id} className="px-3 py-2 text-center">
                    {c.nombre}
                  </th>
                ))}
                <th className="px-3 py-2 text-center">Total</th>
              </tr>
            </thead>
            {grupos.map((g) => (
              <tbody key={g.tipo} className="divide-y divide-surface-variant/40 text-on-surface">
                <tr className="bg-surface-container-low/60">
                  <th scope="rowgroup" className="px-3 py-1.5 text-left font-label-md text-label-md uppercase tracking-widest text-primary">
                    {g.titulo}
                  </th>
                  {columnas.map((c) => (
                    <Celda key={c.id} n={sumar(g.propios.filter((p) => colorDe(p) === c.id))} fuerte />
                  ))}
                  <Celda n={sumar(g.propios)} fuerte />
                </tr>
                {g.modelos.map(([modelo, variantes]) => (
                  <tr key={modelo} className="transition-colors hover:bg-surface-container-low">
                    <td className="whitespace-nowrap px-3 py-1.5 font-headline-md text-headline-md leading-tight text-primary">{modelo}</td>
                    {columnas.map((c) => (
                      <Celda key={c.id} n={sumar(variantes.filter((p) => colorDe(p) === c.id))} />
                    ))}
                    <Celda n={sumar(variantes)} fuerte />
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
      <p className="bg-surface-container px-4 py-2 font-label-sm text-label-sm text-outline">
        Cuenta los pedidos pagados, también los de cupón al 100%. No cuenta los pendientes de pago, los cancelados ni las salidas (regalos y reposiciones).
      </p>
    </div>
  );
}
