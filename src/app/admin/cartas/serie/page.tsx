import Link from "next/link";
import { Accion } from "@/components/accion";
import { Encabezado, Indicador } from "@/components/stitch";
import { requireAdmin } from "@/lib/auth";
import { casillasPrueba } from "@/lib/mails/remitentes";
import { mailDePaso, serieConfigurada } from "@/lib/serie";
import { agregarPaso, borrarPaso, prenderPaso, probarPaso } from "../acciones";
import { FormPaso } from "./form-paso";

export const metadata = { title: "Serie automática · Edén" };

type Paso = { paso: number; asunto: string; titulo: string; cuerpo: string; carta_web: number | null; dias: number; activa: boolean };
type Envio = { paso: number; estado: "enviando" | "enviado" | "error" };

/** Cartas que hay en la web (para elegir a cuál lleva el botón). Cuando Mich escriba más, se suben acá. */
const CARTAS_WEB = 5;

const cuando = (p: Paso) =>
  p.paso === 0 ? (p.dias === 0 ? "El día que se suscribe" : `${p.dias} días después de suscribirse`) : `${p.dias} ${p.dias === 1 ? "día" : "días"} después del anterior`;

export default async function Serie({ searchParams }: PageProps<"/admin/cartas/serie">) {
  const { supabase } = await requireAdmin();
  const sp = await searchParams;
  const [{ data: dPasos, error }, { data: dEnvios }, { count: enSerie }] = await Promise.all([
    supabase.from("serie_cartas").select("paso, asunto, titulo, cuerpo, carta_web, dias, activa").order("paso"),
    supabase.from("serie_envios").select("paso, estado").limit(20000),
    supabase.from("suscriptores").select("email", { count: "exact", head: true }).is("baja_at", null).not("serie_desde", "is", null),
  ]);
  const pasos = (dPasos ?? []) as Paso[];
  const envios = (dEnvios ?? []) as Envio[];
  const elegido = pasos.find((p) => String(p.paso) === sp.paso) ?? pasos[0] ?? null;
  const vista = elegido ? mailDePaso(elegido, "#") : null;
  const enviadosDe = (n: number) => envios.filter((e) => e.paso === n && e.estado === "enviado").length;
  const errores = envios.filter((e) => e.estado === "error").length;
  const ultimo = pasos.at(-1)?.paso;
  const tarjeta = "flex flex-col gap-2 rounded-2xl bg-surface-container-low p-4 shadow-sm";
  const rotulo = "font-label-sm text-label-sm uppercase tracking-wider text-outline";

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4">
      <Encabezado
        ceja="Cartas del jardín"
        titulo="Serie automática"
        bajada="Cada persona que se suscribe recibe los pasos en orden, de a uno: el próximo sale los días que digas después del anterior. Solo salen los pasos prendidos, entre las 9 y las 21."
      >
        <Link href="/admin/cartas" className="flex items-center gap-1.5 rounded-full bg-surface-container-high px-4 py-2 font-label-md text-label-md uppercase tracking-wider text-primary">
          <span className="ms text-[16px]">arrow_back</span>
          Cartas
        </Link>
      </Encabezado>

      {error && <p className="rounded-2xl bg-error-container px-3 py-2 font-body-md text-body-sm text-error">Falta correr la migración <b>0018_serie_cartas.sql</b> en Supabase.</p>}
      {!error && !serieConfigurada() && <p className="rounded-2xl bg-error-container px-3 py-2 font-body-md text-body-sm text-error">Faltan RESEND_API_KEY_CARTAS, RESEND_SEGMENTO_CARTAS o CRON_SECRET: la serie no manda nada hasta que estén.</p>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Indicador titulo="En la serie" icono="group" valor={enSerie ?? 0} nota="Suscriptores activos" />
        <Indicador titulo="Pasos prendidos" icono="toggle_on" valor={pasos.filter((p) => p.activa).length} nota={`de ${pasos.length}`} />
        <Indicador titulo="Mails enviados" icono="mark_email_read" valor={envios.filter((e) => e.estado === "enviado").length} nota={errores ? `${errores} con error (se reintentan)` : "Sin errores"} />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-5">
          <article className={tarjeta}>
            <div className="flex items-center justify-between gap-2">
              <span className={rotulo}>Pasos</span>
              {!error && (
                <Accion accion={agregarPaso} variante="secundaria" className="!px-2 !py-0.5 !text-[10px]">
                  Agregar paso
                </Accion>
              )}
            </div>
            <ol className="flex flex-col gap-1.5">
              {pasos.map((p) => (
                <li key={p.paso}>
                  <Link
                    href={`/admin/cartas/serie?paso=${p.paso}`}
                    className={`flex items-center justify-between gap-2 rounded-2xl px-3 py-2 shadow-sm transition-colors ${elegido?.paso === p.paso ? "bg-surface-container-high" : "bg-surface-container-lowest hover:bg-surface-container"}`}
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-body-sm text-[13px] font-medium text-primary">
                        {p.paso + 1}. {p.asunto}
                      </span>
                      <span className="font-caption-italic text-[11px] italic text-outline">
                        {cuando(p)} · {enviadosDe(p.paso)} enviados
                      </span>
                    </span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 font-label-sm text-[10px] uppercase ${p.activa ? "bg-tertiary-fixed text-tertiary" : "bg-surface-container-high text-outline"}`}>{p.activa ? "Prendido" : "Apagado"}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </article>

          {elegido && (
            <article className={tarjeta}>
              <span className={rotulo}>Paso {elegido.paso + 1}</span>
              <FormPaso key={elegido.paso} paso={elegido} cartasWeb={CARTAS_WEB} />
              <div className="flex flex-wrap items-center gap-2 border-t border-surface-variant/60 pt-3">
                <Accion
                  accion={prenderPaso.bind(null, elegido.paso, !elegido.activa)}
                  variante={elegido.activa ? "secundaria" : "primaria"}
                  confirmar={elegido.activa ? undefined : `¿Prender «${elegido.asunto}»? Empieza a salir solo a quienes les toque.`}
                >
                  <span className="ms text-[15px]">{elegido.activa ? "pause" : "play_arrow"}</span>
                  <span>{elegido.activa ? "Apagar" : "Prender"}</span>
                </Accion>
                {casillasPrueba().length > 0 && (
                  <Accion accion={probarPaso.bind(null, elegido.paso)} variante="secundaria">
                    <span className="ms text-[15px]">forward_to_inbox</span>
                    <span>Mandarme una prueba</span>
                  </Accion>
                )}
                {elegido.paso === ultimo && enviadosDe(elegido.paso) === 0 && (
                  <Accion accion={borrarPaso.bind(null, elegido.paso)} variante="peligro" confirmar="¿Eliminar este paso?">
                    Eliminar
                  </Accion>
                )}
              </div>
            </article>
          )}
        </div>

        <article className="flex min-w-0 flex-col gap-2 rounded-2xl bg-surface-container-low p-3 shadow-sm lg:sticky lg:top-20 lg:col-span-7">
          {vista ? (
            <>
              <span className="px-1 font-label-sm text-label-sm uppercase tracking-wider text-outline">Asunto: {vista.asunto}</span>
              <iframe title="Vista previa del paso" srcDoc={vista.html} sandbox="" className="h-[720px] w-full rounded-2xl bg-white" />
            </>
          ) : (
            <p className="py-20 text-center font-caption-italic text-caption-italic italic text-outline">Todavía no hay pasos.</p>
          )}
        </article>
      </div>
    </div>
  );
}
