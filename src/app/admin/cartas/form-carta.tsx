"use client";

import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect } from "react";
import { CampoFoto } from "@/app/admin/productos/foto";
import { Mensaje } from "@/components/accion";
import { guardarCarta } from "./acciones";

const etiqueta = "mb-0.5 block font-label-sm text-[10px] uppercase tracking-wider text-outline";
const campo = "w-full rounded-2xl bg-surface-container-lowest px-3 py-2 font-body-sm text-[14px] text-primary shadow-sm outline-none placeholder:italic placeholder:text-outline/70 focus:ring-2 focus:ring-secondary/40";

type CartaForm = { id: string; asunto: string; titulo: string; cuerpo: string; mes: string | null; numero: number | null; foto_path?: string | null; epigrafe?: string | null };

export function FormCarta({
  carta,
  conFoto = true,
  trabada = false,
  meses,
  numeroSugerido,
  mesSugerido,
}: {
  carta: CartaForm | null;
  /** Falso mientras no se corrió la migración 0026: se ocultan la foto y el epígrafe. */
  conFoto?: boolean;
  /** Programada o ya enviada: el mes y el número no se tocan (se mandan igual, sin cambios). */
  trabada?: boolean;
  meses: { valor: string; etiqueta: string }[];
  numeroSugerido: number;
  mesSugerido: string;
}) {
  const [estado, enviar, pendiente] = useActionState(guardarCarta, null);
  const router = useRouter();
  const creada = estado?.ok ? estado.id : undefined;

  // Una carta nueva recién guardada pasa a ser la abierta, con sus botones de prueba y envío.
  useEffect(() => {
    if (creada && creada !== carta?.id) router.replace(`/admin/cartas?carta=${creada}`);
  }, [creada, carta?.id, router]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const datos = new FormData(e.currentTarget);
        startTransition(() => enviar(datos));
      }}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="id" value={carta?.id ?? ""} />
      <div className="grid grid-cols-2 gap-3">
        <label>
          <span className={etiqueta}>Mes (al programarla toma el del día que sale)</span>
          {trabada && <input type="hidden" name="mes" value={carta?.mes ?? ""} />}
          <select name={trabada ? undefined : "mes"} disabled={trabada} defaultValue={carta ? (carta.mes ?? "") : mesSugerido} className={`${campo} disabled:opacity-60`}>
            <option value="">Sin mes</option>
            {meses.map((m) => (
              <option key={m.valor} value={m.valor}>
                {m.etiqueta}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className={etiqueta}>Número de carta</span>
          <input name="numero" type="number" inputMode="numeric" min={1} max={999} readOnly={trabada} defaultValue={carta ? (carta.numero ?? "") : numeroSugerido} className={`${campo} read-only:opacity-60`} />
        </label>
      </div>
      <label>
        <span className={etiqueta}>Asunto (lo que se ve en la bandeja)</span>
        <input name="asunto" required maxLength={120} defaultValue={carta?.asunto} placeholder="Carta de diciembre: volver a casa" className={campo} data-autofocus />
      </label>
      <label>
        <span className={etiqueta}>Título (lo que va entre *asteriscos* sale en cursiva en la web)</span>
        <input name="titulo" required maxLength={120} defaultValue={carta?.titulo} placeholder="De vuelta al jardín, *al lugar de origen*" className={campo} />
      </label>
      <label>
        <span className={etiqueta}>Carta completa</span>
        <textarea name="cuerpo" required rows={18} maxLength={20000} defaultValue={carta?.cuerpo} placeholder="Escribí acá la carta. Los links que pegues quedan clickeables." className={`${campo} resize-y leading-relaxed`} />
      </label>
      {conFoto && (
        <div className="flex flex-col gap-3 rounded-2xl bg-surface-container-lowest p-3 shadow-sm">
          <CampoFoto actual={carta?.foto_path ? `/img/bo/${carta.foto_path}` : null} etiqueta="Foto grande de la carta (si no ponés ninguna, va la de la Carta I)" />
          <label>
            <span className={etiqueta}>Epígrafe (debajo de la foto, en dos líneas)</span>
            <textarea name="epigrafe" rows={2} maxLength={200} defaultValue={carta?.epigrafe ?? ""} placeholder={"Jardín, Edén\nColección I · De regreso al jardín"} className={`${campo} resize-y`} />
          </label>
        </div>
      )}
      <details className="rounded-2xl bg-surface-container-lowest px-3 py-2 font-body-sm text-[13px] text-primary shadow-sm">
        <summary className="cursor-pointer font-label-sm text-[10px] uppercase tracking-wider text-outline">Cómo se escribe</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-4">
          <li>Una línea en blanco entre párrafos.</li>
          <li>
            Versículo: empezá el párrafo con <b>&gt;</b> y poné la cita al final después de una raya: <i>&gt; Jesús es el camino, la verdad y la vida. — Juan 14:6</i>
          </li>
          <li>
            Frase resaltada: el párrafo entero entre asteriscos: <i>*El jardín no desapareció; pero el acceso sí.*</i>
          </li>
          <li>
            Nueva parte de la carta: una línea con <b>---</b>
          </li>
        </ul>
      </details>
      <button disabled={pendiente} className="rounded-full bg-primary py-2.5 font-label-sm text-[11px] font-bold uppercase tracking-widest text-on-primary shadow-sm transition-all hover:bg-primary-container disabled:opacity-50">
        {pendiente ? "Guardando…" : "Guardar y ver cómo queda"}
      </button>
      <Mensaje estado={estado} />
    </form>
  );
}
