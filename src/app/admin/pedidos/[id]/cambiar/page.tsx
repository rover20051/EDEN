import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { categoriasDeProductos, type TipoProducto } from "@/lib/categorias";
import { numeroPedido } from "@/lib/format";
import { FormCambiarProductos, type LineaPedido, type ProductoCambio } from "./form";

type Fila = {
  id: string;
  numero: number;
  estado: string;
  tipo: "venta" | "salida";
  total: number;
  descuento: number;
  descuento_set: number;
  envio_cobrado: number;
  cliente: { nombre: string };
  items: {
    id: string;
    producto_id: string;
    cantidad: number;
    precio_unitario: number;
    pack_id: string | null;
    producto: { nombre: string };
    pack: { nombre: string } | null;
  }[];
  pagos: { estado: string; bruto: number }[];
};

/** Cambiar los productos de un pedido entregado (otro modelo, más o menos unidades). */
export default async function CambiarProductos({ params }: PageProps<"/admin/pedidos/[id]/cambiar">) {
  const { id } = await params;
  const { supabase } = await requireAdmin();
  const [{ data }, { data: productos }, { data: stock }, { data: ajustes }, categorias] = await Promise.all([
    supabase
      .from("pedidos")
      .select(
        `id, numero, estado, tipo, total, descuento, descuento_set, envio_cobrado, cliente:clientes!inner(nombre),
         items:pedido_items(id, producto_id, cantidad, precio_unitario, pack_id, producto:productos(nombre), pack:packs(nombre)),
         pagos(estado, bruto)`,
      )
      .eq("id", id)
      .maybeSingle(),
    supabase.from("productos").select("id, nombre, diseno, tipo, precio, activo").order("orden"),
    supabase.from("v_stock").select("producto_id, disponibles"),
    supabase.from("ajustes").select("precio_set").eq("id", 1).single(),
    categoriasDeProductos(supabase),
  ]);
  if (!data) notFound();
  const p = data as unknown as Fila;
  // Precio especial: aparte y tolerante, como en el detalle (esas líneas no entran en el Set).
  const { data: especiales } = await supabase.from("pedido_items").select("id, precio_lista").eq("pedido_id", id);
  const conEspecial = new Set((especiales ?? []).filter((e) => e.precio_lista != null).map((e) => e.id as string));

  const volver = (
    <Link href={`/admin/pedidos/${id}`} className="group inline-flex items-center gap-1 font-caption-italic text-caption-italic italic text-outline transition-colors hover:text-primary">
      <span className="font-headline-md text-headline-md leading-none transition-transform group-hover:-translate-x-0.5">←</span>
      <span>{numeroPedido(p.numero)}</span>
    </Link>
  );
  if (p.estado !== "entregado") {
    return (
      <div className="flex flex-col gap-3">
        <div>{volver}</div>
        <p className="font-caption-italic text-caption-italic italic text-outline">Solo se pueden cambiar los productos de un pedido entregado.</p>
      </div>
    );
  }

  const disp = new Map((stock ?? []).map((s) => [s.producto_id as string, s.disponibles as number]));
  const lista: ProductoCambio[] = (productos ?? []).map((x) => ({
    id: x.id,
    nombre: x.nombre,
    diseno: [x.diseno, ...x.nombre.split(" · ").slice(1)].filter(Boolean).join(" · "),
    tipo: x.tipo as TipoProducto,
    categoria: categorias.dePorId.get(x.id)?.nombre ?? null,
    precio: x.precio,
    activo: x.activo,
    stock: disp.get(x.id) ?? 0,
  }));
  const lineas: LineaPedido[] = p.items.map((i) => ({
    id: i.id,
    producto_id: i.producto_id,
    cantidad: i.cantidad,
    precio_unitario: i.precio_unitario,
    pack: i.pack_id ? (i.pack?.nombre ?? "Pack") : null,
    especial: conEspecial.has(i.id),
  }));
  const cobrado = p.pagos.filter((g) => g.estado === "aprobado").reduce((s, g) => s + g.bruto, 0);

  return (
    <div className="flex w-full flex-col">
      <div className="mb-2">{volver}</div>
      <FormCambiarProductos
        pedidoId={p.id}
        numero={p.numero}
        cliente={p.cliente.nombre}
        salida={p.tipo === "salida"}
        lineas={lineas}
        productos={lista}
        precioSet={ajustes?.precio_set ?? 0}
        totales={{ total: p.total, descuento: p.descuento, descuento_set: p.descuento_set, envio_cobrado: p.envio_cobrado, cobrado }}
      />
    </div>
  );
}
