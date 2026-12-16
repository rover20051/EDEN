"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { achicar } from "@/app/admin/productos/foto";
import { guardarResena } from "./acciones";

const caja =
  "rounded-xl border border-tinta/20 bg-fondo-input px-4 pt-2 pb-2 transition-colors focus-within:border-musgo focus-within:shadow-[0_0_0_1px_var(--musgo)]";
const etiqueta = "block text-sm uppercase tracking-[0.15em] text-tenue";
const campo = "w-full border-0 bg-transparent px-0 text-[1.15rem] outline-none placeholder:italic placeholder:text-tenue/70";

function Enviar() {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className="min-h-12 rounded-full bg-musgo px-7 py-3 text-papel hover:opacity-90 disabled:opacity-60">
      {pending ? "Enviando…" : "Enviar mi reseña"}
    </button>
  );
}

export function FormResena({ token, nombre }: { token: string; nombre: string }) {
  const [estrellas, setEstrellas] = useState(5);
  const foto = useRef<HTMLInputElement>(null);
  const [vista, setVista] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => () => void (vista && URL.revokeObjectURL(vista)), [vista]);

  // Las fotos del celular pesan varios MB y el formulario acepta ~1 MB: se achica antes de mandarla.
  async function elegir(e: React.ChangeEvent<HTMLInputElement>) {
    const elegido = e.target.files?.[0];
    setAviso(null);
    if (!elegido) return setVista(null);
    try {
      const chica = await achicar(elegido);
      const dt = new DataTransfer();
      dt.items.add(chica);
      if (foto.current) foto.current.files = dt.files;
      setVista(URL.createObjectURL(chica));
    } catch {
      e.target.value = "";
      setVista(null);
      setAviso("No pudimos leer esa foto. Probá con otra, o mandá la reseña sin foto.");
    }
  }

  return (
    <form action={guardarResena} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <fieldset className="flex flex-col gap-1">
        <legend className={etiqueta}>Tu puntuación</legend>
        <div className="flex gap-1" role="radiogroup">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer p-1 text-4xl leading-none" aria-label={`${n} de 5`}>
              <input type="radio" name="estrellas" value={n} checked={estrellas === n} onChange={() => setEstrellas(n)} className="sr-only" />
              <span className={n <= estrellas ? "text-oro" : "text-tinta/20"}>★</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className={caja}>
        <span className={etiqueta}>Tu reseña</span>
        <textarea name="texto" required maxLength={1000} rows={4} placeholder="Qué te pareció, cómo la usás, para quién era…" className={`${campo} resize-y`} />
      </label>
      <label className={caja}>
        <span className={etiqueta}>Tu nombre</span>
        <input name="nombre" required maxLength={60} defaultValue={nombre} autoComplete="given-name" className={`h-9 ${campo}`} />
      </label>
      <label className="flex flex-col gap-2">
        <span className={etiqueta}>Foto (si querés)</span>
        <input ref={foto} type="file" name="foto" accept="image/*" onChange={elegir} className="text-base" />
        {vista && <img src={vista} alt="Tu foto" className="max-h-56 w-auto self-start rounded-xl" />}
        {aviso && <span className="text-base text-error">{aviso}</span>}
      </label>
      <label className="flex items-start gap-3 text-base">
        <input type="checkbox" name="permiso" value="si" className="mt-0.5 h-5 w-5 shrink-0 accent-musgo" />
        <span>Pueden mostrar mi reseña en la web de Edén con mi nombre y la foto.</span>
      </label>
      <div>
        <Enviar />
      </div>
    </form>
  );
}
