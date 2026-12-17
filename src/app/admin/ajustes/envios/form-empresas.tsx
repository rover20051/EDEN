"use client";

import { useState, useTransition } from "react";
import { useToast } from "@/components/toasts";
import type { ConfigEmpresa, Medidas, Paquetes } from "@/lib/envios/empresas";
import { PROVINCIAS } from "@/lib/provincias";
import { guardarEmpresaEnvio, guardarOrigenEnvios } from "./acciones";

const rotulo = "font-label-sm text-label-sm uppercase tracking-wider text-outline";
const aTexto = (n: number | null | undefined) => (n == null ? "" : n.toLocaleString("es-AR"));
const aNumero = (s: string) => {
  const d = s.replace(/\D/g, "");
  return d === "" ? null : Number(d);
};
const prolijo = (s: string) => aTexto(aNumero(s));
const CORTO: Record<string, string> = { "Ciudad Autónoma de Buenos Aires": "CABA" };
const pildora =
  "flex items-center gap-1 rounded-full bg-surface-container-lowest px-3 py-1.5 shadow-sm focus-within:ring-1 focus-within:ring-secondary";
const entrada = "w-full min-w-0 bg-transparent font-code-num text-code-num text-primary placeholder:text-outline focus:outline-none";

function BotonGuardar({ pendiente, deshabilitado, texto }: { pendiente: boolean; deshabilitado: boolean; texto: string }) {
  return (
    <button
      disabled={pendiente || deshabilitado}
      className="flex items-center gap-space-xs rounded-full bg-primary px-4 py-2 font-label-md text-label-md uppercase tracking-wider text-surface shadow-sm transition-all hover:bg-primary-container disabled:opacity-50"
    >
      <span className="ms text-[16px]">save</span>
      <span>{pendiente ? "Guardando…" : texto}</span>
    </button>
  );
}

const TIPOS = [
  ["biblia", "Biblia"],
  ["journal", "Journal"],
  ["otro", "Otros productos"],
] as const;
const CAMPOS_MEDIDAS: [keyof Medidas, string, string][] = [
  ["peso_g", "Peso", "g"],
  ["largo", "Largo", "cm"],
  ["ancho", "Ancho", "cm"],
  ["alto", "Alto", "cm"],
];

