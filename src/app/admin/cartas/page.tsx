import Link from "next/link";
import { Accion } from "@/components/accion";
import { Encabezado, Indicador } from "@/components/stitch";
import { requireAdmin } from "@/lib/auth";
import { cartasConfiguradas } from "@/lib/cartas";
import { fecha, fechaHora } from "@/lib/format";
import { mailCarta } from "@/lib/mails/plantillas";
import { casillasPrueba, direccionDe } from "@/lib/mails/remitentes";
import { diaWeb, faltaColumnaFoto, faltaColumnaHora, horaDe, hoyArgentina, mesArgentina, nombreMes, publicadaEnWeb } from "@/lib/carta-formato";
import { actualizarBajas, borrarCarta, probarCarta } from "./acciones";
import { FormCarta } from "./form-carta";
import { Programar } from "./programar";

export const metadata = { title: "Cartas · Edén" };
// «Mandar ahora» espera a que Resend reciba el envío a todos.
export const maxDuration = 120;

type Carta = {
  id: string;
  asunto: string;
  titulo: string;
  cuerpo: string;
  estado: "borrador" | "enviando" | "enviada";
  destinatarios: number | null;
  enviada_at: string | null;
  created_at: string;
  mes: string | null;
  numero: number | null;
  programada: boolean;
  foto_path?: string | null;
  epigrafe?: string | null;
  /** Cuándo sale (o salió). Vacío: programada sin hora, sale el día 1 de su mes a las 9 o en la próxima hora. */
  sale_at?: string | null;
  web_al_salir?: boolean;
};

/** Día y hora que se proponen al programar: los que ya tiene; si no, el día 1 de su mes a las 9 o, si ya empezó, la próxima hora en punto (entre las 9 y las 21). */
function propuesta(c: Carta): { dia: string; hora: string } {
  if (c.sale_at) return { dia: hoyArgentina(new Date(c.sale_at)), hora: horaDe(new Date(c.sale_at)) };
  if (c.mes && c.mes > mesArgentina()) return { dia: c.mes, hora: "09:00" };
  const ahora = new Date();
  const h = Number(horaDe(ahora).slice(0, 2)) + 1;
  if (h > 21) return { dia: hoyArgentina(new Date(ahora.getTime() + 24 * 60 * 60 * 1000)), hora: "09:00" };
  return { dia: hoyArgentina(ahora), hora: `${String(Math.max(h, 9)).padStart(2, "0")}:00` };
}

/** Meses para elegir: desde el pasado hasta un año adelante ("2027-01-01" → "Enero 2027"). */
function mesesParaElegir(): { valor: string; etiqueta: string }[] {
  const [a, m] = mesArgentina().split("-").map(Number);
  return Array.from({ length: 15 }, (_, i) => {
    const d = new Date(Date.UTC(a, m - 3 + i, 1));
    const valor = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
    return { valor, etiqueta: nombreMes(valor) };
  });
}
const diaMes = (mes: string, dia: string) => `${dia}/${Number(mes.slice(5, 7))}`;
type Suscriptor = { email: string; created_at: string; baja_at: string | null };

const ETIQUETA = {
  borrador: "bg-surface-container-high text-outline",
  programada: "bg-secondary-fixed text-secondary",
  enviando: "bg-secondary-fixed text-secondary",
  enviada: "bg-tertiary-fixed text-tertiary",
} as const;

