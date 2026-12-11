import Link from "next/link";
import { Encabezado } from "@/components/stitch";
import { requireAdmin } from "@/lib/auth";
import { conCredenciales } from "@/lib/envios/apis";
import { leerEmpresas, leerPaquetes } from "@/lib/envios/cotizar";
import { EMPRESAS } from "@/lib/envios/empresas";
import { FormEnvios } from "./form";
import { FormEmpresa, FormOrigen } from "./form-empresas";

export const metadata = { title: "Envíos · Edén" };

const tarjeta = "flex flex-col gap-3 rounded-2xl bg-surface-container-low p-4 shadow-sm";

export default async function Envios() {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.from("ajustes").select("envio_tarifas, envio_gratis_desde").eq("id", 1).maybeSingle();
  const sinMigracion = Boolean(error);
  // Aparte: sin la migración 0021 la página sigue mostrando la tabla general.
  const { data: nuevo, error: errorNuevo } = await supabase
    .from("ajustes")
    .select("envio_cp_origen, envio_paquetes, envio_empresas")
    .eq("id", 1)
    .maybeSingle();
  const sinEmpresas = Boolean(errorNuevo);
  const empresas = leerEmpresas(nuevo?.envio_empresas);

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-4">
      <Link
        href="/admin/ajustes"
        className="inline-flex items-center gap-space-xs font-label-md text-label-md uppercase text-on-surface-variant transition-colors hover:text-on-surface"
      >
        <span className="ms text-[18px]">arrow_back</span>
        Ajustes
      </Link>
      <Encabezado
        ceja="Lo que paga quien compra en la web"
        titulo="Envíos"
        bajada="En el checkout, quien compra elige la empresa y ve el precio a su código postal. Se suma al total que paga."
      />

      {sinMigracion && (
        <p className="rounded-2xl bg-error-container px-4 py-3 font-body-md text-body-sm text-error">
          Falta correr la migración <b>0006_tienda_completa.sql</b> en Supabase: hasta entonces no se pueden guardar las tarifas.
        </p>
      )}
      {!sinMigracion && sinEmpresas && (
        <p className="rounded-2xl bg-error-container px-4 py-3 font-body-md text-body-sm text-error">
          Falta correr la migración <b>0021_envios_por_empresa.sql</b> en Supabase: hasta entonces el checkout usa solo la tabla general de abajo.
        </p>
      )}

      <section className="space-y-2">
        <h2 className="font-label-md text-label-md uppercase tracking-wider text-on-surface-variant">Empresas</h2>
        {EMPRESAS.map((e) => (
          <article key={e.id} className={tarjeta}>
            <FormEmpresa
              id={e.id}
              nombre={e.nombre}
              api={e.api}
              credenciales={conCredenciales(e.id)}
              config={empresas[e.id]}
              deshabilitado={sinEmpresas}
            />
          </article>
        ))}
        <p className="flex items-start gap-2 rounded-2xl bg-surface-container px-4 py-3 font-caption-italic text-[13px] italic text-on-surface-variant">
          <span className="ms mt-px text-[16px] not-italic text-outline">info</span>
          Con las credenciales de la empresa cargadas en Vercel, el precio se pide en vivo (a domicilio y a sucursal). Sin
          credenciales, o si la empresa no responde, se usa su tabla por provincia.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="font-label-md text-label-md uppercase tracking-wider text-on-surface-variant">Origen y medidas</h2>
        <article className={tarjeta}>
          <FormOrigen
            cpOrigen={(nuevo?.envio_cp_origen as string | null | undefined) ?? null}
            paquetes={leerPaquetes(nuevo?.envio_paquetes)}
            deshabilitado={sinEmpresas}
          />
        </article>
      </section>

      <section className="space-y-2">
        <h2 className="font-label-md text-label-md uppercase tracking-wider text-on-surface-variant">Envío gratis y tabla general</h2>
        <article className={tarjeta}>
          <FormEnvios
            tarifas={(data?.envio_tarifas as Record<string, number> | undefined) ?? {}}
            gratisDesde={(data?.envio_gratis_desde as number | null | undefined) ?? null}
            deshabilitado={sinMigracion}
          />
        </article>
        <p className="flex items-start gap-2 rounded-2xl bg-surface-container px-4 py-3 font-caption-italic text-[13px] italic text-on-surface-variant">
          <span className="ms mt-px text-[16px] not-italic text-outline">info</span>
          El envío gratis se aplica a la opción más barata. La tabla general se usa solo cuando ninguna empresa llega a esa provincia; sin precio
          ahí, el envío se coordina por WhatsApp.
        </p>
      </section>
    </div>
  );
}
