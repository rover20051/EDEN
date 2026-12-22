import Link from "next/link";
import { Accion } from "@/components/accion";
import { Encabezado, Indicador } from "@/components/stitch";
import { requireAdmin } from "@/lib/auth";
import { contactos } from "@/lib/contactos";
import { fecha, fechaHora, numeroPedido } from "@/lib/format";
import { marcarArrepentimiento, marcarConsulta } from "./acciones";

export const metadata = { title: "Contactos · Edén" };

type Consulta = { id: string; nombre: string | null; email: string; telefono: string | null; mensaje: string; respondida: boolean; created_at: string };
type Arrepentimiento = {
  id: string;
  codigo: string;
  nombre: string;
  email: string;
  numero_pedido: string | null;
  motivo: string | null;
  estado: "pendiente" | "resuelto";
  created_at: string;
  pedido: { id: string; numero: number; entregado_at: string | null } | null;
};

export default async function Contactos() {
  const { supabase } = await requireAdmin();
  const [{ data, error }, { data: pedidos }] = await Promise.all([
    supabase.from("consultas").select("*").order("respondida").order("created_at", { ascending: false }).limit(200),
    supabase
      .from("arrepentimientos")
      .select("id, codigo, nombre, email, numero_pedido, motivo, estado, created_at, pedido:pedidos(id, numero, entregado_at)")
      .order("estado") // «pendiente» va antes que «resuelto»
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  const arrepentimientos = (pedidos ?? []) as unknown as Arrepentimiento[];
  const consultas = (data ?? []) as Consulta[];
  const pendientes = consultas.filter((c) => !c.respondida).length;
  const personas = await contactos(supabase);
  const aceptan = personas.filter((p) => p.novedades === "si").length;
  const descarga = "flex items-center gap-1.5 rounded-full px-4 py-2 font-label-md text-label-md uppercase tracking-wider";

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-4">
      <Encabezado ceja="Todos los que dejaron sus datos" titulo="Contactos" bajada="Las cartas y promociones se mandan desde Cartas, solo a quienes las aceptaron.">
        <a href="/api/admin/contactos?novedades=1" className={`${descarga} bg-primary text-surface`}>
          <span className="ms text-[16px]">download</span>
          Con novedades
        </a>
        <a href="/api/admin/contactos" className={`${descarga} bg-surface-container text-primary`}>
          <span className="ms text-[16px]">download</span>
          Todos
        </a>
      </Encabezado>
      {error && <p className="rounded-2xl bg-error-container px-3 py-2 font-body-md text-body-sm text-error">Falta correr la migración <b>0015_colores_y_consultas.sql</b> en Supabase.</p>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Indicador titulo="Contactos" icono="group" valor={personas.length} nota="Compras, consultas, cartas y lista de espera" />
        <Indicador titulo="Aceptan novedades" icono="mark_email_read" valor={aceptan} nota="Reciben las cartas" />
        <Indicador titulo="Consultas sin responder" icono="forum" valor={pendientes} nota="Del formulario de la web" />
      </div>

      {arrepentimientos.length > 0 && (
        <>
          <h2 className="font-headline-md text-headline-md italic text-primary">Arrepentimientos</h2>
          {arrepentimientos.map((a) => (
            <article key={a.id} className={`flex flex-col gap-2 rounded-2xl bg-surface-container-lowest p-4 shadow-sm ${a.estado === "resuelto" ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-body-md text-body-md font-bold text-primary">
                  {a.nombre} · {a.codigo}
                </span>
                <span className="font-label-sm text-label-sm text-outline">{fechaHora(a.created_at)}</span>
              </div>
              <p className="font-body-md text-body-md text-on-surface">
                {a.pedido ? (
                  <>
                    Pedido{" "}
                    <Link href={`/admin/pedidos/${a.pedido.id}`} className="underline underline-offset-4 hover:text-primary">
                      {numeroPedido(a.pedido.numero)}
                    </Link>
                    {a.pedido.entregado_at ? ` · entregado el ${fecha(a.pedido.entregado_at)}` : " · sin entregar"}
                  </>
                ) : (
                  <>No quedó claro qué pedido es{a.numero_pedido ? ` · escribió «${a.numero_pedido}»` : ""}. Buscalo en Pedidos por su mail o su nombre.</>
                )}
              </p>
              {a.motivo && <p className="whitespace-pre-wrap break-words font-body-md text-body-md text-on-surface">{a.motivo}</p>}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <a
                  href={`mailto:${encodeURIComponent(a.email)}?subject=${encodeURIComponent(`Tu arrepentimiento ${a.codigo}`)}`}
                  className="font-body-sm text-body-sm text-on-surface-variant underline underline-offset-4 hover:text-primary"
                >
                  {a.email}
                </a>
                <Accion accion={marcarArrepentimiento.bind(null, a.id, a.estado === "pendiente")} variante={a.estado === "pendiente" ? "primaria" : "secundaria"}>
                  {a.estado === "pendiente" ? "Marcar resuelto" : "Volver a pendiente"}
                </Accion>
              </div>
            </article>
          ))}
        </>
      )}

      <h2 className="font-headline-md text-headline-md italic text-primary">Consultas</h2>
      {!consultas.length && !error && <p className="font-body-md text-body-sm text-on-surface-variant">Todavía no llegó ninguna.</p>}
      {consultas.map((c) => (
        <article key={c.id} className={`flex flex-col gap-2 rounded-2xl bg-surface-container-lowest p-4 shadow-sm ${c.respondida ? "opacity-60" : ""}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-body-md text-body-md font-bold text-primary">{c.nombre || c.email}</span>
            <span className="font-label-sm text-label-sm text-outline">{fechaHora(c.created_at)}</span>
          </div>
          <p className="whitespace-pre-wrap break-words font-body-md text-body-md text-on-surface">{c.mensaje}</p>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex flex-wrap gap-3 font-body-sm text-body-sm text-on-surface-variant">
              <a href={`mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent("Tu consulta a Edén")}`} className="underline underline-offset-4 hover:text-primary">
                {c.email}
              </a>
              {c.telefono && <span>{c.telefono}</span>}
            </span>
            <Accion accion={marcarConsulta.bind(null, c.id, !c.respondida)} variante={c.respondida ? "secundaria" : "primaria"}>
              {c.respondida ? "Volver a pendiente" : "Marcar respondida"}
            </Accion>
          </div>
        </article>
      ))}

      <h2 className="mt-2 font-headline-md text-headline-md italic text-primary">Personas</h2>
      <div className="overflow-x-auto rounded-2xl bg-surface-container-lowest p-3 shadow-sm">
        <table className="w-full min-w-[640px] text-left font-body-sm text-body-sm">
          <thead className="font-label-sm text-label-sm uppercase tracking-wider text-outline">
            <tr>
              {["Persona", "Teléfono", "Origen", "Novedades", "Desde"].map((t) => (
                <th key={t} className="px-2 py-1.5 font-normal">{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {personas.slice(0, 200).map((p) => (
              <tr key={p.email ?? p.telefono} className="border-t border-surface-container-high">
                <td className="px-2 py-1.5">
                  <span className="block text-primary">{p.nombre || p.email || p.telefono}</span>
                  {p.nombre && p.email && <span className="block text-outline">{p.email}</span>}
                </td>
                <td className="px-2 py-1.5">{p.telefono}</td>
                <td className="px-2 py-1.5">{p.origenes.join(", ")}</td>
                <td className="px-2 py-1.5">{p.novedades === "si" ? "Sí" : p.novedades === "baja" ? "Baja" : "No"}</td>
                <td className="px-2 py-1.5">{fecha(p.desde)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {personas.length > 200 && <p className="px-2 pt-2 font-caption-italic text-[12px] italic text-outline">Se ven las 200 más nuevas; la descarga las trae todas.</p>}
      </div>
    </div>
  );
}