export default async function Cartas({ searchParams }: PageProps<"/admin/cartas">) {
  const { supabase } = await requireAdmin();
  const sp = await searchParams;
  const BASE = "id, asunto, titulo, cuerpo, estado, destinatarios, enviada_at, created_at, mes, numero, programada";
  const leerCartas = (cols: string) => supabase.from("cartas").select(cols).order("mes", { ascending: false, nullsFirst: true }).order("created_at", { ascending: false });
  const [conHora, { data: dSuscriptores }] = await Promise.all([
    leerCartas(`${BASE}, foto_path, epigrafe, sale_at, web_al_salir`),
    supabase.from("suscriptores").select("email, created_at, baja_at").order("created_at", { ascending: false }).limit(5000),
  ]);
  // Sin la migración 0029 (día y hora) la página anda igual; al programar avisa que falta.
  const primero = faltaColumnaHora(conHora.error) ? await leerCartas(`${BASE}, foto_path, epigrafe`) : conHora;
  // Sin la migración 0026 (foto y epígrafe) la página anda igual, sin esos campos.
  const sinFotos = faltaColumnaFoto(primero.error);
  const { data: dCartas, error } = sinFotos ? await leerCartas(BASE) : primero;
  const cartas = (dCartas ?? []) as unknown as Carta[];
  const suscriptores = (dSuscriptores ?? []) as Suscriptor[];
  const activos = suscriptores.filter((s) => !s.baja_at);
  const abierta = typeof sp.carta === "string" ? (cartas.find((c) => c.id === sp.carta) ?? null) : null;
  const vista = abierta ? mailCarta(abierta, "#") : null;
  const meses = mesesParaElegir();
  const numeroSugerido = Math.max(0, ...cartas.map((c) => c.numero ?? 0)) + 1;
  const mesSugerido = meses.find((m) => m.valor > mesArgentina() && !cartas.some((c) => c.mes === m.valor))?.valor ?? "";
  const estadoDe = (c: Carta) => (c.estado !== "borrador" ? c.estado : c.programada ? "programada" : "borrador");
  // La que recibe quien se suscribe ahora: la última que salió este mes.
  const ultimaDelMes = cartas.filter((c) => c.estado === "enviada" && c.mes === mesArgentina()).sort((a, b) => (b.enviada_at ?? "").localeCompare(a.enviada_at ?? ""))[0];
  // Programada antes de que se pudiera elegir la hora, y su mes ya pasó: así no sale nunca.
  const mesPasado = Boolean(abierta?.mes && !abierta.sale_at && abierta.mes < mesArgentina());
  const cuandoSale = abierta?.sale_at ? `el ${fechaHora(abierta.sale_at)}` : abierta?.mes && abierta.mes > mesArgentina() ? `el ${diaMes(abierta.mes, "1")} a las 9` : "en la próxima hora, entre las 9 y las 21";
  const tarjeta = "flex flex-col gap-2 rounded-2xl bg-surface-container-low p-4 shadow-sm";
  const rotulo = "font-label-sm text-label-sm uppercase tracking-wider text-outline";

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4">
      <Encabezado ceja="Para quienes se suscribieron" titulo="Cartas del jardín" bajada={`Mandá todas las que quieras: elegí el día y la hora, o mandala en el momento. Sale por mail a todos y después aparece en la web. Quien se suscribe recibe al toque la última del mes. Salen desde ${direccionDe("carta")}, solo si están programadas.`}>
        <Link href="/admin/cartas" className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 font-label-md text-label-md uppercase tracking-wider text-surface">
          <span className="ms text-[16px]">edit</span>
          Nueva carta
        </Link>
      </Encabezado>

      {error && <p className="rounded-2xl bg-error-container px-3 py-2 font-body-md text-body-sm text-error">Falta correr la migración <b>0018_carta_del_mes.sql</b> en Supabase.</p>}
      {sinFotos && !error && <p className="rounded-2xl bg-error-container px-3 py-2 font-body-md text-body-sm text-error">Para sumar la foto y el epígrafe de cada carta falta correr la migración <b>0026_carta_foto.sql</b> en Supabase.</p>}
      {!cartasConfiguradas() && <p className="rounded-2xl bg-error-container px-3 py-2 font-body-md text-body-sm text-error">Faltan RESEND_API_KEY_CARTAS y RESEND_SEGMENTO_CARTAS para poder enviar.</p>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Indicador titulo="Suscriptores" icono="group" valor={activos.length} nota="Hasta 1.000 es gratis en Resend" />
        <Indicador titulo="Bajas" icono="person_off" valor={suscriptores.length - activos.length} nota="Se actualizan al enviar" />
        <Indicador titulo="Cartas enviadas" icono="drafts" valor={cartas.filter((c) => c.estado === "enviada").length} nota={`${cartas.filter((c) => c.estado === "borrador" && c.programada).length} programadas · ${cartas.filter((c) => c.estado === "borrador" && !c.programada).length} en borrador`} />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-5">
          <article className={tarjeta}>
            <span className={rotulo}>{abierta ? (abierta.numero ? `Carta ${abierta.numero}` : "Carta") : "Nueva carta"}</span>
            {abierta && (abierta.mes || abierta.programada) && (
              <p className="rounded-2xl bg-surface-container-lowest px-3 py-2 font-body-sm text-[13px] text-primary shadow-sm">
                {abierta.estado !== "borrador"
                  ? `Salió por mail el ${abierta.enviada_at ? fechaHora(abierta.enviada_at) : "—"}${abierta.destinatarios != null ? ` a ${abierta.destinatarios} personas` : ""}.${abierta.id === ultimaDelMes?.id ? " Quien se suscriba este mes la recibe al toque." : ""}`
                  : !abierta.programada
                    ? "Borrador: no sale por mail ni se ve en la web hasta que la programes o la mandes."
                    : mesPasado
                      ? `${nombreMes(abierta.mes ?? "")} ya pasó: así no sale por mail. Elegí abajo un día y una hora, o mandala ahora.`
                      : `Programada: sale por mail ${cuandoSale}.`}
                {abierta.programada && abierta.mes && (abierta.estado !== "borrador" || !mesPasado) && ` ${!publicadaEnWeb(abierta.mes, abierta.web_al_salir, abierta.estado === "borrador" && abierta.sale_at ? new Date(abierta.sale_at) : undefined) ? `En la web desde el ${diaMes(diaWeb(abierta.mes), "5")}.` : abierta.estado === "borrador" ? "En la web, apenas salga." : "Ya está en la web."}`}
              </p>
            )}
            <FormCarta key={abierta?.id ?? "nueva"} carta={abierta} conFoto={!sinFotos} trabada={Boolean(abierta && (abierta.programada || abierta.estado !== "borrador"))} meses={meses} numeroSugerido={numeroSugerido} mesSugerido={mesSugerido} />
            {abierta?.estado === "borrador" && (
              <Programar key={`${abierta.id}-${abierta.programada}-${abierta.sale_at ?? ""}`} id={abierta.id} programada={abierta.programada} {...propuesta(abierta)} hoy={hoyArgentina()} personas={activos.length} />
            )}
            {abierta && (
              <div className="flex flex-wrap items-center gap-2 border-t border-surface-variant/60 pt-3">
                {casillasPrueba().length > 0 && (
                  <Accion accion={probarCarta.bind(null, abierta.id)} variante="secundaria">
                    <span className="ms text-[15px]">forward_to_inbox</span>
                    <span>Mandarme una prueba</span>
                  </Accion>
                )}
                {abierta.estado === "borrador" && !abierta.programada && (
                  <Accion accion={borrarCarta.bind(null, abierta.id)} variante="peligro" confirmar="¿Eliminar este borrador?">
                    Eliminar
                  </Accion>
                )}
              </div>
            )}
          </article>

          <article className={tarjeta}>
            <span className={rotulo}>Cartas</span>
            {cartas.length === 0 ? (
              <p className="py-4 text-center font-caption-italic text-[13px] italic text-outline">Todavía no escribiste ninguna.</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {cartas.map((c) => (
                  <li key={c.id}>
                    <Link href={`/admin/cartas?carta=${c.id}`} className={`flex items-center justify-between gap-2 rounded-2xl px-3 py-2 shadow-sm transition-colors ${abierta?.id === c.id ? "bg-surface-container-high" : "bg-surface-container-lowest hover:bg-surface-container"}`}>
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate font-body-sm text-[13px] font-medium text-primary">{c.asunto}</span>
                        <span className="font-caption-italic text-[11px] italic text-outline">
                          {c.estado === "borrador" && c.programada && c.sale_at ? `Sale el ${fechaHora(c.sale_at)}` : c.mes ? nombreMes(c.mes) : `Sin mes · ${fecha(c.created_at)}`}
                          {c.destinatarios != null && ` · ${c.destinatarios} personas`}
                        </span>
                      </span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 font-label-sm text-[10px] uppercase ${ETIQUETA[estadoDe(c)]}`}>{estadoDe(c)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </article>

          <article className={tarjeta}>
            <div className="flex items-center justify-between gap-2">
              <span className={rotulo}>Suscriptores</span>
              <Accion accion={actualizarBajas} variante="secundaria" className="!px-2 !py-0.5 !text-[10px]">
                Actualizar bajas
              </Accion>
            </div>
            {suscriptores.length === 0 ? (
              <p className="py-4 text-center font-caption-italic text-[13px] italic text-outline">Aparecen acá cuando se anotan en la web.</p>
            ) : (
              <ul className="flex max-h-72 flex-col overflow-y-auto">
                {suscriptores.slice(0, 200).map((s) => (
                  <li key={s.email} className="flex items-center justify-between gap-2 border-b border-surface-variant/50 py-1.5">
                    <span className={`truncate font-body-sm text-[13px] ${s.baja_at ? "text-outline line-through" : "text-primary"}`}>{s.email}</span>
                    <span className="shrink-0 font-label-sm text-[11px] text-outline">{s.baja_at ? "Baja" : fecha(s.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </article>
        </div>

        <article className="flex min-w-0 flex-col gap-2 rounded-2xl bg-surface-container-low p-3 shadow-sm lg:sticky lg:top-20 lg:col-span-7">
          {vista ? (
            <>
              <span className="px-1 font-label-sm text-label-sm uppercase tracking-wider text-outline">Asunto: {vista.asunto}</span>
              <iframe title="Vista previa de la carta" srcDoc={vista.html} sandbox="" className="h-[720px] w-full rounded-2xl bg-white" />
            </>
          ) : (
            <p className="py-20 text-center font-caption-italic text-caption-italic italic text-outline">Guardá la carta para ver cómo queda en el mail.</p>
          )}
        </article>
      </div>
    </div>
  );
}
