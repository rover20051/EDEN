import Link from "next/link";
import { Accion } from "@/components/accion";
import { Encabezado, Indicador } from "@/components/stitch";
import { requireAdmin } from "@/lib/auth";
import { fechaHora, numeroPedido } from "@/lib/format";
import { publicarResena } from "./acciones";

export const metadata = { title: "Reseñas · Edén" };

type Resena = {
  id: string;
  nombre: string;
  estrellas: number;
  texto: string;
  foto_path: string | null;
  permiso_publicar: boolean;
  publicada: boolean;
  created_at: string;
  pedidos: { id: string; numero: number } | null;
};

export default async function Resenas() {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from("resenas")
    .select("id, nombre, estrellas, texto, foto_path, permiso_publicar, publicada, created_at, pedidos(id, numero)")
    .order("created_at", { ascending: false })
    .limit(200);
  const resenas = (data ?? []) as unknown as Resena[];
  // Fotos en bucket privado: links firmados por una hora, solo para el back office.
  const paths = resenas.map((r) => r.foto_path).filter((p): p is string => !!p);
  const firmadas = paths.length ? (await supabase.storage.from("resenas").createSignedUrls(paths, 3600)).data ?? [] : [];
  const fotoDe = (p: string | null) => (p ? firmadas.find((f) => f.path === p)?.signedUrl ?? null : null);
  const promedio = resenas.length ? resenas.reduce((s, r) => s + r.estrellas, 0) / resenas.length : 0;

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-4">
      <Encabezado
        ceja="Lo que cuentan las clientas"
        titulo="Reseñas"
        bajada="Llegan desde el mail «Tu pedido llegó». Ninguna se ve en la web: acá eligen cuáles se podrán mostrar, solo entre las que dieron permiso."
      />
      {error && <p className="rounded-2xl bg-error-container px-3 py-2 font-body-md text-body-sm text-error">Falta correr la migración <b>0025_resenas.sql</b> en Supabase.</p>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Indicador titulo="Reseñas" icono="reviews" valor={resenas.length} nota="Desde el mail de entregado" />
        <Indicador titulo="Promedio" icono="star" valor={resenas.length ? promedio.toLocaleString("es-AR", { maximumFractionDigits: 1 }) : "—"} nota="De 1 a 5 estrellas" />
        <Indicador titulo="Para mostrar" icono="visibility" valor={resenas.filter((r) => r.publicada).length} nota="Elegidas por ustedes" />
      </div>
      {!resenas.length && !error && <p className="font-body-md text-body-sm text-on-surface-variant">Todavía no llegó ninguna.</p>}
      {resenas.map((r) => {
        const foto = fotoDe(r.foto_path);
        return (
          <article key={r.id} className="flex flex-col gap-2 rounded-2xl bg-surface-container-lowest p-4 shadow-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-body-md text-body-md font-bold text-primary">
                {r.nombre} <span className="font-normal text-[#9C7B31]">{"★".repeat(r.estrellas)}{"☆".repeat(5 - r.estrellas)}</span>
              </span>
              <span className="font-label-sm text-label-sm text-outline">{fechaHora(r.created_at)}</span>
            </div>
            <p className="whitespace-pre-wrap break-words font-body-md text-body-md text-on-surface">{r.texto}</p>
            {foto && (
              <a href={foto} target="_blank" rel="noreferrer" className="self-start">
                <img src={foto} alt={`Foto de ${r.nombre}`} className="max-h-48 w-auto rounded-xl" />
              </a>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex flex-wrap gap-3 font-body-sm text-body-sm text-on-surface-variant">
                {r.pedidos && (
                  <Link href={`/admin/pedidos/${r.pedidos.id}`} className="underline underline-offset-4 hover:text-primary">
                    Pedido {numeroPedido(r.pedidos.numero)}
                  </Link>
                )}
                <span>{r.permiso_publicar ? "Dio permiso para mostrarla" : "No dio permiso para mostrarla"}</span>
              </span>
              {r.permiso_publicar && (
                <Accion accion={publicarResena.bind(null, r.id, !r.publicada)} variante={r.publicada ? "secundaria" : "primaria"}>
                  {r.publicada ? "No mostrar" : "Elegir para mostrar"}
                </Accion>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
