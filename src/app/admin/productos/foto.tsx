"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_FOTO_BYTES, MAX_FOTOS_EXTRA, TIPOS_FOTO } from "@/lib/fotos";

// Next corta los formularios de más de ~1 MB y la foto se ve en tarjetas chicas: la achicamos en el navegador.
const LADO_MAX = 1600;
const OBJETIVO = 900 * 1024;

export async function achicar(archivo: File, lado = LADO_MAX): Promise<File> {
  const bitmap = await createImageBitmap(archivo);
  const escala = Math.min(1, lado / Math.max(bitmap.width, bitmap.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.round(bitmap.width * escala);
  lienzo.height = Math.round(bitmap.height * escala);
  lienzo.getContext("2d")?.drawImage(bitmap, 0, 0, lienzo.width, lienzo.height);
  bitmap.close();
  const aBlob = (tipo: string, calidad: number) => new Promise<Blob | null>((r) => lienzo.toBlob(r, tipo, calidad));
  // WebP si el navegador lo sabe generar (si no devuelve PNG), si no JPG.
  let tipo = "image/webp";
  let calidad = 0.86;
  let blob = await aBlob(tipo, calidad);
  if (!blob || blob.type !== "image/webp") {
    tipo = "image/jpeg";
    blob = await aBlob(tipo, calidad);
  }
  while (blob && blob.size > OBJETIVO && calidad > 0.5) {
    calidad -= 0.1;
    blob = await aBlob(tipo, calidad);
  }
  if (!blob) throw new Error("No se pudo procesar la foto");
  return new File([blob], `foto.${tipo === "image/webp" ? "webp" : "jpg"}`, { type: tipo });
}

/**
 * Campo de foto con vista previa. Deja en el input "foto" la versión achicada, lista para mandar con el formulario.
 * Con `actual` muestra la foto que ya tiene y permite quitarla (campo "quitar_foto").
 */
export function CampoFoto({ actual, etiqueta = "Foto" }: { actual?: string | null; etiqueta?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [vista, setVista] = useState<string | null>(null);
  const [quitar, setQuitar] = useState(false);
  const [estado, setEstado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => void (vista && URL.revokeObjectURL(vista)), [vista]);

  async function elegir(e: React.ChangeEvent<HTMLInputElement>) {
    const elegido = e.target.files?.[0];
    setError(null);
    if (!elegido) return setVista(null);
    if (!TIPOS_FOTO.includes(elegido.type)) {
      e.target.value = "";
      return setError("Tiene que ser JPG, PNG o WebP");
    }
    if (elegido.size > MAX_FOTO_BYTES) {
      e.target.value = "";
      return setError("La foto pesa más de 5 MB");
    }
    setEstado("Preparando la foto…");
    try {
      const chica = await achicar(elegido);
      const dt = new DataTransfer();
      dt.items.add(chica);
      if (input.current) input.current.files = dt.files;
      setVista(URL.createObjectURL(chica));
      setQuitar(false);
    } catch {
      // Si el navegador no la puede leer, la mandamos como está (el servidor igual la valida).
      if (elegido.size > OBJETIVO) {
        e.target.value = "";
        setError("No pudimos achicar esta foto: probá con otra o exportala más chica");
      } else setVista(URL.createObjectURL(elegido));
    } finally {
      setEstado(null);
    }
  }

  const mostrada = vista ?? (quitar ? null : actual);

  return (
    <div className="flex flex-col gap-1">
      <span className="font-label-sm text-label-sm uppercase text-outline">{etiqueta}</span>
      <div className="flex items-center gap-3">
        <div className="flex h-20 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-surface-container-low shadow-inner">
          {mostrada ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={mostrada} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="ms text-[22px] text-outline">add_photo_alternate</span>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <label className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-full bg-surface-container-high px-3 py-1.5 font-label-md text-label-sm uppercase text-primary transition-all hover:bg-surface-variant focus-within:ring-2 focus-within:ring-secondary">
            <span className="ms text-[16px]">upload</span>
            <span>{mostrada ? "Cambiar foto" : "Subir foto"}</span>
            <input ref={input} type="file" name="foto" accept={TIPOS_FOTO.join(",")} onChange={elegir} className="sr-only" />
          </label>
          {actual && !vista && (
            <label className="inline-flex items-center gap-1.5 font-caption-italic text-caption-italic text-outline">
              <input type="checkbox" name="quitar_foto" checked={quitar} onChange={(e) => setQuitar(e.target.checked)} className="accent-primary" />
              Quitar la foto (la web vuelve a la de siempre)
            </label>
          )}
          <span className="font-caption-italic text-caption-italic text-outline">
            {estado ?? (error ? <span className="text-error">{error}</span> : "JPG, PNG o WebP, hasta 5 MB. Vertical 4:5 queda mejor.")}
          </span>
        </div>
      </div>
    </div>
  );
}

type FotoExtra = { path: string; url: string };
type Respuesta = { ok: true; fotos: FotoExtra[]; mensaje?: string } | { ok: false; error: string };

/**
 * Fotos extra del producto (la galería de su ficha en la web). Cada foto se sube y se guarda al instante, de a una:
 * no dependen del botón «Guardar» del formulario.
 */
export function GaleriaExtra({
  id,
  iniciales,
  agregar,
  quitar,
  mover,
}: {
  id: string;
  iniciales: FotoExtra[];
  agregar: (form: FormData) => Promise<Respuesta>;
  quitar: (id: string, path: string) => Promise<Respuesta>;
  mover: (id: string, path: string, hacia: -1 | 1) => Promise<Respuesta>;
}) {
  const [fotos, setFotos] = useState(iniciales);
  const [estado, setEstado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ocupado = estado !== null;
  const lugar = MAX_FOTOS_EXTRA - fotos.length;

  function aplicar(r: Respuesta) {
    if (r.ok) setFotos(r.fotos);
    else setError(r.error);
    return r.ok;
  }

  async function elegir(e: React.ChangeEvent<HTMLInputElement>) {
    const elegidos = Array.from(e.target.files ?? []);
    e.target.value = "";
    setError(null);
    if (!elegidos.length) return;
    const tanda = elegidos.slice(0, Math.max(0, lugar));
    const avisos: string[] = [];
    if (elegidos.length > tanda.length) avisos.push(`Entran hasta ${MAX_FOTOS_EXTRA} fotos extra: subimos las primeras ${tanda.length}.`);
    for (let i = 0; i < tanda.length; i++) {
      const archivo = tanda[i];
      setEstado(tanda.length > 1 ? `Subiendo ${i + 1} de ${tanda.length}…` : "Subiendo la foto…");
      if (!TIPOS_FOTO.includes(archivo.type)) { avisos.push(`${archivo.name}: tiene que ser JPG, PNG o WebP.`); continue; }
      if (archivo.size > MAX_FOTO_BYTES) { avisos.push(`${archivo.name}: pesa más de 5 MB.`); continue; }
      let lista: File = archivo;
      try {
        lista = await achicar(archivo);
      } catch {
        if (archivo.size > OBJETIVO) { avisos.push(`${archivo.name}: no la pudimos achicar, exportala más chica.`); continue; }
      }
      const form = new FormData();
      form.set("id", id);
      form.set("foto", lista);
      try {
        const r = await agregar(form);
        if (r.ok) setFotos(r.fotos);
        else { avisos.push(r.error); break; }
      } catch {
        avisos.push("Se cortó la conexión: probá de nuevo.");
        break;
      }
    }
    setEstado(null);
    if (avisos.length) setError(avisos.join(" "));
  }

  async function accion(texto: string, f: () => Promise<Respuesta>) {
    setError(null);
    setEstado(texto);
    try {
      aplicar(await f());
    } catch {
      setError("Se cortó la conexión: probá de nuevo.");
    } finally {
      setEstado(null);
    }
  }

  const boton = "flex h-7 w-7 items-center justify-center rounded-full bg-surface-container-lowest/90 text-primary shadow-sm transition-colors hover:bg-surface-variant disabled:opacity-40";

  return (
    <div className="flex flex-col gap-1.5">
      <span className="font-label-sm text-label-sm uppercase text-outline">Más fotos ({fotos.length} de {MAX_FOTOS_EXTRA})</span>
      <div className="flex flex-wrap gap-2">
        {fotos.map((f, i) => (
          <figure key={f.path} className="relative h-28 w-[5.6rem] overflow-hidden rounded-2xl bg-surface-container-low shadow-inner">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={f.url} alt={`Foto extra ${i + 1}`} className="h-full w-full object-cover" />
            <figcaption className="absolute inset-x-1 bottom-1 flex justify-between">
              <button type="button" className={boton} disabled={ocupado || i === 0} onClick={() => accion("Moviendo…", () => mover(id, f.path, -1))} aria-label={`Mover la foto ${i + 1} antes`}>
                <span className="ms text-[16px]">chevron_left</span>
              </button>
              <button type="button" className={`${boton} text-error`} disabled={ocupado} onClick={() => accion("Quitando…", () => quitar(id, f.path))} aria-label={`Quitar la foto ${i + 1}`}>
                <span className="ms text-[16px]">delete</span>
              </button>
              <button type="button" className={boton} disabled={ocupado || i === fotos.length - 1} onClick={() => accion("Moviendo…", () => mover(id, f.path, 1))} aria-label={`Mover la foto ${i + 1} después`}>
                <span className="ms text-[16px]">chevron_right</span>
              </button>
            </figcaption>
          </figure>
        ))}
        {lugar > 0 && (
          <label className={`flex h-28 w-[5.6rem] cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-outline-variant text-outline transition-colors hover:bg-surface-container-high focus-within:ring-2 focus-within:ring-secondary ${ocupado ? "pointer-events-none opacity-50" : ""}`}>
            <span className="ms text-[22px]">add_photo_alternate</span>
            <span className="font-label-md text-label-sm uppercase">Agregar</span>
            <input type="file" multiple accept={TIPOS_FOTO.join(",")} onChange={elegir} disabled={ocupado} className="sr-only" />
          </label>
        )}
      </div>
      <span className="font-caption-italic text-caption-italic text-outline" aria-live="polite">
        {estado ?? (error ? <span className="text-error">{error}</span> : "Se guardan al instante y se ven en la ficha de la web, después de la principal. Podés elegir varias juntas.")}
      </span>
    </div>
  );
}