/** Desde dónde sale el paquete y cuánto pesa y mide cada pieza embalada: lo piden las cotizaciones en vivo. */
export function FormOrigen({ cpOrigen, paquetes, deshabilitado }: { cpOrigen: string | null; paquetes: Paquetes; deshabilitado: boolean }) {
  const [cp, setCp] = useState(cpOrigen ?? "");
  const [valores, setValores] = useState(() =>
    Object.fromEntries(TIPOS.flatMap(([t]) => CAMPOS_MEDIDAS.map(([c]) => [`${t}.${c}`, String(paquetes[t][c]).replace(".", ",")]))),
  );
  const [embalaje, setEmbalaje] = useState(String(paquetes.embalaje_g));
  const [pendiente, iniciar] = useTransition();
  const toast = useToast();
  const num = (s: string) => Number(s.replace(",", ".")) || 0;

  const guardar = (e: React.FormEvent) => {
    e.preventDefault();
    const medidas = (t: (typeof TIPOS)[number][0]) => ({
      peso_g: Math.round(num(valores[`${t}.peso_g`])),
      largo: num(valores[`${t}.largo`]),
      ancho: num(valores[`${t}.ancho`]),
      alto: num(valores[`${t}.alto`]),
    });
    iniciar(async () => {
      const r = await guardarOrigenEnvios({
        cp_origen: cp.trim() || null,
        paquetes: { biblia: medidas("biblia"), journal: medidas("journal"), otro: medidas("otro"), embalaje_g: Math.round(num(embalaje)) },
      });
      if (r.ok) toast.ok(r.mensaje);
      else toast.error(r.error);
    });
  };

  return (
    <form onSubmit={guardar} className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="flex flex-col gap-1.5 rounded-2xl bg-surface-container p-3">
          <span className={rotulo}>Código postal de origen</span>
          <span className={pildora}>
            <input value={cp} onChange={(e) => setCp(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" placeholder="1425" className={entrada} />
          </span>
          <span className="font-caption-italic text-[12px] italic text-outline">Desde donde despachan. Sin él no se cotiza en vivo (se usan las tablas).</span>
        </label>
        <label className="flex flex-col gap-1.5 rounded-2xl bg-surface-container p-3">
          <span className={rotulo}>Embalaje (caja, papel, moño)</span>
          <span className={pildora}>
            <input value={embalaje} onChange={(e) => setEmbalaje(e.target.value)} inputMode="numeric" className={entrada} />
            <span className="font-code-num text-code-num text-outline">g</span>
          </span>
          <span className="font-caption-italic text-[12px] italic text-outline">Se suma una vez por pedido.</span>
        </label>
      </div>

      <div className="flex flex-col gap-2">
        <span className={rotulo}>Cada pieza, ya embalada</span>
        {TIPOS.map(([t, nombre]) => (
          <div key={t} className="grid grid-cols-2 items-center gap-2 rounded-2xl bg-surface-container-lowest p-2.5 shadow-sm sm:grid-cols-5">
            <span className="col-span-2 font-body-md text-body-sm text-on-surface sm:col-span-1">{nombre}</span>
            {CAMPOS_MEDIDAS.map(([c, etiqueta, unidad]) => (
              <label key={c} className="flex items-center gap-1 rounded-full bg-surface-container px-2.5 py-1 focus-within:ring-1 focus-within:ring-secondary">
                <span className="font-label-sm text-[10px] uppercase text-outline">{etiqueta}</span>
                <input
                  value={valores[`${t}.${c}`]}
                  onChange={(e) => setValores((v) => ({ ...v, [`${t}.${c}`]: e.target.value }))}
                  inputMode="decimal"
                  aria-label={`${etiqueta} de ${nombre}`}
                  className="w-full min-w-0 bg-transparent text-right font-code-num text-[13px] text-primary focus:outline-none"
                />
                <span className="font-code-num text-[11px] text-outline">{unidad}</span>
              </label>
            ))}
          </div>
        ))}
        <span className="font-caption-italic text-[12px] italic text-outline">
          Las piezas de un pedido van en una caja: se suman pesos y altos. Conviene pesar una de cada una ya embalada.
        </span>
      </div>

      <div className="flex justify-end border-t border-primary/10 pt-3">
        <BotonGuardar pendiente={pendiente} deshabilitado={deshabilitado} texto="Guardar origen y medidas" />
      </div>
    </form>
  );
}

/** Una empresa: si se ofrece en el checkout y su precio por provincia cuando no hay cotización en vivo. */
export function FormEmpresa({
  id,
  nombre,
  api,
  credenciales,
  config,
  deshabilitado,
}: {
  id: string;
  nombre: string;
  api: boolean;
  credenciales: boolean;
  config: ConfigEmpresa | undefined;
  deshabilitado: boolean;
}) {
  const [activa, setActiva] = useState(config?.activa ?? false);
  const [valores, setValores] = useState<Record<string, string>>(() => Object.fromEntries(PROVINCIAS.map((p) => [p, aTexto(config?.tarifas[p])])));
  const [todas, setTodas] = useState("");
  const [pendiente, iniciar] = useTransition();
  const toast = useToast();
  const conPrecio = PROVINCIAS.filter((p) => aNumero(valores[p]) != null).length;

  const estado = credenciales
    ? { texto: "Cotiza en vivo", clase: "bg-tertiary-container text-tertiary" }
    : api
      ? { texto: "Sin credenciales: usa la tabla", clase: "bg-surface-container-high text-on-surface-variant" }
      : { texto: "Con tabla", clase: "bg-surface-container-high text-on-surface-variant" };

  const guardar = (e: React.FormEvent) => {
    e.preventDefault();
    iniciar(async () => {
      const r = await guardarEmpresaEnvio({
        empresa: id as Parameters<typeof guardarEmpresaEnvio>[0]["empresa"],
        activa,
        tarifas: Object.fromEntries(PROVINCIAS.map((p) => [p, aNumero(valores[p])])),
      });
      if (r.ok) toast.ok(r.mensaje);
      else toast.error(r.error);
    });
  };

  return (
    <form onSubmit={guardar} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="font-headline-md text-headline-md font-bold text-primary">{nombre}</span>
          <span className={`rounded-full px-2.5 py-0.5 font-label-sm text-[11px] uppercase ${estado.clase}`}>{estado.texto}</span>
        </div>
        <label className="flex cursor-pointer items-center gap-2 font-label-md text-label-sm uppercase text-on-surface">
          <input type="checkbox" checked={activa} onChange={(e) => setActiva(e.target.checked)} className="h-4 w-4 accent-primary" />
          Ofrecer en el checkout
        </label>
      </div>

      <details className="group rounded-2xl bg-surface-container p-3">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
          <span className={rotulo}>{credenciales ? "Tabla de respaldo (si la cotización falla)" : "Precio por provincia"}</span>
          <span className="flex items-center gap-2 font-label-sm text-label-sm text-outline">
            {conPrecio} de {PROVINCIAS.length}
            <span className="ms text-[18px] transition-transform group-open:rotate-180">expand_more</span>
          </span>
        </summary>
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <span className={`${pildora} min-w-0 flex-1`}>
              <span className="font-code-num text-code-num text-outline">$</span>
              <input
                value={todas}
                onChange={(e) => setTodas(e.target.value)}
                onBlur={() => setTodas(prolijo)}
                inputMode="numeric"
                placeholder="Mismo precio para todas"
                aria-label={`Precio de ${nombre} para todas las provincias`}
                className={entrada}
              />
            </span>
            <button
              type="button"
              onClick={() => setValores(Object.fromEntries(PROVINCIAS.map((p) => [p, aTexto(aNumero(todas))])))}
              className="whitespace-nowrap rounded-full bg-surface-container-high px-3 py-1.5 font-label-md text-label-sm uppercase text-primary transition-colors hover:bg-surface-variant"
            >
              Aplicar
            </button>
          </div>
          <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2 xl:grid-cols-3">
            {PROVINCIAS.map((p) => (
              <label key={p} className="flex items-center justify-between gap-2 rounded-2xl bg-surface-container-lowest py-1.5 pl-3 pr-1.5 shadow-sm">
                <span className="min-w-0 truncate font-body-md text-body-sm text-on-surface" title={p}>
                  {CORTO[p] ?? p}
                </span>
                <span className="flex w-[132px] shrink-0 items-center gap-1 rounded-full bg-surface-container px-2.5 py-1 focus-within:ring-1 focus-within:ring-secondary">
                  <span className="font-code-num text-[13px] text-outline">$</span>
                  <input
                    value={valores[p]}
                    onChange={(e) => setValores((v) => ({ ...v, [p]: e.target.value }))}
                    onBlur={() => setValores((v) => ({ ...v, [p]: prolijo(v[p]) }))}
                    inputMode="numeric"
                    placeholder="no llega"
                    aria-label={`${nombre} a ${p}`}
                    className="w-full min-w-0 bg-transparent text-right font-code-num text-[13px] text-primary placeholder:font-body-sm placeholder:italic placeholder:text-outline focus:outline-none"
                  />
                </span>
              </label>
            ))}
          </div>
          <span className="font-caption-italic text-[12px] italic text-outline">Vacío = esta empresa no aparece para esa provincia. Precio a domicilio.</span>
        </div>
      </details>

      <div className="flex justify-end">
        <BotonGuardar pendiente={pendiente} deshabilitado={deshabilitado} texto={`Guardar ${nombre}`} />
      </div>
    </form>
  );
}
