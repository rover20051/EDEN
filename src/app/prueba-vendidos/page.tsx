// TEMPORAL: solo para mirar el diseño en la vista previa, con números inventados. Se borra en el commit siguiente.
import { TablaCatalogo, type ProductoCatalogo } from "@/app/admin/productos/catalogo";
import { HistoricoVendidos } from "@/app/admin/productos/vendidos";
import { ToastProvider } from "@/components/toasts";

const colores = [{ id: "marron", nombre: "Marrón" }, { id: "chocolate", nombre: "Marrón chocolate" }, { id: "verde", nombre: "Verde" }];
const base = { categoria_nombre: null, precio: 1000, precio_anterior: null, etiqueta: null, activo: true, verbo: null, descripcion: null, frase: null, medidas: null, foto_path: null, foto_url: null, fotos_extra: [], espera: [] };
const productos = (["biblia", "journal"] as const).flatMap((tipo) =>
  ["Origen", "Anaj", "Habitación", "Salmo 27", "Jardín"].flatMap((diseno, d) =>
    colores.map((c, i) => ({ ...base, id: `${tipo}-${d}-${i}`, tipo, diseno, color: c.id, nombre: `${tipo === "biblia" ? "Biblia" : "Journal"} ${diseno} · ${c.nombre}`, stock: (d + i) % 3, vendidas: (d * 7 + i * 3) % 12 })),
  ),
);

export default function Prueba() {
  return (
    <ToastProvider>
      <div className="flex flex-col gap-4 bg-background p-4">
        <TablaCatalogo productos={productos as ProductoCatalogo[]} />
        <HistoricoVendidos productos={productos} colores={colores} />
      </div>
    </ToastProvider>
  );
}
